import { describe, expect, it } from "vitest";
import { FixedClock, createEvent, traceIdFromHeader, backoffDelayMs, isSupportedEnvelopeVersion } from "../src/index.js";

describe("event envelope", () => {
  it("uses the injected clock and preserves the trace id", () => {
    const clock = new FixedClock(new Date("2026-12-19T10:00:00.000Z"));
    const event = createEvent(clock, "trace-1", "fee.succeeded", { applicantId: "a1" }, "event-1");
    expect(event).toMatchObject({
      event_id: "event-1",
      type: "fee.succeeded",
      version: 1,
      occurred_at: "2026-12-19T10:00:00.000Z",
      trace_id: "trace-1",
    });
  });

  it("generates a trace id only when the header is absent", () => {
    expect(traceIdFromHeader(" supplied-trace ")).toBe("supplied-trace");
    expect(traceIdFromHeader(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("uses bounded exponential retry delays", () => {
    expect(backoffDelayMs(1)).toBe(500);
    expect(backoffDelayMs(3)).toBe(2000);
    expect(backoffDelayMs(20)).toBe(30000);
  });

  it("ignores future or unsupported envelope versions by a supported boundary", () => {
    expect(isSupportedEnvelopeVersion(1)).toBe(true);
    expect(isSupportedEnvelopeVersion(2)).toBe(false);
  });
});
