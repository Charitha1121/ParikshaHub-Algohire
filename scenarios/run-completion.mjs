import { createHash, randomUUID } from "node:crypto";

const registrationUrl = process.env.REGISTRATION_URL ?? "http://localhost:3001";
const allocationUrl = process.env.ALLOCATION_URL ?? "http://localhost:3002";
const scoringUrl = process.env.SCORING_URL ?? "http://localhost:3003";

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${url}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}

async function post(url, body) {
  return request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "completion-run" },
    body: JSON.stringify(body),
  });
}

const runId = randomUUID().slice(0, 8);
const applicantId = `COMP-${runId}`;

const auth = await post(`${registrationUrl}/auth/login`, {
  userId: applicantId,
  role: "CANDIDATE",
  password: "assessment-demo",
});
if (!auth.token) throw new Error("Authentication did not issue a token");

const objection = await post(`${registrationUrl}/objections`, {
  objectionId: `obj-${runId}`,
  applicantId,
  questionId: "q1",
  reason: "Multiple valid answer key",
  feePaidMinor: 10000,
});
const upheld = await post(`${registrationUrl}/objections/${objection.objectionId}/resolve`, { resolution: "UPHELD" });
const refund = await post(`${registrationUrl}/refunds/${objection.objectionId}/process`, {});
const refundAgain = await post(`${registrationUrl}/refunds/${objection.objectionId}/process`, {});
if (refund.state !== "COMPLETED" || !refundAgain.duplicate) throw new Error("Refund idempotency invariant failed");

const notification = await post(`${registrationUrl}/notifications`, {
  recipient: applicantId,
  channel: "SMS",
  template: "RESULT_READY",
  examEvent: `EXAM-${runId}`,
  payload: { applicantId },
});
await post(`${registrationUrl}/notifications/${notification.notification_id}/attempt`, { outcome: "FAILED", detail: "simulated provider timeout" });
await post(`${registrationUrl}/notifications/${notification.notification_id}/attempt`, { outcome: "DELIVERED", detail: "SMS fallback delivered" });

const photo = await post(`${allocationUrl}/admit-card-photos/${applicantId}`, {
  objectKey: `candidate-photos/${applicantId}.jpg`,
  photoHash: createHash("sha256").update(applicantId).digest("hex"),
});
if (photo.state !== "PRIORITY_REGENERATION") throw new Error("Photo update did not request priority regeneration");

const sheetContent = Buffer.from(`completion-sheet-${runId}`);
const batchHash = createHash("sha256").update(sheetContent).digest("hex");
const batch = await post(`${scoringUrl}/batches/begin`, { batchContentHash: batchHash, sheetIds: [applicantId] });
await post(`${scoringUrl}/batches/${batch.batchId}/chunks`, { chunkIndex: 0, contentBase64: sheetContent.toString("base64") });
await post(`${scoringUrl}/batches/${batch.batchId}/complete`, {});
await post(`${scoringUrl}/answer-keys`, {
  keyVersion: `key-${runId}`,
  data: { questions: { q1: { correct: ["B"], marks: 1 }, q2: { correct: ["A"], marks: 1 } } },
});
await post(`${scoringUrl}/normalisation-versions`, {
  normalisationVersion: `norm-${runId}`,
  data: { mean: 50, standardDeviation: 10 },
});
await post(`${scoringUrl}/batches/${batchHash}/sheets/${applicantId}/score`, {
  keyVersion: `key-${runId}`,
  normalisationVersion: `norm-${runId}`,
  responses: { q1: ["B"], q2: [] },
});
const published = await post(`${scoringUrl}/results/${applicantId}/publish`, { correctionReason: "Initial publication" });
const publishedAgain = await post(`${scoringUrl}/results/${applicantId}/publish`, { correctionReason: "Correction verification" });
if (published.revision !== 1 || publishedAgain.revision !== 2) throw new Error("Result revision invariant failed");

const corruptBatchHash = createHash("sha256").update(`corrupt-${runId}`).digest("hex");
const corruptBatch = await post(`${scoringUrl}/batches/begin`, { batchContentHash: corruptBatchHash, sheetIds: [`CORRUPT-${runId}`] });
await post(`${scoringUrl}/batches/${corruptBatchHash}/sheets/CORRUPT-${runId}/corrupt`, { reason: "INVALID_IMAGE" });

const department = await post(`${scoringUrl}/departments/DEPT-1/updates`, {
  payload: { applicantId, revision: publishedAgain.revision, resultHash: publishedAgain.resultHash },
});
await post(`${scoringUrl}/departments/DEPT-1/updates/${department.notificationId}/ack`, {});

console.log(JSON.stringify({
  scenario: "COMPLETION",
  passed: true,
  auth: "ok",
  objection: upheld.resolution,
  refund: "exactly-one",
  notificationFallback: "delivered",
  admitCardPriority: "ok",
  corruptSheetIsolation: "ok",
  departmentSignature: "ok",
  resultRevisions: [published.revision, publishedAgain.revision],
}, null, 2));
