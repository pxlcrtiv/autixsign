// Text watermark applied to every page of a PDF (ticket #20).
// Extracted from process-pdf so the recipient-visible behaviour is testable
// outside the Deno function entrypoint.

import { PDFDocument, rgb, degrees } from 'npm:pdf-lib@1.17.1';

export async function addWatermarkToPdf(
  pdfBytes: Uint8Array,
  watermarkText: string
): Promise<Uint8Array> {
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const pages = pdfDoc.getPages();
    const font = await pdfDoc.embedFont('Helvetica-Bold');
    const fontSize = 72;

    for (const page of pages) {
      const { width, height } = page.getSize();
      const textWidth = font.widthOfTextAtSize(watermarkText, fontSize);
      const textHeight = font.heightAtSize(fontSize);

      page.drawText(watermarkText, {
        x: width / 2 - textWidth / 2,
        y: height / 2 - textHeight / 2,
        font,
        size: fontSize,
        color: rgb(0.75, 0.75, 0.75),
        opacity: 0.3,
        rotate: degrees(-45),
      });
    }

    return await pdfDoc.save();
  } catch (error) {
    console.error('Error adding watermark to PDF:', error);
    throw new Error('Failed to add watermark to PDF document');
  }
}
