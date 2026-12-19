import express from "express";
import postgres from "postgres";
import { Queue } from "bullmq";
import { SystemClock, traceIdFromHeader } from "@parikshahub/shared";
import { randomUUID } from "node:crypto";
import { allocate, allocationInputHash, allocationOutputHash, type Preference, type SeatOption } from "./allocation.js";

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Trace-ID");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5434/allocation");
const clock = new SystemClock();
const queue = new Queue("admitcard", {
  connection: { host: process.env.REDIS_HOST ?? "redis", port: Number(process.env.REDIS_PORT ?? 6379) },
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "allocation" }));
app.use((req, res, next) => {
  const traceId = traceIdFromHeader(req.header("x-trace-id"));
  res.setHeader("x-trace-id", traceId);
  res.locals.traceId = traceId;
  next();
});

app.post("/admit-card-requests", async (req, res) => {
  const applicantId = String(req.body.applicantId ?? "");
  if (!applicantId) return res.status(400).json({ error: "applicantId is required" });
  const objectKey = `admit-cards/${applicantId}.pdf`;

  await sql`
    INSERT INTO admit_card_requests (applicant_id, state, trace_id, object_key, updated_at)
    VALUES (${applicantId}, 'REQUESTED', ${res.locals.traceId}, ${objectKey}, now())
    ON CONFLICT (applicant_id) DO UPDATE SET
      trace_id = EXCLUDED.trace_id,
      object_key = EXCLUDED.object_key,
      updated_at = now()
  `;
  await queue.add("generate-admit-card", {
    applicantId,
    objectKey,
    traceId: res.locals.traceId,
    priority: Boolean(req.body.priority),
  }, {
    jobId: req.body.priority ? `admit-urgent-${applicantId}-${randomUUID()}` : `admit-${applicantId}`,
    priority: req.body.priority ? 1 : 10,
    attempts: 5,
    backoff: { type: "exponential", delay: 500 },
    removeOnComplete: 1000,
  });
  res.status(202).json({ applicantId, state: "REQUESTED", objectKey });
});

app.get("/admit-card-requests/:applicantId", async (req, res) => {
  const rows = await sql`
    SELECT applicant_id, state, trace_id, object_key, updated_at
    FROM admit_card_requests WHERE applicant_id = ${req.params.applicantId}
  `;
  res.json(rows[0] ?? null);
});

