import express from "express";
import postgres from "postgres";
import { Queue } from "bullmq";
import { traceIdFromHeader } from "@parikshahub/shared";

const app = express();
app.use(express.json());
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5434/allocation");
const queue = new Queue("admitcard", {
  connection: { host: process.env.REDIS_HOST ?? "redis", port: Number(process.env.REDIS_PORT ?? 6379) },
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "allocation" }));
app.use((req, res, next) => {
  const traceId = traceIdFromHeader(req.header("x-trace-id"));
  res.setHeader("x-trace-id", traceId);
  res.locals.traceId = traceId;
  next();
});

app.post("/admit-card-requests", async (req, res) => {
  const applicantId = String(req.body.applicantId ?? "");
  if (!applicantId) return res.status(400).json({ error: "applicantId is required" });
  const objectKey = `admit-cards/${applicantId}.pdf`;

  await sql`
    INSERT INTO admit_card_requests (applicant_id, state, trace_id, object_key, updated_at)
    VALUES (${applicantId}, 'REQUESTED', ${res.locals.traceId}, ${objectKey}, now())
    ON CONFLICT (applicant_id) DO UPDATE SET
      trace_id = EXCLUDED.trace_id,
      object_key = EXCLUDED.object_key,
      updated_at = now()
  `;
  await queue.add("generate-admit-card", {
    applicantId,
    objectKey,
    traceId: res.locals.traceId,
  }, {
    jobId: `admit-${applicantId}`,
    attempts: 5,
    backoff: { type: "exponential", delay: 500 },
    removeOnComplete: 1000,
  });
  res.status(202).json({ applicantId, state: "REQUESTED", objectKey });
});

app.get("/admit-card-requests/:applicantId", async (req, res) => {
  const rows = await sql`
    SELECT applicant_id, state, trace_id, object_key, updated_at
    FROM admit_card_requests WHERE applicant_id = ${req.params.applicantId}
  `;
  res.json(rows[0] ?? null);
});
const port = Number(process.env.PORT ?? 3002);
app.listen(port, () => process.stdout.write(`allocation listening on ${port}\n`));
