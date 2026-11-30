import type { FeeReceipt } from '@vidyalayaa/contracts';
import PDFDocument from 'pdfkit';

export interface ReceiptPdfInput {
  receipt_no: string;
  payment_date: string | null;
  amount: string;
  currency: string;
  payment_method: string;
  reference: string;
  note: string;
  kind: string;
  reversed_at: string | null;
  reversal_reason: string | null;
  gateway_provider?: string | null;
  gateway_payment_id?: string | null;
  receipt_snapshot: FeeReceipt;
}

export async function renderFeeReceiptPdf(payment: ReceiptPdfInput): Promise<Buffer> {
  const s = payment.receipt_snapshot;
  const doc = new PDFDocument({ size: 'A4', margin: 44 });
  const chunks: Buffer[] = [];

  return await new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 88;
    const left = 44;

    doc
      .rect(left, 40, pageWidth, 64)
      .fill('#0f172a');
    doc
      .fillColor('#ffffff')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text(s.school_name || 'Vidyalayaa School', left + 16, 52, { width: pageWidth - 190 });
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#cbd5e1')
      .text(
        payment.reversed_at ? 'FEE RECEIPT (VOIDED / REVERSED)' : 'OFFICIAL FEE PAYMENT RECEIPT',
        left + 16,
        76,
      );
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`Receipt #${payment.receipt_no || s.receipt_no}`, left + pageWidth - 175, 54, {
        width: 160,
        align: 'right',
      });
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#cbd5e1')
      .text(`Academic Year: ${s.academic_year}`, left + pageWidth - 175, 72, {
        width: 160,
        align: 'right',
      });

    let y = 122;
    if (payment.reversed_at) {
      doc.rect(left, y, pageWidth, 30).fill('#fef2f2');
      doc
        .fillColor('#991b1b')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(
          `REVERSED${payment.reversal_reason ? `: ${payment.reversal_reason}` : ''}`,
          left + 12,
          y + 9,
          { width: pageWidth - 24 },
        );
      y += 42;
    }

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Student Details', left, y);
    doc.text('Payment Details', left + pageWidth / 2 + 10, y);
    y += 16;

    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    const colLeft = [
      `Student Name: ${s.student_name}`,
      `Student Code: ${s.student_code}`,
      `Class / Section: ${s.class_label ?? '—'}`,
      `Roll Number: ${s.roll_number ?? '—'}`,
    ];
    const colRight = [
      `Payment Date: ${payment.payment_date ?? s.payment_date ?? 'Opening balance'}`,
      `Method: ${payment.payment_method || s.payment_method}`,
      `Transaction / Ref ID: ${payment.reference || s.reference || '—'}`,
      `Recorded By: ${s.recorded_by || 'System'}`,
    ];
    if (payment.gateway_payment_id) {
      colRight.push(
        `Gateway: ${payment.gateway_provider ?? 'ONLINE'} (${payment.gateway_payment_id})`,
      );
    }

    const rowTop = y;
    for (let i = 0; i < colLeft.length; i++) {
      doc.text(colLeft[i], left, y, { width: pageWidth / 2 - 12 });
      y += 15;
    }
    let ry = rowTop;
    for (let i = 0; i < colRight.length; i++) {
      doc.text(colRight[i], left + pageWidth / 2 + 10, ry, { width: pageWidth / 2 - 12 });
      ry += 15;
    }
    y = Math.max(y, ry) + 14;

    doc.rect(left, y, pageWidth, 24).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
    doc.text('Fee Item', left + 10, y + 7, { width: pageWidth * 0.48 });
    doc.text('Installment / Due Date', left + pageWidth * 0.5, y + 7, {
      width: pageWidth * 0.25,
    });
    doc.text('Amount', left + pageWidth * 0.76, y + 7, {
      width: pageWidth * 0.22,
      align: 'right',
    });
    y += 24;

    doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');
    const lines = s.lines ?? [];
    for (const line of lines) {
      if (y > doc.page.height - 130) {
        doc.addPage();
        y = 48;
      }
      doc
        .moveTo(left, y)
        .lineTo(left + pageWidth, y)
        .strokeColor('#e2e8f0')
        .lineWidth(0.5)
        .stroke();
      doc.text(line.label, left + 10, y + 7, { width: pageWidth * 0.48 });
      doc.text(line.installment, left + pageWidth * 0.5, y + 7, { width: pageWidth * 0.25 });
      doc.text(`${payment.currency} ${line.amount}`, left + pageWidth * 0.76, y + 7, {
        width: pageWidth * 0.22,
        align: 'right',
      });
      y += 24;
    }

    doc
      .moveTo(left, y)
      .lineTo(left + pageWidth, y)
      .strokeColor('#94a3b8')
      .lineWidth(1)
      .stroke();
    y += 12;

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a');
    doc.text('Total Amount Paid', left + 10, y);
    doc.text(`${payment.currency} ${s.amount}`, left + pageWidth * 0.65, y, {
      width: pageWidth * 0.33,
      align: 'right',
    });
    y += 18;

    doc.font('Helvetica').fontSize(10).fillColor('#334155');
    doc.text('Remaining Academic Year Balance', left + 10, y);
    doc.text(`${payment.currency} ${s.balance_after}`, left + pageWidth * 0.65, y, {
      width: pageWidth * 0.33,
      align: 'right',
    });
    y += 22;

    if (payment.note || s.note) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#475569');
      doc.text(`Note: ${payment.note || s.note}`, left + 10, y, { width: pageWidth - 20 });
      y += 18;
    }

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748b')
      .text(
        'Generated automatically by Vidyalayaa Fee Management System. Retain this receipt for school fee reconciliation.',
        left,
        doc.page.height - 56,
        { width: pageWidth, align: 'center' },
      );

    doc.end();
  });
}
