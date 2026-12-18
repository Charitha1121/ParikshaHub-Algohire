import express from "express";
import postgres from "postgres";
import { createHash, randomUUID } from "node:crypto";
import { SystemClock, traceIdFromHeader } from "@parikshahub/shared";
import { normaliseMarks, scoreSheet, type AnswerKey, type Response } from "./scoring.js";

const app = express();
app.use(express.json());
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5435/scanning_scoring");
const clock = new SystemClock();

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
    for (const sheet of sheets) {
      await tx`
        UPDATE sheets
        SET state = 'READABLE', object_key = ${`sheets/${hash}/${sheet.sheet_id}.jpg`}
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
const port = Number(process.env.PORT ?? 3003);
app.listen(port, () => process.stdout.write(`scanning-scoring listening on ${port}\n`));
