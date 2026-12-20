export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class FixedClock implements Clock {
  constructor(private value: Date) {}
  now(): Date {
    return new Date(this.value);
  }
  set(value: Date): void {
    // Mutable test control keeps scenario clocks deterministic.
    this.value = new Date(value);
  }
}

export interface EventEnvelope<T = unknown> {
  event_id: string;
  type: string;
  version: number;
  occurred_at: string;
  trace_id: string;
  payload: T;
}

export function createEvent<T>(
  clock: Clock,
  traceId: string,
  type: string,
  payload: T,
  eventId = cryptoRandomId(),
): EventEnvelope<T> {
  return {
    event_id: eventId,
    type,
    version: 1,
    occurred_at: clock.now().toISOString(),
    trace_id: traceId,
    payload,
  };
}

export function cryptoRandomId(): string {
  return globalThis.crypto.randomUUID();
}

export function traceIdFromHeader(value: string | undefined): string {
  return value?.trim() || cryptoRandomId();
}


export interface LogFields {
  traceId: string;
  [key: string]: unknown;
}

export function log(level: "info" | "warn" | "error", message: string, fields: LogFields): void {
  process.stdout.write(`${JSON.stringify({ level, message, ...fields, timestamp: new Date().toISOString() })}\n`);
}

export * from "./reliability.js";
