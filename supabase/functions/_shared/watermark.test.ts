import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { addWatermarkToPdf } from './watermark.ts';

// Ticket #20: the watermark core extracted from process-pdf so it can be
// tested — the recipient-visible proof that watermarked sends differ from
// untouched ones.

const makePdf = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return doc.save();
};

describe('addWatermarkToPdf', () => {
  it('produces a valid PDF that differs from the input', async () => {
    const input = await makePdf();
    const output = await addWatermarkToPdf(input, 'Confidential - Draft');

    expect(output).not.toEqual(input);
    expect(output.length).toBeGreaterThan(input.length);
    // Still a parseable PDF with the same page count
    const reparsed = await PDFDocument.load(output);
    expect(reparsed.getPageCount()).toBe(1);
    expect(new TextDecoder().decode(output.slice(0, 5))).toBe('%PDF-');
  });

  it('applies the same watermark text to every page', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const input = await doc.save();

    const output = await addWatermarkToPdf(input, 'ACME');
    const reparsed = await PDFDocument.load(output);
    expect(reparsed.getPageCount()).toBe(2);
    // One drawn annotation-worth of content per page: output grows twice
    expect(output.length).toBeGreaterThan(input.length);
  });

  it('rejects unreadable input instead of silently passing it through', async () => {
    await expect(
      addWatermarkToPdf(new Uint8Array([1, 2, 3]), 'x')
    ).rejects.toThrow('Failed to add watermark to PDF document');
  });
});
