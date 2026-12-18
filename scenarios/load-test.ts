import { allocate, allocationOutputHash, type Preference, type SeatOption } from "../services/allocation/src/allocation.js";
import { performance } from "node:perf_hooks";

const applicantCount = 2_000;
const districts = Array.from({ length: 20 }, (_, index) => `D${index + 1}`);
const preferences: Preference[] = Array.from({ length: applicantCount }, (_, index) => ({
  applicantId: `A${String(index + 1).padStart(4, "0")}`,
  district: districts[index % districts.length],
  rank: (index % 5) + 1,
  applicationTime: new Date(Date.UTC(2026, 11, 19, 10, 0, index % 60)).toISOString(),
  accessibilityNeed: index % 20 === 0,
}));

const seats: SeatOption[] = districts.flatMap((district, districtIndex) =>
  [1, 2, 3].flatMap((shift) => [
    {
      centreId: `C${districtIndex + 1}-${shift}`,
      centreDistrict: district,
      shift,
      seatType: "STANDARD" as const,
      capacity: 100,
      allocated: 0,
    },
    {
      centreId: `C${districtIndex + 1}-GF-${shift}`,
      centreDistrict: district,
      shift,
      seatType: "GROUND_FLOOR" as const,
      capacity: 10,
      allocated: 0,
    },
  ])
);

const start = performance.now();
const output = allocate(preferences, seats);
const elapsedMs = performance.now() - start;
const uniqueApplicants = new Set(output.map((item) => item.applicantId)).size;

if (output.length !== applicantCount) {
  throw new Error(`Only ${output.length}/${applicantCount} applicants allocated`);
}
if (uniqueApplicants !== applicantCount) {
  throw new Error("Duplicate applicant allocation detected");
}
for (const item of output) {
  if (!item.centreId || item.shift < 1 || item.shift > 3) {
    throw new Error("Invalid allocation emitted");
  }
}

console.log(JSON.stringify({
  applicants: applicantCount,
  centres: 20,
  shifts: 3,
  allocated: output.length,
  elapsedMs: Math.round(elapsedMs * 100) / 100,
  throughputPerSecond: Math.round(applicantCount / (elapsedMs / 1000)),
  outputHash: allocationOutputHash(output),
}, null, 2));
