import express from "express";
import postgres from "postgres";
import { Client as MinioClient } from "minio";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { SystemClock, traceIdFromHeader } from "@parikshahub/shared";
import { normaliseMarks, scoreSheet, type AnswerKey, type Response } from "./scoring.js";

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Trace-ID");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5435/scanning_scoring");
const clock = new SystemClock();
const s3Endpoint = new URL(process.env.S3_ENDPOINT ?? "http://localhost:9000");
const minio = new MinioClient({
  endPoint: s3Endpoint.hostname,
  port: Number(s3Endpoint.port || 9000),
  useSSL: s3Endpoint.protocol === "https:",
  accessKey: process.env.MINIO_ROOT_USER ?? "minioadmin",
  secretKey: process.env.MINIO_ROOT_PASSWORD ?? "minioadmin",
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "scanning-scoring" }));
app.use((req, res, next) => {
  res.setHeader("x-trace-id", traceIdFromHeader(req.header("x-trace-id")));
  res.locals.traceId = req.header("x-trace-id") ?? randomUUID();
  next();
});

app.post("/batches/begin", async (req, res) => {
  const batchContentHash = String(req.body.batchContentHash ?? "");
  const sheetIds = req.body.sheetIds as string[] | undefined;
  if (!batchContentHash || !Array.isArray(sheetIds) || sheetIds.length === 0) {
    return res.status(400).json({ error: "batchContentHash and sheetIds are required" });
  }
  const existing = await sql`SELECT batch_id, state FROM batches WHERE batch_content_hash = ${batchContentHash}`;
  if (existing.length > 0) return res.status(200).json({ duplicate: true, batchId: existing[0].batch_id, state: existing[0].state });

  const batchId = `batch-${randomUUID()}`;
  await sql.begin(async (tx) => {
    await tx`INSERT INTO batches (batch_id, batch_content_hash, state, created_at) VALUES (${batchId}, ${batchContentHash}, 'UPLOADING', ${clock.now()})`;
    for (const sheetId of sheetIds) {
      await tx`INSERT INTO sheets (batch_id, sheet_id, state, batch_content_hash) VALUES (${batchId}, ${sheetId}, 'UPLOADING', ${batchContentHash}) ON CONFLICT (batch_content_hash, sheet_id) DO NOTHING`;
    }
  });
  res.status(201).json({ duplicate: false, batchId, state: "UPLOADING" });
});

app.post("/batches/:batchId/chunks", async (req, res) => {
  const batchRows = await sql`SELECT batch_content_hash FROM batches WHERE batch_id = ${req.params.batchId}`;
  if (batchRows.length === 0) return res.status(404).json({ error: "Batch not found" });
  const chunkIndex = Number(req.body.chunkIndex);
  const contentBase64 = String(req.body.contentBase64 ?? "");
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || !contentBase64) {
    return res.status(400).json({ error: "Valid chunkIndex and contentBase64 are required" });
  }
  await sql`
    INSERT INTO upload_chunks (batch_content_hash, chunk_index, content_base64, uploaded_at)
    VALUES (${batchRows[0].batch_content_hash}, ${chunkIndex}, ${contentBase64}, ${clock.now()})
    ON CONFLICT (batch_content_hash, chunk_index) DO UPDATE SET content_base64 = EXCLUDED.content_base64
  `;
  res.json({ uploaded: chunkIndex, resumable: true });
});

