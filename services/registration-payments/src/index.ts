import express from "express";
import postgres from "postgres";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createEvent, cryptoRandomId, SystemClock, traceIdFromHeader } from "@parikshahub/shared";
import { reconcilePayment, type PaymentState } from "./payment-state.js";

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Trace-ID");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
const clock = new SystemClock();
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://parikshahub:parikshahub@localhost:5433/registration");
const gatewayUrl = process.env.PAYMENT_GATEWAY_URL ?? "http://payment-gateway:3010";

async function reconcileGatewayTransaction(
  gatewayTransactionId: string,
  applicantId: string,
  source: "CALLBACK" | "STATUS",
  state: PaymentState,
  traceId: string,
) {
  try {
    return await sql.begin(async (tx) => {
      await tx`
        INSERT INTO gateway_observations (gateway_transaction_id, source, state, observed_at)
        VALUES (${gatewayTransactionId}, ${source}, ${state}, ${clock.now()})
        ON CONFLICT (gateway_transaction_id, source, observed_at) DO NOTHING
      `;

      const existingRows = await tx`
        SELECT state, amount_minor FROM payments
        WHERE gateway_transaction_id = ${gatewayTransactionId}
      `;
      if (existingRows.length === 0) {
        throw new Error("Payment transaction not found");
      }

      const existingState = existingRows[0].state as PaymentState;
      const historyRows = await tx`
        SELECT source, state, observed_at FROM gateway_observations
        WHERE gateway_transaction_id = ${gatewayTransactionId}
        ORDER BY observed_at
      `;
      const history = historyRows.map((row) => ({
        source: row.source as "CALLBACK" | "STATUS",
        state: row.state as PaymentState,
        observedAt: row.observed_at.toISOString(),
      }));
      const nextState = reconcilePayment(existingState, {
        source,
        state,
        observedAt: clock.now().toISOString(),
      }, history);

      if (nextState === "SUCCEEDED") {
        const existingSuccessRows = await tx`
          SELECT gateway_transaction_id FROM payments
          WHERE applicant_id = ${applicantId}
            AND state = 'SUCCEEDED'
            AND gateway_transaction_id <> ${gatewayTransactionId}
          LIMIT 1
        `;
        if (existingSuccessRows.length > 0) {
          return {
            gatewayTransactionId,
            state: "SUCCEEDED" as const,
            changed: false,
            duplicateSuccess: true,
          };
        }
      }

      if (nextState === existingState) {
        return { gatewayTransactionId, state: nextState, changed: false };
      }

      await tx`
        UPDATE payments SET state = ${nextState}, updated_at = ${clock.now()}
        WHERE gateway_transaction_id = ${gatewayTransactionId}
      `;

      if (nextState === "SUCCEEDED") {
        const event = createEvent(clock, traceId, "fee.succeeded", {
          applicantId,
          gatewayTransactionId,
          amountMinor: Number(existingRows[0].amount_minor),
        });
        await tx`
          INSERT INTO outbox (event_id, type, version, occurred_at, trace_id, payload)
          VALUES (${event.event_id}, ${event.type}, ${event.version}, ${event.occurred_at}, ${event.trace_id}, ${tx.json(event.payload)})
        `;
      }
      return { gatewayTransactionId, state: nextState, changed: true };
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      const successRows = await sql`
        SELECT gateway_transaction_id FROM payments
        WHERE applicant_id = ${applicantId} AND state = 'SUCCEEDED'
        LIMIT 1
      `;
      if (successRows.length > 0) {
        return {
          gatewayTransactionId,
          state: "SUCCEEDED" as const,
          changed: false,
          duplicateSuccess: true,
        };
      }
    }
    throw error;
  }
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "registration-payments" });
});

const authSecret = process.env.AUTH_SECRET ?? "assessment-demo-secret";

function demoCredentials(role: string, password: string): string {
  return createHmac("sha256", authSecret).update(`${role}:${password}`).digest("hex");
}

