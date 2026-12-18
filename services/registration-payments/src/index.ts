import express from "express";
import postgres from "postgres";
import { createEvent, cryptoRandomId, SystemClock, traceIdFromHeader } from "@parikshahub/shared";
import { reconcilePayment, type PaymentState } from "./payment-state.js";

const app = express();
app.use(express.json());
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
  return sql.begin(async (tx) => {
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
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "registration-payments" });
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