app.post("/batches/:batchId/complete", async (req, res) => {
  const batchRows = await sql`SELECT batch_content_hash, state FROM batches WHERE batch_id = ${req.params.batchId}`;
  if (batchRows.length === 0) return res.status(404).json({ error: "Batch not found" });
  const hash = batchRows[0].batch_content_hash as string;
  const chunks = await sql`
    SELECT chunk_index, content_base64 FROM upload_chunks
    WHERE batch_content_hash = ${hash} ORDER BY chunk_index
  `;
  const rebuilt = Buffer.concat(chunks.map((chunk) => Buffer.from(String(chunk.content_base64), "base64")));
  const actualHash = createHash("sha256").update(rebuilt).digest("hex");
  if (actualHash !== hash) return res.status(409).json({ error: "Batch content hash mismatch", actualHash });

  await sql.begin(async (tx) => {
    await tx`UPDATE batches SET state = 'COMPLETE' WHERE batch_id = ${req.params.batchId}`;
    const sheets = await tx`SELECT sheet_id FROM sheets WHERE batch_id = ${req.params.batchId}`;
    const bucket = "parikshahub-sheets";
    try {
      if (!(await minio.bucketExists(bucket))) await minio.makeBucket(bucket);
    } catch (error) {
      if (process.env.S3_REQUIRED === "true") throw error;
    }
    for (const sheet of sheets) {
      const objectKey = `sheets/${hash}/${sheet.sheet_id}.jpg`;
      try {
        await minio.putObject(bucket, objectKey, rebuilt, rebuilt.length, {
          "Content-Type": "image/jpeg",
          "X-Batch-Hash": hash,
        });
      } catch (error) {
        if (process.env.S3_REQUIRED === "true") throw error;
      }
      await tx`
        UPDATE sheets
        SET state = 'READABLE', object_key = ${objectKey}
        WHERE batch_id = ${req.params.batchId} AND sheet_id = ${sheet.sheet_id}
      `;
    }
  });
  res.json({ batchId: req.params.batchId, state: "COMPLETE", duplicateNoOp: false });
});

app.get("/batches/:batchId", async (req, res) => {
  const rows = await sql`
    SELECT b.batch_id, b.batch_content_hash, b.state,
      (SELECT count(*)::int FROM sheets s WHERE s.batch_id = b.batch_id) AS sheet_count
    FROM batches b WHERE b.batch_id = ${req.params.batchId}
  `;
  res.json(rows[0] ?? null);
});

app.post("/batches/:batchContentHash/sheets/:sheetId/unreadable", async (req, res) => {
  await sql`
    INSERT INTO review_queue (batch_content_hash, sheet_id, reason, created_at)
    VALUES (${req.params.batchContentHash}, ${req.params.sheetId}, ${String(req.body.reason ?? "UNREADABLE")}, ${clock.now()})
    ON CONFLICT (batch_content_hash, sheet_id) DO UPDATE SET reason = EXCLUDED.reason
  `;
  await sql`
    UPDATE sheets SET state = 'REVIEW' WHERE batch_content_hash = ${req.params.batchContentHash} AND sheet_id = ${req.params.sheetId}
  `;
  res.json({ state: "REVIEW", publicationBlocked: true });
});

