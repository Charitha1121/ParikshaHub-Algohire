import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { createHash, randomUUID } from "node:crypto";

export function admitCardObjectKey(applicantId: string): string {
  if (!applicantId) throw new Error("applicantId is required");
  return `admit-cards/${applicantId}.pdf`;
}

export async function generateAdmitCardPdf(applicantId: string, centreId = "TBD", shift = "TBD"): Promise<Buffer> {
  const verificationId = createHash("sha256").update(`${applicantId}:${randomUUID()}`).digest("hex");
  const qr = await QRCode.toBuffer(`PARIKSHAHUB:${applicantId}:${verificationId}`);
  return await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.fontSize(20).text("ParikshaHub Admit Card", { align: "center" });
    doc.moveDown();
    doc.fontSize(12).text(`Applicant ID: ${applicantId}`);
    doc.text(`Centre: ${centreId}`);
    doc.text(`Shift: ${shift}`);
    doc.moveDown();
    doc.image(qr, { width: 120, height: 120 });
    doc.moveDown();
    doc.fontSize(9).text(`Verification ID: ${verificationId}`);
    doc.end();
  });
}
