export function admitCardObjectKey(applicantId: string): string {
  if (!applicantId) throw new Error("applicantId is required");
  return `admit-cards/${applicantId}.pdf`;
}