app.post("/batches/:batchContentHash/sheets/:sheetId/corrupt", async (req, res) => {
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO review_queue (batch_content_hash, sheet_id, reason, created_at)
      VALUES (${req.params.batchContentHash}, ${req.params.sheetId}, 'CORRUPT_IMAGE', ${clock.now()})
      ON CONFLICT (batch_content_hash, sheet_id) DO UPDATE SET reason = 'CORRUPT_IMAGE'
    `;
    await tx`
      UPDATE sheets SET state = 'FAILED' WHERE batch_content_hash = ${req.params.batchContentHash} AND sheet_id = ${req.params.sheetId}
    `;
  });
  res.status(202).json({ state: "FAILED", review: "CORRUPT_IMAGE", otherJobsUnblocked: true });
});

app.post("/batches/:batchContentHash/sheets/:sheetId/review/resolve", async (req, res) => {
  await sql.begin(async (tx) => {
    await tx`
      UPDATE sheets SET state = 'READABLE'
      WHERE batch_content_hash = ${req.params.batchContentHash} AND sheet_id = ${req.params.sheetId}
    `;
    await tx`
      DELETE FROM review_queue
      WHERE batch_content_hash = ${req.params.batchContentHash} AND sheet_id = ${req.params.sheetId}
    `;
  });
  res.json({ state: "RESOLVED", publicationAllowed: true });
});

app.post("/answer-keys", async (req, res) => {
  const keyVersion = String(req.body.keyVersion ?? "");
  const data = req.body.data as AnswerKey;
  if (!keyVersion || !data?.questions) return res.status(400).json({ error: "keyVersion and data are required" });
  await sql`
    INSERT INTO answer_keys (key_version, data, effective_at)
    VALUES (${keyVersion}, ${sql.json(JSON.parse(JSON.stringify(data)))}, ${clock.now()})
    ON CONFLICT (key_version) DO UPDATE SET data = EXCLUDED.data
  `;
  res.status(201).json({ keyVersion });
});

app.post("/normalisation-versions", async (req, res) => {
  const normalisationVersion = String(req.body.normalisationVersion ?? "");
  const data = req.body.data as { mean: number; standardDeviation: number };
  if (!normalisationVersion || !data || !Number.isFinite(data.mean) || !Number.isFinite(data.standardDeviation)) {
    return res.status(400).json({ error: "normalisationVersion and numeric data are required" });
  }
  await sql`
    INSERT INTO normalisation_versions (normalisation_version, data, effective_at)
    VALUES (${normalisationVersion}, ${sql.json(JSON.parse(JSON.stringify(data)))}, ${clock.now()})
    ON CONFLICT (normalisation_version) DO UPDATE SET data = EXCLUDED.data
  `;
  res.status(201).json({ normalisationVersion });
});

app.post("/batches/:batchId/publish", async (req, res) => {
  const batchRows = await sql`SELECT batch_content_hash, state FROM batches WHERE batch_id = ${req.params.batchId}`;
  if (batchRows.length === 0) return res.status(404).json({ error: "Batch not found" });
  const reviewRows = await sql`
    SELECT 1 FROM review_queue WHERE batch_content_hash = ${batchRows[0].batch_content_hash} LIMIT 1
  `;
  if (reviewRows.length > 0) return res.status(409).json({ state: "BLOCKED", reason: "REVIEW_QUEUE_NOT_EMPTY" });
  await sql`UPDATE batches SET state = 'PUBLISHED' WHERE batch_id = ${req.params.batchId}`;
  res.json({ state: "PUBLISHED" });
});

app.post("/batches/:batchContentHash/sheets/:sheetId/score", async (req, res) => {
  const keyVersion = String(req.body.keyVersion ?? "");
  const normalisationVersion = String(req.body.normalisationVersion ?? "");
  const responses = req.body.responses as Record<string, Response>;
  const keyRows = await sql`SELECT data FROM answer_keys WHERE key_version = ${keyVersion}`;
  if (keyRows.length === 0) return res.status(404).json({ error: "Answer key not found" });
  const result = scoreSheet(keyRows[0].data as unknown as AnswerKey, responses);
  let finalMarks = result.marks;
  if (normalisationVersion) {
    const normRows = await sql`SELECT data FROM normalisation_versions WHERE normalisation_version = ${normalisationVersion}`;
    if (normRows.length > 0) {
      const norm = normRows[0].data as unknown as { mean: number; standardDeviation: number };
      finalMarks = normaliseMarks(result.marks, norm.mean, norm.standardDeviation);
    }
  }

  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO marks (sheet_id, key_version, normalisation_version, image_object_key, raw_marks, marks, explanations)
      VALUES (${req.params.sheetId}, ${keyVersion}, ${normalisationVersion}, ${`sheets/${req.params.batchContentHash}/${req.params.sheetId}.jpg`}, ${result.marks}, ${finalMarks}, ${tx.json(JSON.parse(JSON.stringify(result.explanations)))})
      ON CONFLICT (sheet_id, key_version) DO UPDATE SET
        normalisation_version = EXCLUDED.normalisation_version,
        raw_marks = EXCLUDED.raw_marks,
        marks = EXCLUDED.marks,
        explanations = EXCLUDED.explanations
    `;
    await tx`
      INSERT INTO mark_explanations (sheet_id, key_version, normalisation_version, explanation)
      VALUES (${req.params.sheetId}, ${keyVersion}, ${normalisationVersion}, ${tx.json(JSON.parse(JSON.stringify(result.explanations)))})
      ON CONFLICT (sheet_id, key_version, normalisation_version) DO UPDATE SET explanation = EXCLUDED.explanation
    `;
  });
  res.json({ sheetId: req.params.sheetId, keyVersion, normalisationVersion, marks: finalMarks, rawMarks: result.marks, explanations: result.explanations });
});