app.post("/admit-card-photos/:applicantId", async (req, res) => {
  const applicantId = req.params.applicantId;
  const objectKey = String(req.body.objectKey ?? `candidate-photos/${applicantId}.jpg`);
  const photoHash = String(req.body.photoHash ?? "");
  if (!photoHash) return res.status(400).json({ error: "photoHash is required" });
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO admit_card_photos (applicant_id, object_key, photo_hash, updated_at)
      VALUES (${applicantId}, ${objectKey}, ${photoHash}, ${clock.now()})
      ON CONFLICT (applicant_id) DO UPDATE SET object_key = EXCLUDED.object_key, photo_hash = EXCLUDED.photo_hash, updated_at = EXCLUDED.updated_at
    `;
    await tx`
      UPDATE admit_cards SET invalidated_at = ${clock.now()}, replacement_for = applicant_id
      WHERE applicant_id = ${applicantId}
    `;
  });
  await queue.add("generate-admit-card", {
    applicantId,
    objectKey: `admit-cards/${applicantId}.pdf`,
    traceId: res.locals.traceId,
    priority: true,
  }, {
    jobId: `admit-photo-${applicantId}-${randomUUID()}`,
    priority: 1,
    attempts: 5,
  });
  res.status(202).json({ applicantId, state: "PRIORITY_REGENERATION", objectKey });
});

app.get("/admit-cards/:applicantId/verify/:verificationId", async (req, res) => {
  const rows = await sql`
    SELECT applicant_id, state, verification_id, invalidated_at
    FROM admit_cards WHERE applicant_id = ${req.params.applicantId}
  `;
  if (rows.length === 0) return res.status(404).json({ valid: false, reason: "NOT_FOUND" });
  const card = rows[0];
  const valid = card.verification_id === req.params.verificationId && card.invalidated_at === null;
  res.json({ valid, applicantId: card.applicant_id, invalidated: card.invalidated_at !== null });
});

app.post("/allocation/preference", async (req, res) => {
  const applicantId = String(req.body.applicantId ?? "");
  const district = String(req.body.district ?? "");
  const rank = Number(req.body.rank);
  const applicationTime = String(req.body.applicationTime ?? "");
  const accessibilityNeed = Boolean(req.body.accessibilityNeed);
  const districtPreferences = req.body.districtPreferences as Array<{ district: string; rank: number }> | undefined;
  if (districtPreferences) {
    if (districtPreferences.length !== 3 ||
        districtPreferences.map((item) => item.rank).sort().join(",") !== "1,2,3") {
      return res.status(400).json({ error: "Exactly three district preferences with ranks 1, 2, and 3 are required" });
    }
    await sql.begin(async (tx) => {
      for (const preference of districtPreferences) {
        await tx`
          INSERT INTO applicant_district_preferences (applicant_id, district, rank, application_time, accessibility_need, scribe_required)
          VALUES (${applicantId}, ${preference.district}, ${preference.rank}, ${req.body.applicationTime ? req.body.applicationTime : clock.now()}, ${Boolean(req.body.accessibilityNeed)}, ${Boolean(req.body.scribeRequired)})
          ON CONFLICT (applicant_id, rank) DO UPDATE SET district = EXCLUDED.district, application_time = EXCLUDED.application_time
        `;
      }
    });
    return res.status(201).json({ applicantId, districtPreferences: districtPreferences.length });
  }
  if (!applicantId || !district || !Number.isInteger(rank) || !applicationTime) {
    return res.status(400).json({ error: "applicantId, district, rank, and applicationTime are required" });
  }
  await sql`
    INSERT INTO preferences (applicant_id, district, rank, application_time, accessibility_need)
    VALUES (${applicantId}, ${district}, ${rank}, ${applicationTime}, ${accessibilityNeed})
    ON CONFLICT (applicant_id) DO UPDATE SET
      district = EXCLUDED.district,
      rank = EXCLUDED.rank,
      application_time = EXCLUDED.application_time,
      accessibility_need = EXCLUDED.accessibility_need
  `;
  res.status(201).json({ applicantId });
});

app.post("/allocation/centre", async (req, res) => {
  const centreId = String(req.body.centreId ?? "");
  const name = String(req.body.name ?? centreId);
  const district = String(req.body.district ?? "");
  if (!centreId || !district) return res.status(400).json({ error: "centreId and district are required" });
  await sql.begin(async (tx) => {
    await tx`INSERT INTO centres (centre_id, name, district) VALUES (${centreId}, ${name}, ${district}) ON CONFLICT (centre_id) DO UPDATE SET name = EXCLUDED.name, district = EXCLUDED.district`;
    for (const seat of (req.body.seats as Array<{ shift: number; seatType: "GROUND_FLOOR" | "STANDARD"; capacity: number }> ?? [])) {
      await tx`
        INSERT INTO seats (centre_id, shift, seat_type, capacity, allocated)
        VALUES (${centreId}, ${seat.shift}, ${seat.seatType}, ${seat.capacity}, 0)
        ON CONFLICT (centre_id, shift, seat_type) DO UPDATE SET capacity = EXCLUDED.capacity
      `;
    }
  });
  res.status(201).json({ centreId });
});

app.post("/allocation/centres/:centreId/cancel", async (req, res) => {
  const centreId = req.params.centreId;
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO centre_cancellations (centre_id, reason, cancelled_at)
      VALUES (${centreId}, ${String(req.body.reason ?? "CENTRE_CANCELLED")}, ${clock.now()})
      ON CONFLICT (centre_id) DO UPDATE SET reason = EXCLUDED.reason, cancelled_at = EXCLUDED.cancelled_at
    `;
    await tx`DELETE FROM seats WHERE centre_id = ${centreId}`;
    await tx`DELETE FROM allocations WHERE centre_id = ${centreId}`;
  });
  res.status(202).json({ centreId, state: "CANCELLED", reallocationRequired: true });
});

