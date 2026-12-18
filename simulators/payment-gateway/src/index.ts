import express from "express";
import { cryptoRandomId, traceIdFromHeader } from "@parikshahub/shared";

const app = express();
app.use(express.json());

type GatewayState = "PENDING" | "SUCCEEDED" | "FAILED";

interface Transaction {
  gatewayTransactionId: string;
  applicantId: string;
  amountMinor: number;
  state: GatewayState;
  timeoutMs: number;
  duplicateCallback: boolean;
  lateCallback: boolean;
  disagreement: boolean;
}

const transactions = new Map<string, Transaction>();

app.use((req, res, next) => {
  res.setHeader("x-trace-id", traceIdFromHeader(req.header("x-trace-id")));
  next();
});

app.get("/health", (_req, res) => res.json({ status: "ok", simulator: "payment-gateway" }));

app.post("/transactions", (req, res) => {
  const gatewayTransactionId = cryptoRandomId();
  const applicantId = String(req.body.applicantId ?? "");
  const amountMinor = Number(req.body.amountMinor ?? 0);
  if (!applicantId || amountMinor <= 0) {
    return res.status(400).json({ error: "Invalid transaction" });
  }

  const transaction: Transaction = {
    gatewayTransactionId,
    applicantId,
    amountMinor,
    state: "PENDING",
    timeoutMs: Number(req.body.timeoutMs ?? 0),
    duplicateCallback: Boolean(req.body.duplicateCallback),
    lateCallback: Boolean(req.body.lateCallback),
    disagreement: Boolean(req.body.disagreement),
  };
  transactions.set(gatewayTransactionId, transaction);
  res.status(201).json({ gatewayTransactionId, state: "PENDING" });
});

app.post("/transactions/:gatewayTransactionId/state", (req, res) => {
  const transaction = transactions.get(req.params.gatewayTransactionId);
  if (!transaction) return res.status(404).json({ error: "Transaction not found" });
  const state = req.body.state as GatewayState;
  if (!["PENDING", "SUCCEEDED", "FAILED"].includes(state)) {
    return res.status(400).json({ error: "Invalid state" });
  }

  if (transaction.timeoutMs > 0) {
    setTimeout(() => {
      transaction.state = state;
    }, transaction.timeoutMs);
  } else {
    transaction.state = state;
  }
  res.json({ gatewayTransactionId: transaction.gatewayTransactionId, state });
});

app.get("/transactions/:gatewayTransactionId/status", (req, res) => {
  const transaction = transactions.get(req.params.gatewayTransactionId);
  if (!transaction) return res.status(404).json({ error: "Transaction not found" });
  res.json({
    gatewayTransactionId: transaction.gatewayTransactionId,
    state: transaction.disagreement ? "FAILED" : transaction.state,
  });
});

app.post("/transactions/:gatewayTransactionId/callback", (req, res) => {
  const transaction = transactions.get(req.params.gatewayTransactionId);
  if (!transaction) return res.status(404).json({ error: "Transaction not found" });
  const state = transaction.state;
  if (transaction.lateCallback) {
    setTimeout(() => {
      res.json({ gatewayTransactionId: transaction.gatewayTransactionId, state, duplicateCallback: transaction.duplicateCallback });
    }, transaction.timeoutMs || 25);
    return;
  }
  res.json({ gatewayTransactionId: transaction.gatewayTransactionId, state, duplicateCallback: transaction.duplicateCallback });
});
const port = Number(process.env.PORT ?? 3010);
app.listen(port, () => process.stdout.write(`payment-gateway listening on ${port}\n`));