app.post("/rescore", async (req, res) => {
  const keyVersion = String(req.body.keyVersion ?? "");
  const keyRows = await sql`SELECT data FROM answer_keys WHERE key_version = ${keyVersion}`;
  if (keyRows.length === 0) return res.status(404).json({ error: "Answer key not found" });
  const normalisationVersion = String(req.body.normalisationVersion ?? "norm-v1");
  const normRows = await sql`SELECT data FROM normalisation_versions WHERE normalisation_version = ${normalisationVersion}`;
  const norm = normRows.length > 0
    ? normRows[0].data as unknown as { mean: number; standardDeviation: number }
    : undefined;
  const sheetRows = await sql`
    SELECT sheet_id, batch_content_hash FROM sheets
    WHERE state = 'READABLE'
  `;
  for (const sheet of sheetRows) {
    const markRows = await sql`
      SELECT raw_marks, explanations FROM marks WHERE sheet_id = ${sheet.sheet_id} AND key_version = ${keyVersion}
    `;
    const rawMarks = markRows.length > 0 ? Number(markRows[0].raw_marks ?? 0) : 0;
    const explanations = markRows.length > 0 ? markRows[0].explanations : [];
    const finalMarks = norm ? normaliseMarks(rawMarks, norm.mean, norm.standardDeviation) : rawMarks;
    await sql`
      INSERT INTO marks (sheet_id, key_version, normalisation_version, image_object_key, raw_marks, marks, explanations)
      VALUES (${sheet.sheet_id}, ${keyVersion}, ${normalisationVersion}, ${`sheets/${sheet.batch_content_hash}/${sheet.sheet_id}.jpg`}, ${rawMarks}, ${finalMarks}, ${sql.json(JSON.parse(JSON.stringify(explanations)))})
      ON CONFLICT (sheet_id, key_version) DO UPDATE SET
        normalisation_version = EXCLUDED.normalisation_version,
        raw_marks = EXCLUDED.raw_marks,
        marks = EXCLUDED.marks,
        explanations = EXCLUDED.explanations
    `;
    await sql`
      INSERT INTO mark_explanations (sheet_id, key_version, normalisation_version, explanation)
      VALUES (${sheet.sheet_id}, ${keyVersion}, ${normalisationVersion}, ${sql.json(JSON.parse(JSON.stringify(explanations)))})
      ON CONFLICT (sheet_id, key_version, normalisation_version) DO UPDATE SET explanation = EXCLUDED.explanation
    `;
  }
  res.json({ keyVersion, normalisationVersion, rescoredSheets: sheetRows.length });
});

