import { it, expect } from 'vitest';
import {
  feeAdjustmentSchema,
  feeCollectionSchema,
  feeGatewayConfigSchema,
  feeInstallments,
  feeMoney,
  feePaymentUpdateSchema,
  feeStudentConcessionSchema,
  feeStructureSchema,
  resolveFeeScheduleInstallments,
} from '@vidyalayaa/contracts';
it('generates monthly/quarterly/half-yearly/annual and one-time dates without month-end drift', () => {
  expect(feeInstallments('2026-01-31', '2026-04-30', 'MONTHLY')).toEqual([
    '2026-01-31',
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
  ]);
  expect(feeInstallments('2026-01-31', '2026-12-31', 'QUARTERLY')).toHaveLength(4);
  expect(feeInstallments('2026-01-01', '2026-12-31', 'HALF_YEARLY')).toHaveLength(2);
  expect(feeInstallments('2026-01-01', '2026-12-31', 'ANNUAL')).toHaveLength(1);
  expect(feeInstallments('2026-01-01', '2027-12-31', 'ONE_TIME')).toEqual(['2026-01-01']);
  expect(() => feeInstallments('2026-01-01', '2050-12-31', 'MONTHLY')).toThrow('120 installments');
});
it('rejects unsafe monetary precision and invalid dates', () => {
  for (const v of [0, -1, Infinity, 0.001, NaN]) expect(feeMoney.safeParse(v).success).toBe(false);
  expect(feeMoney.safeParse(0.29).success).toBe(true);
  expect(
    feeCollectionSchema.safeParse({
      student_id: crypto.randomUUID(),
      academic_session_id: crypto.randomUUID(),
      payment_date: '2026-02-30',
      payment_method: 'CASH',
      allocations: [{ fee_id: crypto.randomUUID(), amount: 1 }],
    }).success,
  ).toBe(false);
});
it('validates custom schedules, concessions, adjustments, payment updates and gateway configs', () => {
  const customDates = resolveFeeScheduleInstallments(
    '2026-01-01',
    '2026-12-31',
    'CUSTOM',
    100,
    [
      { due_on: '2026-06-15', amount: 1200, label: 'Term 2' },
      { due_on: '2026-02-10', amount: 800, label: 'Term 1' },
    ],
  );
  expect(customDates.map((d) => [d.due_on, d.amount, d.installment_label])).toEqual([
    ['2026-02-10', 800, 'Term 1'],
    ['2026-06-15', 1200, 'Term 2'],
  ]);
  expect(
    feeStructureSchema.safeParse({
      academic_session_id: crypto.randomUUID(),
      grade: '8',
      mode: 'SAME',
      expected_version: 0,
      auto_generate: true,
      items: [
        {
          class_id: null,
          category: 'TUITION',
          label: 'Custom Tuition',
          amount: 1000,
          frequency: 'CUSTOM',
          first_due_on: '2026-02-01',
          custom_schedule: [{ due_on: '2026-02-01', amount: 500 }],
        },
      ],
    }).success,
  ).toBe(true);
  expect(
    feeStudentConcessionSchema.safeParse({
      student_id: crypto.randomUUID(),
      academic_session_id: crypto.randomUUID(),
      kind: 'SCHOLARSHIP',
      mode: 'PERCENTAGE',
      value: 105,
      title: 'Over 100',
      reason: 'Invalid percentage rate',
    }).success,
  ).toBe(false);
  expect(
    feeAdjustmentSchema.safeParse({
      fee_id: crypto.randomUUID(),
      kind: 'DISCOUNT',
      mode: 'FIXED',
      value: 250,
      title: 'Early Bird',
      reason: 'Paid before due date',
    }).success,
  ).toBe(true);
  expect(
    feePaymentUpdateSchema.safeParse({
      payment_date: '2026-02-01',
      payment_method: 'UPI',
      reference: '',
      status: 'PAID',
      reason: 'Missing UTR ref',
      idempotency_key: 'upd-key-1234',
    }).success,
  ).toBe(false);
  expect(
    feeGatewayConfigSchema.safeParse({
      provider: 'SIGNED_CHECKOUT',
      enabled: true,
      mode: 'TEST',
      secret: 'super_secret_signing_key',
      auto_reminders: true,
      auto_late_fee: { enabled: true, mode: 'FIXED', value: 100, grace_days: 5 },
    }).success,
  ).toBe(true);
});
