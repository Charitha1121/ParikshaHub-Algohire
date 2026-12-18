export type PaymentState = "PENDING" | "SUCCEEDED" | "FAILED";

export interface GatewayObservation {
  source: "CALLBACK" | "STATUS";
  state: PaymentState;
  observedAt: string;
}

export function reconcilePayment(
  existing: PaymentState | undefined,
  observation: GatewayObservation,
  history: readonly GatewayObservation[] = [],
): PaymentState {
  if (existing === "SUCCEEDED") {
    return "SUCCEEDED";
  }

  if (observation.state === "SUCCEEDED") {
    return "SUCCEEDED";
  }

  if (existing === "FAILED") {
    return "FAILED";
  }

  if (observation.state === "FAILED") {
    const statusOrCallbackSucceeded = history.some((item) => item.state === "SUCCEEDED");
    return statusOrCallbackSucceeded ? "SUCCEEDED" : "FAILED";
  }

  return "PENDING";
}
