import { describe, expect, it } from "vitest";
import { admitCardObjectKey } from "../src/admit-card.js";

describe("admit-card idempotency", () => {
  it("uses a deterministic object key for a candidate", () => {
    expect(admitCardObjectKey("A100")).toBe("admit-cards/A100.pdf");
  });

  it("fails closed for a missing candidate", () => {
    expect(() => admitCardObjectKey("")).toThrow("applicantId is required");
  });
});