app.post("/allocation/runs", async (_req, res) => {
  const preferenceRows = await sql`
    SELECT applicant_id, district, rank, application_time, accessibility_need
    FROM preferences ORDER BY applicant_id
  `;
  const seatRows = await sql`
    SELECT c.centre_id, c.district, s.shift, s.seat_type, s.capacity, s.allocated
    FROM seats s JOIN centres c ON c.centre_id = s.centre_id
    ORDER BY c.centre_id, s.shift, s.seat_type
  `;
  const preferences: Preference[] = preferenceRows.map((row) => ({
    applicantId: row.applicant_id,
    district: row.district,
    rank: Number(row.rank),
    applicationTime: row.application_time.toISOString(),
    accessibilityNeed: Boolean(row.accessibility_need),
  }));
  const seats: SeatOption[] = seatRows.map((row) => ({
    centreId: row.centre_id,
    centreDistrict: row.district,
    shift: Number(row.shift),
    seatType: row.seat_type,
    capacity: Number(row.capacity),
    allocated: Number(row.allocated),
  }));
  const result = allocate(preferences, seats);
  const inputHash = allocationInputHash(preferences, seats);
  const existingRun = await sql`
    SELECT ar.run_id, ar.output_hash
    FROM allocation_runs ar
    WHERE ar.input_hash = ${inputHash}
    ORDER BY ar.created_at DESC
    LIMIT 1
  `;
  if (existingRun.length > 0) {
    const existingAllocations = await sql`
      SELECT applicant_id, centre_id, shift, seat_type
      FROM allocations WHERE run_id = ${existingRun[0].run_id}
      ORDER BY applicant_id
    `;
    return res.status(200).json({
      allocations: existingAllocations.map((item) => ({
        applicantId: item.applicant_id,
        centreId: item.centre_id,
        shift: Number(item.shift),
        seatType: item.seat_type,
      })),
      inputHash,
      outputHash: existingRun[0].output_hash,
      duplicate: true,
    });
  }

  await sql.begin(async (tx) => {
    const runId = `run-${randomUUID()}`;
    await tx`
      INSERT INTO allocation_runs (run_id, input_hash, output_hash, created_at)
      VALUES (${runId}, ${allocationInputHash(preferences, seats)}, ${allocationOutputHash(result)}, ${clock.now()})
    `;
    for (const item of result) {
      await tx`
        INSERT INTO allocations (run_id, applicant_id, centre_id, shift, seat_type)
        VALUES (${runId}, ${item.applicantId}, ${item.centreId}, ${item.shift}, ${item.seatType})
        ON CONFLICT (run_id, applicant_id) DO NOTHING
      `;
      const updated = await tx`
        UPDATE seats SET allocated = allocated + 1
        WHERE centre_id = ${item.centreId}
          AND shift = ${item.shift}
          AND seat_type = ${item.seatType}
          AND allocated < capacity
        RETURNING allocated
      `;
      if (updated.length !== 1) {
        throw new Error(`Seat capacity changed during allocation: ${item.centreId}/${item.shift}/${item.seatType}`);
      }
    }
  });
  res.status(201).json({
    allocations: result,
    inputHash,
    outputHash: allocationOutputHash(result),
  });
});
const port = Number(process.env.PORT ?? 3002);
app.listen(port, () => process.stdout.write(`allocation listening on ${port}\n`));
