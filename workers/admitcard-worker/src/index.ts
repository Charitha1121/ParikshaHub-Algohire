import { Worker, Queue } from "bullmq";
import postgres from "postgres";
import { log } from "@parikshahub/shared";
import { admitCardObjectKey } from "./admit-card.js";

const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5434/allocation");
const redis = { host: process.env.REDIS_HOST ?? "redis", port: Number(process.env.REDIS_PORT ?? 6379) };
const dlq = new Queue("admitcard-dlq", { connection: redis });

const worker = new Worker("admitcard", async (job) => {
  const applicantId = String(job.data.applicantId ?? "");
  const traceId = String(job.data.traceId ?? "startup");
  if (!applicantId) throw new Error("admit-card job is missing applicantId");

  const objectKey = admitCardObjectKey(applicantId);
  await sql`
    UPDATE admit_card_requests SET state = 'GENERATING', updated_at = now()
    WHERE applicant_id = ${applicantId}
  `;
  await sql`
    INSERT INTO admit_cards (applicant_id, object_key, state, trace_id, generated_at)
    VALUES (${applicantId}, ${objectKey}, 'GENERATED', ${traceId}, now())
    ON CONFLICT (applicant_id) DO UPDATE SET
      object_key = EXCLUDED.object_key,
      state = 'GENERATED',
      trace_id = EXCLUDED.trace_id,
      generated_at = now()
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