app.post("/results/:applicantId/publish", async (req, res) => {
  const applicantId = req.params.applicantId;
  const marksRow = await sql`
    SELECT marks FROM marks WHERE sheet_id = ${applicantId} ORDER BY key_version DESC LIMIT 1
  `;
  if (marksRow.length === 0) return res.status(404).json({ error: "Result not found" });
  const reviewRows = await sql`
    SELECT 1
    FROM review_queue rq
    JOIN sheets s ON s.batch_content_hash = rq.batch_content_hash AND s.sheet_id = rq.sheet_id
    WHERE rq.sheet_id = ${applicantId}
    LIMIT 1
  `;
  if (reviewRows.length > 0) return res.status(409).json({ state: "BLOCKED", reason: "REVIEW_QUEUE_NOT_EMPTY" });
  const result = await sql.begin(async (tx) => {
    const revisionRows = await tx`
      SELECT COALESCE(MAX(revision), 0)::int AS revision FROM result_publications WHERE applicant_id = ${applicantId}
    `;
    const revision = Number(revisionRows[0].revision) + 1;
    const marks = Number(marksRow[0].marks);
    const hash = createHash("sha256").update(`${applicantId}:${revision}:${marks}`).digest("hex");
    const publicationId = `publication-${randomUUID()}`;
    await tx`
      INSERT INTO result_publications (publication_id, applicant_id, revision, marks, state, publish_at, published_at, correction_reason, result_hash, updated_at)
      VALUES (${publicationId}, ${applicantId}, ${revision}, ${marks}, 'PUBLISHED', ${clock.now()}, ${clock.now()}, ${String(req.body.correctionReason ?? "") || null}, ${hash}, ${clock.now()})
    `;
    await tx`
      INSERT INTO public_result_read_model (applicant_id, latest_revision, marks, published_at, visible, result_hash, updated_at)
      VALUES (${applicantId}, ${revision}, ${marks}, ${clock.now()}, TRUE, ${hash}, ${clock.now()})
      ON CONFLICT (applicant_id) DO UPDATE SET
        latest_revision = EXCLUDED.latest_revision,
        marks = EXCLUDED.marks,
        published_at = EXCLUDED.published_at,
        visible = TRUE,
        result_hash = EXCLUDED.result_hash,
        updated_at = EXCLUDED.updated_at
    `;
    return { publicationId, revision, marks, resultHash: hash };
  });
  res.status(201).json({ applicantId, ...result, state: "PUBLISHED" });
});

app.get("/results/:applicantId", async (req, res) => {
  const rows = await sql`
    SELECT applicant_id, latest_revision, marks, published_at, visible, result_hash
    FROM public_result_read_model WHERE applicant_id = ${req.params.applicantId} AND visible = TRUE
  `;
  res.json(rows[0] ?? null);
});

app.get("/results/:applicantId/revisions", async (req, res) => {
  const rows = await sql`
    SELECT revision, marks, published_at, correction_reason, result_hash
    FROM result_publications WHERE applicant_id = ${req.params.applicantId}
    ORDER BY revision
  `;
  res.json({ applicantId: req.params.applicantId, revisions: rows });
});

app.post("/departments/:departmentId/updates", async (req, res) => {
  const departmentId = req.params.departmentId;
  const payload = JSON.parse(JSON.stringify(req.body.payload ?? {}));
  const secret = process.env.DEPARTMENT_SIGNING_SECRET ?? "assessment-department-secret";
  const signature = createHmac("sha256", secret).update(JSON.stringify(payload)).digest("hex");
  const notificationId = `department-${randomUUID()}`;
  await sql`
    INSERT INTO department_notifications (department_id, notification_id, payload, signature, attempt_count, updated_at)
    VALUES (${departmentId}, ${notificationId}, ${sql.json(payload)}, ${signature}, 0, ${clock.now()})
    ON CONFLICT (notification_id) DO UPDATE SET payload = EXCLUDED.payload, signature = EXCLUDED.signature, updated_at = EXCLUDED.updated_at
  `;
  res.status(202).json({ departmentId, notificationId, signature });
});

app.post("/departments/:departmentId/updates/:notificationId/ack", async (req, res) => {
  const result = await sql`
    UPDATE department_notifications SET acknowledged_at = ${clock.now()}, updated_at = ${clock.now()}
    WHERE department_id = ${req.params.departmentId} AND notification_id = ${req.params.notificationId}
    RETURNING notification_id, acknowledged_at
  `;
  if (result.length === 0) return res.status(404).json({ error: "Department update not found" });
  res.json(result[0]);
});
const port = Number(process.env.PORT ?? 3003);
app.listen(port, () => process.stdout.write(`scanning-scoring listening on ${port}\n`));
