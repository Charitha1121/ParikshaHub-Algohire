import { describe, expect, it } from "vitest";
import { reconcilePayment } from "../src/payment-state.js";

describe("gateway payment reconciliation", () => {
  it("is idempotent when the same callback arrives twice", () => {
    const observation = { source: "CALLBACK" as const, state: "SUCCEEDED" as const, observedAt: "2026-12-19T10:00:00Z" };
    expect(reconcilePayment("PENDING", observation)).toBe("SUCCEEDED");
    expect(reconcilePayment("SUCCEEDED", observation)).toBe("SUCCEEDED");
  });

  it("late success callback wins over an earlier failed status", () => {
    const failed = { source: "STATUS" as const, state: "FAILED" as const, observedAt: "2026-12-19T10:00:00Z" };
    const success = { source: "CALLBACK" as const, state: "SUCCEEDED" as const, observedAt: "2026-12-19T10:01:00Z" };
    expect(reconcilePayment("FAILED", success, [failed])).toBe("SUCCEEDED");
  });

  it("a failed status cannot revoke terminal success", () => {
    const failed = { source: "STATUS" as const, state: "FAILED" as const, observedAt: "2026-12-19T10:00:00Z" };
    expect(reconcilePayment("SUCCEEDED", failed)).toBe("SUCCEEDED");
  });

  it("a repeated success observation remains stable", () => {
    const first = { source: "CALLBACK" as const, state: "SUCCEEDED" as const, observedAt: "2026-12-19T10:00:00Z" };
    const duplicate = { source: "CALLBACK" as const, state: "SUCCEEDED" as const, observedAt: "2026-12-19T10:00:01Z" };
    expect(reconcilePayment("SUCCEEDED", first, [first])).toBe("SUCCEEDED");
    expect(reconcilePayment("SUCCEEDED", duplicate, [first, duplicate])).toBe("SUCCEEDED");
  });

  it("failed is stable when no success has been observed", () => {
    const failed = { source: "STATUS" as const, state: "FAILED" as const, observedAt: "2026-12-19T10:00:00Z" };
    expect(reconcilePayment("PENDING", failed, [])).toBe("FAILED");
  });

  it("pending remains pending for a pending observation", () => {
    const pending = { source: "STATUS" as const, state: "PENDING" as const, observedAt: "2026-12-19T10:00:00Z" };
    expect(reconcilePayment(undefined, pending)).toBe("PENDING");
  });
});
