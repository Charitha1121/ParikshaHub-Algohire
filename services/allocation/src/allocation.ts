import { createHash } from "node:crypto";

export interface Preference {
  applicantId: string;
  district: string;
  rank: number;
  applicationTime: string;
  accessibilityNeed: boolean;
}

export interface SeatOption {
  centreId: string;
  centreDistrict: string;
  shift: number;
  seatType: "GROUND_FLOOR" | "STANDARD";
  capacity: number;
  allocated: number;
}

export interface Allocation {
  applicantId: string;
  centreId: string;
  shift: number;
  seatType: "GROUND_FLOOR" | "STANDARD";
}

export function allocate(preferences: readonly Preference[], seats: readonly SeatOption[]): Allocation[] {
  const remaining = seats.map((seat) => ({ ...seat, allocated: seat.allocated }));
  const sorted = [...preferences].sort((a, b) =>
    Number(b.accessibilityNeed) - Number(a.accessibilityNeed) ||
    a.district.localeCompare(b.district) ||
    a.rank - b.rank ||
    a.applicationTime.localeCompare(b.applicationTime) ||
    a.applicantId.localeCompare(b.applicantId)
  );

  const output: Allocation[] = [];
  for (const preference of sorted) {
    const candidates = remaining
      .filter((seat) => seat.allocated < seat.capacity)
      .filter((seat) => seat.centreDistrict === preference.district)
      .sort((a, b) =>
        (preference.accessibilityNeed
          ? Number(b.seatType === "GROUND_FLOOR") - Number(a.seatType === "GROUND_FLOOR")
          : Number(b.seatType === "STANDARD") - Number(a.seatType === "STANDARD")) ||
        a.shift - b.shift ||
        a.centreId.localeCompare(b.centreId)
      );

    const seat = candidates[0];
    if (!seat) continue;
    seat.allocated += 1;
    output.push({
      applicantId: preference.applicantId,
      centreId: seat.centreId,
      shift: seat.shift,
      seatType: seat.seatType,
    });
  }

  return output.sort((a, b) => a.applicantId.localeCompare(b.applicantId));
}

export function allocationInputHash(preferences: readonly Preference[], seats: readonly SeatOption[]): string {
  const data = JSON.stringify({
    preferences: [...preferences].sort((a, b) => a.applicantId.localeCompare(b.applicantId)),
    seats: [...seats].sort((a, b) =>
      a.centreId.localeCompare(b.centreId) ||
      a.shift - b.shift ||
      a.seatType.localeCompare(b.seatType)
    ).map((seat) => ({
      centreId: seat.centreId,
      centreDistrict: seat.centreDistrict,
      shift: seat.shift,
      seatType: seat.seatType,
      capacity: seat.capacity,
    })),
  });
  return createHash("sha256").update(data).digest("hex");
}

export function allocationOutputHash(output: readonly Allocation[]): string {
  const data = [...output]
    .sort((a, b) => a.applicantId.localeCompare(b.applicantId))
    .map((item) => `${item.applicantId}|${item.centreId}|${item.shift}|${item.seatType}`)
    .join("\n");
  return createHash("sha256").update(data).digest("hex");
}