app.post("/auth/login", async (req, res) => {
  const userId = String(req.body.userId ?? "");
  const role = String(req.body.role ?? "").toUpperCase();
  const password = String(req.body.password ?? "");
  const allowed = new Set(["CANDIDATE","ADMIN","EXAM_CONTROLLER","FINANCE","SCANNING_OPERATOR","REVIEWER","DEPARTMENT"]);
  if (!userId || !allowed.has(role) || !password) {
    return res.status(400).json({ error: "Valid userId, role, and password are required" });
  }
  const credentialHash = demoCredentials(role, password);
  await sql`
    INSERT INTO auth_users (user_id, role, display_name, credential_hash, created_at)
    VALUES (${userId}, ${role}, ${userId}, ${credentialHash}, ${clock.now()})
    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, credential_hash = EXCLUDED.credential_hash
  `;
  const signature = createHmac("sha256", authSecret).update(`${userId}.${role}`).digest("hex");
  res.json({ token: `${Buffer.from(`${userId}.${role}`).toString("base64")}.${signature}`, userId, role });
});

app.get("/auth/me", (req, res) => {
  const token = String(req.header("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const separator = token.lastIndexOf(".");
  if (separator < 0) return res.status(401).json({ error: "Unauthorized" });
  const encoded = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  let decoded: string;
  try { decoded = Buffer.from(encoded, "base64").toString("utf8"); } catch { return res.status(401).json({ error: "Unauthorized" }); }
  const expected = createHmac("sha256", authSecret).update(decoded).digest("hex");
  const actual = Buffer.from(signature);
  const valid = actual.length === Buffer.from(expected).length &&
    timingSafeEqual(actual, Buffer.from(expected));
  if (!valid) return res.status(401).json({ error: "Unauthorized" });
  const [userId, role] = decoded.split(".");
  res.json({ userId, role });
});

app.use((req, res, next) => {
  const traceId = traceIdFromHeader(req.header("x-trace-id"));
  res.setHeader("x-trace-id", traceId);
  res.locals.traceId = traceId;
  next();
});

app.post("/payments/initiate", async (req, res) => {
  const applicantId = String(req.body.applicantId ?? "");
  const amountMinor = Number(req.body.amountMinor ?? 0);
  if (!applicantId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return res.status(400).json({ error: "applicantId and positive amountMinor are required" });
  }
  if (amountMinor !== 50000) {
    return res.status(400).json({ error: "Exam fee must be 50000 minor units" });
  }

  const gatewayResponse = await fetch(`${gatewayUrl}/transactions`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": res.locals.traceId },
    body: JSON.stringify({ applicantId, amountMinor }),
  });
  if (!gatewayResponse.ok) {
    return res.status(502).json({ error: "Payment gateway unavailable" });
  }
  const gateway = await gatewayResponse.json() as { gatewayTransactionId: string };

  await sql`
    INSERT INTO applicants (applicant_id, created_at)
    VALUES (${applicantId}, ${clock.now()})
    ON CONFLICT (applicant_id) DO NOTHING
  `;
  await sql`
    INSERT INTO payments (payment_id, applicant_id, gateway_transaction_id, state, amount_minor, updated_at)
    VALUES (${cryptoRandomId()}, ${applicantId}, ${gateway.gatewayTransactionId}, 'PENDING', ${amountMinor}, ${clock.now()})
    ON CONFLICT (gateway_transaction_id) DO NOTHING
  `;

  res.status(201).json({
    applicantId,
    gatewayTransactionId: gateway.gatewayTransactionId,
    state: "PENDING",
  });
});

app.post("/payments/:gatewayTransactionId/callback", async (req, res) => {
  const gatewayTransactionId = req.params.gatewayTransactionId;
  const state = req.body.state as PaymentState;
  if (!["PENDING", "SUCCEEDED", "FAILED"].includes(state)) {
    return res.status(400).json({ error: "Invalid payment state" });
  }
  const rows = await sql`
    SELECT applicant_id FROM payments WHERE gateway_transaction_id = ${gatewayTransactionId}
  `;
  if (rows.length === 0) return res.status(404).json({ error: "Payment transaction not found" });

  const result = await reconcileGatewayTransaction(
    gatewayTransactionId,
    rows[0].applicant_id,
    "CALLBACK",
    state,
    res.locals.traceId,
  );
  res.json(result);
});

app.post("/payments/:gatewayTransactionId/reconcile", async (req, res) => {
  const gatewayTransactionId = req.params.gatewayTransactionId;
  const paymentRows = await sql`
    SELECT applicant_id FROM payments WHERE gateway_transaction_id = ${gatewayTransactionId}
  `;
  if (paymentRows.length === 0) return res.status(404).json({ error: "Payment transaction not found" });

  const gatewayResponse = await fetch(`${gatewayUrl}/transactions/${gatewayTransactionId}/status`, {
    headers: { "x-trace-id": res.locals.traceId },
  });
  if (!gatewayResponse.ok) return res.status(502).json({ error: "Gateway status query failed" });
  const gateway = await gatewayResponse.json() as { state: PaymentState };
  const result = await reconcileGatewayTransaction(
    gatewayTransactionId,
    paymentRows[0].applicant_id,
    "STATUS",
    gateway.state,
    res.locals.traceId,
  );
  res.json(result);
});

app.post("/objections", async (req, res) => {
  const objectionId = String(req.body.objectionId ?? cryptoRandomId());
  const applicantId = String(req.body.applicantId ?? "");
  const questionId = String(req.body.questionId ?? "");
  const reason = String(req.body.reason ?? "");
  const feePaidMinor = Number(req.body.feePaidMinor ?? 10000);
  if (!applicantId || !questionId || !reason || feePaidMinor !== 10000) {
    return res.status(400).json({ error: "Valid objection data and ₹100 fee are required" });
  }
  await sql`
    INSERT INTO objections (objection_id, applicant_id, question_id, reason, fee_paid_minor, state, updated_at)
    VALUES (${objectionId}, ${applicantId}, ${questionId}, ${reason}, 10000, 'PENDING', ${clock.now()})
    ON CONFLICT (objection_id) DO NOTHING
  `;
  res.status(201).json({ objectionId, applicantId, state: "PENDING" });
});

app.post("/objections/:objectionId/resolve", async (req, res) => {
  const objectionId = req.params.objectionId;
  const resolution = String(req.body.resolution ?? "").toUpperCase();
  if (!["UPHELD", "REJECTED"].includes(resolution)) {
    return res.status(400).json({ error: "resolution must be UPHELD or REJECTED" });
  }
  const result = await sql.begin(async (tx) => {
    const rows = await tx`
      SELECT objection_id, state FROM objections WHERE objection_id = ${objectionId} FOR UPDATE
    `;
    if (rows.length === 0) throw new Error("OBJECTION_NOT_FOUND");
    await tx`
      UPDATE objections SET state = ${resolution}, resolution = ${resolution}, updated_at = ${clock.now()}
      WHERE objection_id = ${objectionId}
    `;
    if (resolution === "UPHELD") {
      await tx`
        INSERT INTO refunds (refund_id, objection_id, state, amount_minor, updated_at)
        VALUES (${`refund-${objectionId}`}, ${objectionId}, 'QUEUED', 10000, ${clock.now()})
        ON CONFLICT (objection_id) DO NOTHING
      `;
    }
    return resolution;
  }).catch((error) => {
    if (error.message === "OBJECTION_NOT_FOUND") return null;
    throw error;
  });
  if (!result) return res.status(404).json({ error: "Objection not found" });
  res.json({ objectionId, resolution: result, refund: result === "UPHELD" ? "QUEUED" : "NOT_REQUIRED" });
});

app.post("/notifications", async (req, res) => {
  const recipient = String(req.body.recipient ?? "");
  const channel = String(req.body.channel ?? "").toUpperCase();
  const template = String(req.body.template ?? "");
  const examEvent = String(req.body.examEvent ?? "");
  if (!recipient || !["SMS","WHATSAPP","DEPARTMENT"].includes(channel) || !template || !examEvent) {
    return res.status(400).json({ error: "Valid notification recipient, channel, template, and examEvent are required" });
  }
  const notificationId = cryptoRandomId();
  await sql`
    INSERT INTO notifications (notification_id, recipient, channel, template, exam_event, state, attempt_count, payload, created_at, updated_at)
    VALUES (${notificationId}, ${recipient}, ${channel}, ${template}, ${examEvent}, 'QUEUED', 0,
      ${sql.json(JSON.parse(JSON.stringify(req.body.payload ?? {})))}, ${clock.now()}, ${clock.now()})
    ON CONFLICT (recipient, channel, template, exam_event) DO NOTHING
  `;
  const existing = await sql`
    SELECT notification_id, state, attempt_count FROM notifications
    WHERE recipient = ${recipient} AND channel = ${channel} AND template = ${template} AND exam_event = ${examEvent}
  `;
  res.status(202).json(existing[0] ?? { notificationId, state: "QUEUED" });
});

app.post("/refunds/:objectionId/process", async (req, res) => {
  const objectionId = req.params.objectionId;
  const result = await sql.begin(async (tx) => {
    const rows = await tx`
      SELECT refund_id, state FROM refunds WHERE objection_id = ${objectionId} FOR UPDATE
    `;
    if (rows.length === 0) return null;
    if (rows[0].state === "COMPLETED") {
      return { refundId: rows[0].refund_id, state: "COMPLETED", duplicate: true };
    }
    await tx`
      UPDATE refunds SET state = 'COMPLETED', updated_at = ${clock.now()}
      WHERE objection_id = ${objectionId}
    `;
    return { refundId: rows[0].refund_id, state: "COMPLETED", duplicate: false };
  });
  if (!result) return res.status(404).json({ error: "Refund not found" });
  res.json({ objectionId, ...result });
});

app.post("/notifications/:notificationId/attempt", async (req, res) => {
  const notificationId = req.params.notificationId;
  const outcome = String(req.body.outcome ?? "").toUpperCase();
  if (!["DELIVERED","FAILED","DEAD_LETTER"].includes(outcome)) {
    return res.status(400).json({ error: "Invalid notification outcome" });
  }
  await sql.begin(async (tx) => {
    const rows = await tx`
      SELECT notification_id, attempt_count FROM notifications WHERE notification_id = ${notificationId} FOR UPDATE
    `;
    if (rows.length === 0) throw new Error("NOTIFICATION_NOT_FOUND");
    const attemptCount = Number(rows[0].attempt_count) + 1;
    await tx`
      INSERT INTO notification_attempts (attempt_id, notification_id, outcome, attempted_at, detail)
      VALUES (${cryptoRandomId()}, ${notificationId}, ${outcome}, ${clock.now()}, ${String(req.body.detail ?? "")})
    `;
    const state = outcome === "DELIVERED" ? "DELIVERED" : attemptCount >= 5 ? "DEAD_LETTER" : "RETRY";
    await tx`
      UPDATE notifications
      SET state = ${state}, attempt_count = ${attemptCount},
        next_attempt_at = ${outcome === "FAILED" ? new Date(clock.now().getTime() + Math.pow(2, attemptCount) * 1000) : null},
        updated_at = ${clock.now()}
      WHERE notification_id = ${notificationId}
    `;
  }).catch((error) => {
    if (error.message === "NOTIFICATION_NOT_FOUND") return null;
    throw error;
  });
  res.json({ notificationId, outcome });
});

app.get("/payments/:applicantId", async (req, res) => {
  const rows = await sql`
    SELECT gateway_transaction_id, state, amount_minor, updated_at
    FROM payments WHERE applicant_id = ${req.params.applicantId}
    ORDER BY updated_at DESC
  `;
  res.json({ payments: rows });
});

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => process.stdout.write(`registration-payments listening on ${port}\n`));
