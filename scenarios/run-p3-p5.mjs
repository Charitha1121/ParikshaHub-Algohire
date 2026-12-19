import { createHash } from "node:crypto";

const scoringUrl = process.env.SCORING_URL ?? "http://localhost:3003";
const allocationUrl = process.env.ALLOCATION_URL ?? "http://localhost:3002";

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${url}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}

async function post(url, body) {
  return request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "p3-p5-run" },
    body: JSON.stringify(body),
  });
}

const sheetContent = Buffer.from("answer-sheet-P345");
const batchContentHash = createHash("sha256").update(sheetContent).digest("hex");
const batch = await post(`${scoringUrl}/batches/begin`, {
  batchContentHash,
  sheetIds: ["S001", "S002"],
});

await post(`${scoringUrl}/batches/${batch.batchId}/chunks`, {
  chunkIndex: 0,
  contentBase64: sheetContent.toString("base64"),
});
const complete = await request(`${scoringUrl}/batches/${batch.batchId}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-trace-id": "p3-p5-run" },
  body: "{}",
});
const duplicate = await post(`${scoringUrl}/batches/begin`, { batchContentHash, sheetIds: ["S001", "S002"] });
if (!duplicate.duplicate) throw new Error("Duplicate batch was not treated as no-op");

await post(`${scoringUrl}/batches/${batchContentHash}/sheets/S002/unreadable`, { reason: "BLURRED" });
const blocked = await request(`${scoringUrl}/batches/${batch.batchId}/publish`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-trace-id": "p3-p5-run" },
  body: "{}",
}).catch((error) => ({ blockedByReview: String(error.message).includes("409") }));
if (!blocked.blockedByReview) {
  if (blocked.state !== "BLOCKED") throw new Error("Review queue did not block publication");
}

await post(`${scoringUrl}/answer-keys`, {
  keyVersion: "key-v1",
  data: {
    questions: {
      q1: { correct: ["B"], marks: 1 },
      q2: { correct: ["A", "C"], marks: 2, multiCorrect: true },
      q3: { correct: ["D"], marks: 1 },
      q4: { correct: ["A"], marks: 1, dropped: true },
      q5: { correct: ["C"], marks: 1 },
    },
  },
});
await post(`${scoringUrl}/normalisation-versions`, {
  normalisationVersion: "norm-v1",
  data: { mean: 50, standardDeviation: 10 },
});
const scored = await post(`${scoringUrl}/batches/${batchContentHash}/sheets/S001/score`, {
  keyVersion: "key-v1",
  normalisationVersion: "norm-v1",
  responses: { q1: ["B"], q2: ["A", "C"], q3: ["A"], q4: ["A"], q5: ["C"] },
});
if (scored.rawMarks !== 4.75) throw new Error("P4 scenario did not score the revised key correctly");

const card = await post(`${allocationUrl}/admit-card-requests`, { applicantId: "S001" });
const cardAgain = await post(`${allocationUrl}/admit-card-requests`, { applicantId: "S001" });
if (card.objectKey !== cardAgain.objectKey) throw new Error("Admit-card object key changed on retry");

console.log(JSON.stringify({
  scenario: "P3-P5",
  passed: true,
  batchId: batch.batchId,
  batchState: complete.state,
  duplicateBatch: "no-op",
  reviewPublication: "blocked",
  rescoredRawMarks: scored.rawMarks,
  rescoredMarks: scored.marks,
  admitCardObjectKey: card.objectKey,
}, null, 2));
