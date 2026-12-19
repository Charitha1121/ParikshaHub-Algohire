import { randomUUID } from "node:crypto";

const registrationUrl = process.env.REGISTRATION_URL ?? "http://localhost:3001";
const gatewayUrl = process.env.PAYMENT_GATEWAY_URL ?? "http://localhost:3010";
const runId = randomUUID().slice(0, 8);

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${url}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}

async function initiate(applicantId) {
  return request(`${registrationUrl}/payments/initiate`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "p1-run" },
    body: JSON.stringify({ applicantId, amountMinor: 50000 }),
  });
}

async function setGatewayState(gatewayTransactionId, state) {
  return request(`${gatewayUrl}/transactions/${gatewayTransactionId}/state`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ state }),
  });
}

async function callback(gatewayTransactionId, state) {
  return request(`${registrationUrl}/payments/${gatewayTransactionId}/callback`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "p1-run" },
    body: JSON.stringify({ state }),
  });
}

const successPayment = await initiate(`P1-success-${runId}`);
await setGatewayState(successPayment.gatewayTransactionId, "SUCCEEDED");
await callback(successPayment.gatewayTransactionId, "SUCCEEDED");
await callback(successPayment.gatewayTransactionId, "SUCCEEDED");
const reconciled = await request(`${registrationUrl}/payments/${successPayment.gatewayTransactionId}/reconcile`, {
  method: "POST",
  headers: { "x-trace-id": "p1-run" },
});
if (reconciled.state !== "SUCCEEDED") throw new Error("Duplicate callback scenario did not converge to SUCCEEDED");

const disagreement = await initiate(`P1-disagreement-${runId}`);
await setGatewayState(disagreement.gatewayTransactionId, "FAILED");
const failed = await request(`${registrationUrl}/payments/${disagreement.gatewayTransactionId}/reconcile`, {
  method: "POST",
  headers: { "x-trace-id": "p1-run" },
});
if (failed.state !== "FAILED") throw new Error("Gateway status disagreement scenario did not reconcile to FAILED");

await setGatewayState(disagreement.gatewayTransactionId, "SUCCEEDED");
await callback(disagreement.gatewayTransactionId, "SUCCEEDED");
const lateSuccess = await request(`${registrationUrl}/payments/${disagreement.gatewayTransactionId}/reconcile`, {
  method: "POST",
  headers: { "x-trace-id": "p1-run" },
});
if (lateSuccess.state !== "SUCCEEDED") throw new Error("Late success callback did not win reconciliation");

console.log(JSON.stringify({
  scenario: "P1",
  passed: true,
  duplicateCallback: "converged",
  callbackStatusDisagreement: "converged",
  lateCallback: "converged",
}, null, 2));
