import { describe, expect, it } from "vitest";
import { allocate, allocationInputHash, allocationOutputHash, type Preference, type SeatOption } from "../src/allocation.js";

const seats: SeatOption[] = [
  { centreId: "C1", centreDistrict: "North", shift: 1, seatType: "GROUND_FLOOR", capacity: 2, allocated: 0 },
  { centreId: "C1", centreDistrict: "North", shift: 1, seatType: "STANDARD", capacity: 2, allocated: 0 },
  { centreId: "C2", centreDistrict: "South", shift: 2, seatType: "STANDARD", capacity: 2, allocated: 0 },
];

describe("deterministic allocation", () => {
  it("places accessibility candidates first and uses ground-floor seats", () => {
    const preferences: Preference[] = [
      { applicantId: "A2", district: "North", rank: 2, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "A1", district: "North", rank: 1, applicationTime: "2026-12-19T11:00:00Z", accessibilityNeed: true },
    ];
    const result = allocate(preferences, seats);
    expect(result.find((item) => item.applicantId === "A1")?.seatType).toBe("GROUND_FLOOR");
  });

  it("is byte deterministic for the same input", () => {
    const preferences: Preference[] = [
      { applicantId: "A3", district: "South", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "A2", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "A1", district: "North", rank: 1, applicationTime: "2026-12-19T09:00:00Z", accessibilityNeed: false },
    ];
    const first = allocate(preferences, seats);
    const second = allocate([...preferences].reverse(), [...seats].reverse());
    expect(allocationOutputHash(first)).toBe(allocationOutputHash(second));
  });

  it("never allocates more than capacity", () => {
    const smallSeats: SeatOption[] = [
      { centreId: "C1", centreDistrict: "North", shift: 1, seatType: "STANDARD", capacity: 1, allocated: 0 },
    ];
    const preferences: Preference[] = [
      { applicantId: "A1", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "A2", district: "North", rank: 2, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
    ];
    expect(allocate(preferences, smallSeats)).toHaveLength(1);
  });

  it("uses stable applicant ID after equal application time", () => {
    const preferences: Preference[] = [
      { applicantId: "B", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "A", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
    ];
    expect(allocate(preferences, seats)[0].applicantId).toBe("A");
  });

  it("hashes input independently of array order", () => {
    const preferences: Preference[] = [
      { applicantId: "A", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: false },
      { applicantId: "B", district: "South", rank: 1, applicationTime: "2026-12-19T11:00:00Z", accessibilityNeed: false },
    ];
    expect(allocationInputHash(preferences, seats)).toBe(allocationInputHash([...preferences].reverse(), [...seats].reverse()));
  });

  it("falls back to a standard seat when ground-floor capacity is exhausted", () => {
    const sparse: SeatOption[] = [
      { centreId: "C1", centreDistrict: "North", shift: 1, seatType: "GROUND_FLOOR", capacity: 1, allocated: 0 },
      { centreId: "C1", centreDistrict: "North", shift: 1, seatType: "STANDARD", capacity: 2, allocated: 0 },
    ];
    const preferences: Preference[] = [
      { applicantId: "A1", district: "North", rank: 1, applicationTime: "2026-12-19T10:00:00Z", accessibilityNeed: true },
      { applicantId: "A2", district: "North", rank: 2, applicationTime: "2026-12-19T10:01:00Z", accessibilityNeed: true },
    ];
    const result = allocate(preferences, sparse);
    expect(result.find((item) => item.applicantId === "A1")?.seatType).toBe("GROUND_FLOOR");
    expect(result.find((item) => item.applicantId === "A2")?.seatType).toBe("STANDARD");
  });
});
