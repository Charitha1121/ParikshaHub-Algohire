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
    headers: { "content-type": "application/json", "x-trace-id": "p2-run" },
    body: JSON.stringify(body),
  });
}

await post(`${allocationUrl}/allocation/centre`, {
  centreId: "C-NORTH-1",
  name: "North Exam Centre",
  district: "North",
  seats: [
    { shift: 1, seatType: "GROUND_FLOOR", capacity: 2 },
    { shift: 1, seatType: "STANDARD", capacity: 10 },
  ],
});
await post(`${allocationUrl}/allocation/centre`, {
  centreId: "C-SOUTH-1",
  name: "South Exam Centre",
  district: "South",
  seats: [{ shift: 1, seatType: "STANDARD", capacity: 10 }],
});

await post(`${allocationUrl}/allocation/preference`, {
  applicantId: "A1",
  district: "North",
  rank: 1,
  applicationTime: "2026-12-19T09:00:00Z",
  accessibilityNeed: true,
});
await post(`${allocationUrl}/allocation/preference`, {
  applicantId: "A2",
  district: "North",
  rank: 1,
  applicationTime: "2026-12-19T09:01:00Z",
  accessibilityNeed: false,
});

const run = await post(`${allocationUrl}/allocation/runs`, {});
if (!run.outputHash || run.allocations.length !== 2) throw new Error("P2 allocation run invariant failed");
const sameShapeRun = await post(`${allocationUrl}/allocation/runs`, {});
if (sameShapeRun.outputHash !== run.outputHash) throw new Error("P2 allocation determinism invariant failed");

console.log(JSON.stringify({
  scenario: "P2",
  passed: true,
  allocations: run.allocations.length,
  inputHash: run.inputHash,
  outputHash: run.outputHash,
  accessibilityPlacedFirst: run.allocations.find((item) => item.applicantId === "A1")?.seatType === "GROUND_FLOOR",
}, null, 2));
