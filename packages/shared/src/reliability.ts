export interface OutboxRow<T = unknown> {
  event_id: string;
  type: string;
  version: number;
  occurred_at: string;
  trace_id: string;
  payload: T;
  sent_at: string | null;
}

export interface ProcessedEvent {
  event_id: string;
  consumer: string;
  processed_at: string;
}

export function backoffDelayMs(attempt: number, baseMs = 500, maxMs = 30_000): number {
  if (attempt < 1) {
    throw new Error("attempt must be at least 1");
  }
  return Math.min(baseMs * 2 ** (attempt - 1), maxMs);
}

export function isSupportedEnvelopeVersion(version: number, supported = 1): boolean {
  return version <= supported;
}
