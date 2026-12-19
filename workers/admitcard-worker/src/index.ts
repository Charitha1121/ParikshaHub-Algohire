import { Worker, Queue } from "bullmq";
import postgres from "postgres";
import { createHash } from "node:crypto";
import { Client as MinioClient } from "minio";
import { log } from "@parikshahub/shared";
import { admitCardObjectKey, generateAdmitCardPdf } from "./admit-card.js";

const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5434/allocation");
const redis = { host: process.env.REDIS_HOST ?? "redis", port: Number(process.env.REDIS_PORT ?? 6379) };
const dlq = new Queue("admitcard-dlq", { connection: redis });
const s3Endpoint = new URL(process.env.S3_ENDPOINT ?? "http://minio:9000");
const minio = new MinioClient({
  endPoint: s3Endpoint.hostname,
  port: Number(s3Endpoint.port || 9000),
  useSSL: s3Endpoint.protocol === "https:",
  accessKey: process.env.MINIO_ROOT_USER ?? "minioadmin",
  secretKey: process.env.MINIO_ROOT_PASSWORD ?? "minioadmin",
});

const worker = new Worker("admitcard", async (job) => {
  const applicantId = String(job.data.applicantId ?? "");
  const traceId = String(job.data.traceId ?? "startup");
  if (!applicantId) throw new Error("admit-card job is missing applicantId");

  const objectKey = admitCardObjectKey(applicantId);
  const pdf = await generateAdmitCardPdf(applicantId);
  const verificationId = createHash("sha256").update(`${applicantId}:${job.id ?? "admit-card"}`).digest("hex");
  const bucket = "parikshahub-admit-cards";
  if (!(await minio.bucketExists(bucket))) await minio.makeBucket(bucket);
  await minio.putObject(bucket, objectKey, pdf, pdf.length, {
    "Content-Type": "application/pdf",
    "X-Applicant-ID": applicantId,
  });
  await sql`
    UPDATE admit_card_requests SET state = 'GENERATING', updated_at = now()
    WHERE applicant_id = ${applicantId}
  `;
  await sql`
    INSERT INTO admit_cards (applicant_id, object_key, state, trace_id, generated_at, verification_id, invalidated_at)
    VALUES (${applicantId}, ${objectKey}, 'GENERATED', ${traceId}, now(), ${verificationId}, NULL)
    ON CONFLICT (applicant_id) DO UPDATE SET
      object_key = EXCLUDED.object_key,
      state = 'GENERATED',
      trace_id = EXCLUDED.trace_id,
      generated_at = now(),
      verification_id = EXCLUDED.verification_id,
      invalidated_at = NULL
  `;
  await sql`
    UPDATE admit_card_requests SET state = 'GENERATED', object_key = ${objectKey}, updated_at = now()
    WHERE applicant_id = ${applicantId}
  `;

  log("info", "admit-card generated", { traceId, applicantId, objectKey, worker: "admitcard" });
  return { applicantId, objectKey };
}, {
  connection: redis,
  concurrency: Number(process.env.ADMITCARD_CONCURRENT ?? 2),
});

worker.on("failed", async (job, error) => {
  if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
  await dlq.add("admit-card-dead-letter", {
    jobId: job.id,
    applicantId: job.data.applicantId,
    traceId: job.data.traceId,
    error: error.message,
  });
  log("error", "admit-card moved to DLQ", {
    traceId: job.data.traceId ?? "unknown",
    applicantId: job.data.applicantId,
    error: error.message,
  });
});

log("info", "admitcard-worker ready", { traceId: "startup", worker: "admitcard" });
