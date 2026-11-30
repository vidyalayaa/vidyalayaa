import { z } from 'zod';

const id = z.guid();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Enter a valid date.',
  );
export const feeMoney = z
  .number()
  .finite()
  .min(0.01)
  .max(999999999)
  .refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001,
    'Use at most two decimal places.',
  );
export const feeFrequencies = [
  'MONTHLY',
  'QUARTERLY',
  'HALF_YEARLY',
  'ANNUAL',
  'ONE_TIME',
  'CUSTOM',
] as const;
export const feeCategories = ['TUITION', 'ADMISSION', 'EXAMINATION', 'ANNUAL', 'OTHER'] as const;
export const feeAllCategories = [...feeCategories, 'TRANSPORT'] as const;
export const feeMethods = ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'ONLINE', 'OTHER'] as const;
export const feeAdjustmentKinds = ['DISCOUNT', 'SCHOLARSHIP', 'CONCESSION', 'LATE_FEE'] as const;
export const feeConcessionKinds = ['DISCOUNT', 'SCHOLARSHIP', 'CONCESSION'] as const;
export const feeGatewayProviders = ['RAZORPAY', 'STRIPE', 'SIGNED_CHECKOUT'] as const;
export const feeCustomScheduleItemSchema = z
  .object({
    due_on: day,
    amount: feeMoney,
    label: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export const feeStructureSchema = z
  .object({
    academic_session_id: id,
    grade: z.string().trim().min(1).max(80),
    mode: z.enum(['SAME', 'SECTION']),
    expected_version: z.number().int().min(0),
    auto_generate: z.boolean().optional().default(false),
    description: z.string().trim().max(500).optional().default(''),
    items: z
      .array(
        z
          .object({
            class_id: id.nullable(),
            category: z.enum(feeCategories),
            label: z.string().trim().min(1).max(100),
            amount: feeMoney,
            frequency: z.enum(feeFrequencies),
            first_due_on: day,
            custom_schedule: z.array(feeCustomScheduleItemSchema).min(1).max(120).nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .superRefine((v, c) => {
    const keys = new Set<string>();
    for (const [i, r] of v.items.entries()) {
      if ((v.mode === 'SAME') !== (r.class_id === null))
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'class_id'],
          message: 'Choose a section only for section-specific fees.',
        });
      if (r.frequency === 'CUSTOM' && (!r.custom_schedule || r.custom_schedule.length === 0)) {
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'custom_schedule'],
          message: 'Add at least one custom due date and amount.',
        });
      }
      if (r.frequency !== 'CUSTOM' && r.custom_schedule && r.custom_schedule.length > 0) {
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'custom_schedule'],
          message: 'Custom schedule entries are only allowed for CUSTOM frequency.',
        });
      }
      const key = [r.class_id, r.category, r.label.toLowerCase()].join(':');
      if (keys.has(key))
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'label'],
          message: 'Include each category and label once per section.',
        });
      keys.add(key);
    }
  });
export const feeAssessmentSchema = z
  .object({ structure_id: id, class_id: id, student_id: id.optional() })
  .strict();
export const feeCollectionSchema = z
  .object({
    student_id: id,
    academic_session_id: id,
    payment_date: day,
    payment_method: z.enum(feeMethods),
    receipt_no: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
      .optional(),
    reference: z.string().trim().max(200).default(''),
    note: z.string().trim().max(1000).default(''),
    allocations: z
      .array(z.object({ fee_id: id, amount: feeMoney }).strict())
      .min(1)
      .max(200),
  })
  .strict()
  .superRefine((v, c) => {
    if (new Set(v.allocations.map((a) => a.fee_id)).size !== v.allocations.length)
      c.addIssue({
        code: 'custom',
        path: ['allocations'],
        message: 'Include each installment once.',
      });
    if (['UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'].includes(v.payment_method) && !v.reference)
      c.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Enter the transaction or cheque reference.',
      });
    if (v.allocations.reduce((s, a) => s + Math.round(a.amount * 100), 0) > 99999999900)
      c.addIssue({ code: 'custom', path: ['allocations'], message: 'Payment total is too large.' });
  });
export const feeReasonSchema = z.object({ reason: z.string().trim().min(5).max(1000) }).strict();
export const transportRouteSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    description: z.string().trim().max(500).default(''),
    active: z.boolean().default(true),
  })
  .strict();
export const transportAssignmentSchema = z
  .object({
    student_id: id,
    academic_session_id: id,
    route_id: id,
    amount: feeMoney,
    frequency: z.enum(feeFrequencies),
    starts_on: day,
    ends_on: day,
    first_due_on: day,
  })
  .strict()
  .refine(
    (v) => v.ends_on >= v.starts_on && v.first_due_on >= v.starts_on && v.first_due_on <= v.ends_on,
    'Billing dates must be inside the transport assignment.',
  );
export function feeInstallments(
  first: string,
  last: string,
  frequency: (typeof feeFrequencies)[number],
  customSchedule?: { due_on: string }[] | null,
) {
  if (frequency === 'CUSTOM') {
    const entries = (customSchedule ?? []).map((e) => e.due_on).filter((d) => d >= first && d <= last);
    entries.sort();
    return [...new Set(entries)];
  }
  const months = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, ANNUAL: 12, ONE_TIME: 0 }[frequency],
    start = new Date(first + 'T00:00:00Z'),
    result: string[] = [];
  for (let n = 0; n <= 120; n++) {
    const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n * months, 1));
    const end = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(Math.min(start.getUTCDate(), end));
    const value = target.toISOString().slice(0, 10);
    if (value > last) break;
    if (n === 120)
      throw new RangeError(
        'A fee schedule cannot exceed 120 installments. Shorten the academic year or service dates.',
      );
    result.push(value);
    if (!months) break;
  }
  return result;
}

export function resolveFeeScheduleInstallments(
  first: string,
  last: string,
  frequency: (typeof feeFrequencies)[number],
  defaultAmount: number,
  customSchedule?: { due_on: string; amount: number; label?: string }[] | null,
) {
  if (frequency === 'CUSTOM') {
    return [...(customSchedule ?? [])]
      .filter((e) => e.due_on <= last)
      .sort((a, b) => a.due_on.localeCompare(b.due_on))
      .map((e, idx) => ({
        due_on: e.due_on,
        amount: e.amount,
        installment_label: e.label?.trim() || `${e.due_on.slice(0, 7)} (#${idx + 1})`,
        assessment_suffix: `${e.due_on}:${idx}`,
      }));
  }
  return feeInstallments(first, last, frequency).map((d) => ({
    due_on: d,
    amount: defaultAmount,
    installment_label: d.slice(0, 7),
    assessment_suffix: d,
  }));
}

export const feeStudentStructureSchema = z
  .object({
    student_id: id,
    academic_session_id: id,
    name: z.string().trim().min(1).max(120),
    expected_version: z.number().int().min(0),
    auto_generate: z.boolean().optional().default(true),
    note: z.string().trim().max(500).optional().default(''),
    items: z
      .array(
        z
          .object({
            category: z.enum(feeAllCategories),
            label: z.string().trim().min(1).max(100),
            amount: feeMoney,
            frequency: z.enum(feeFrequencies),
            first_due_on: day,
            custom_schedule: z.array(feeCustomScheduleItemSchema).min(1).max(120).nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .superRefine((v, c) => {
    const keys = new Set<string>();
    for (const [i, r] of v.items.entries()) {
      if (r.frequency === 'CUSTOM' && (!r.custom_schedule || r.custom_schedule.length === 0)) {
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'custom_schedule'],
          message: 'Add at least one custom due date and amount.',
        });
      }
      if (r.frequency !== 'CUSTOM' && r.custom_schedule && r.custom_schedule.length > 0) {
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'custom_schedule'],
          message: 'Custom schedule entries are only allowed for CUSTOM frequency.',
        });
      }
      const key = [r.category, r.label.toLowerCase()].join(':');
      if (keys.has(key)) {
        c.addIssue({
          code: 'custom',
          path: ['items', i, 'label'],
          message: 'Include each category and label once.',
        });
      }
      keys.add(key);
    }
  });

export const feeStudentConcessionSchema = z
  .object({
    student_id: id,
    academic_session_id: id,
    kind: z.enum(feeConcessionKinds),
    mode: z.enum(['FIXED', 'PERCENTAGE']),
    value: feeMoney,
    category: z.enum(feeAllCategories).nullable().optional().default(null),
    title: z.string().trim().min(1).max(120),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict()
  .superRefine((v, c) => {
    if (v.mode === 'PERCENTAGE' && v.value > 100) {
      c.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Percentage value cannot exceed 100.',
      });
    }
  });

export const feeAdjustmentSchema = z
  .object({
    fee_id: id,
    kind: z.enum(feeAdjustmentKinds),
    mode: z.enum(['FIXED', 'PERCENTAGE']).optional().default('FIXED'),
    value: feeMoney,
    title: z.string().trim().min(1).max(120),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict()
  .superRefine((v, c) => {
    if (v.mode === 'PERCENTAGE' && v.value > 100) {
      c.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Percentage rate cannot exceed 100.',
      });
    }
  });

export const feeAdjustmentReversalSchema = z
  .object({
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();

export const feePaymentUpdateSchema = z
  .object({
    payment_date: day,
    payment_method: z.enum(feeMethods),
    reference: z.string().trim().max(120).optional().default(''),
    note: z.string().trim().max(500).optional().default(''),
    receipt_no: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
      .optional(),
    status: z.enum(['PAID', 'REVERSED']).optional().default('PAID'),
    reason: z.string().trim().min(5).max(1000),
    idempotency_key: z.string().trim().min(8).max(120),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      v.status === 'PAID' &&
      ['UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'ONLINE'].includes(v.payment_method) &&
      !v.reference.trim()
    ) {
      c.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Enter a transaction ID or reference number for this payment method.',
      });
    }
  });

export const feeGatewayConfigSchema = z
  .object({
    provider: z.enum(feeGatewayProviders),
    enabled: z.boolean(),
    mode: z.enum(['TEST', 'LIVE']).default('TEST'),
    public_key: z.string().trim().max(240).optional().default(''),
    secret: z.string().trim().max(500).optional(),
    webhook_secret: z.string().trim().max(500).optional(),
    checkout_url: z.string().trim().max(500).optional().default(''),
    auto_reminders: z.boolean().optional().default(true),
    auto_late_fee: z
      .object({
        enabled: z.boolean(),
        mode: z.enum(['FIXED', 'PERCENTAGE']),
        value: feeMoney,
        grace_days: z.number().int().min(0).max(90),
      })
      .strict()
      .superRefine((v, c) => {
        if (v.mode === 'PERCENTAGE' && v.value > 100) {
          c.addIssue({
            code: 'custom',
            path: ['value'],
            message: 'Percentage late fee cannot exceed 100.',
          });
        }
      })
      .nullable()
      .optional()
      .default(null),
  })
  .strict();

export const feeOnlineOrderSchema = z
  .object({
    student_id: id,
    academic_session_id: id,
    payment_method: z.enum(['ONLINE', 'UPI', 'CARD', 'BANK_TRANSFER']).optional().default('ONLINE'),
    allocations: z
      .array(z.object({ fee_id: id, amount: feeMoney }).strict())
      .min(1)
      .max(200),
    note: z.string().trim().max(500).optional().default(''),
    idempotency_key: z.string().trim().min(8).max(120),
  })
  .strict();

export const feeOnlineVerifySchema = z
  .object({
    intent_id: id,
    gateway_order_id: z.string().trim().min(1).max(200),
    gateway_payment_id: z.string().trim().min(1).max(200),
    gateway_signature: z.string().trim().min(1).max(500),
    payment_method: z.enum(['ONLINE', 'UPI', 'CARD', 'BANK_TRANSFER']).optional().default('ONLINE'),
  })
  .strict();
export type FeeStructureInput = z.infer<typeof feeStructureSchema>;
export type FeeAssessmentInput = z.infer<typeof feeAssessmentSchema>;
export type FeeStudentStructureInput = z.infer<typeof feeStudentStructureSchema>;
export type FeeStudentConcessionInput = z.infer<typeof feeStudentConcessionSchema>;
export type FeeAdjustmentInput = z.infer<typeof feeAdjustmentSchema>;
export type FeePaymentUpdateInput = z.infer<typeof feePaymentUpdateSchema>;
export type FeeGatewayConfigInput = z.infer<typeof feeGatewayConfigSchema>;
export type FeeOnlineOrderInput = z.infer<typeof feeOnlineOrderSchema>;
export type FeeOnlineVerifyInput = z.infer<typeof feeOnlineVerifySchema>;
export { day as feeDate };
export type FeeCollectionInput = z.infer<typeof feeCollectionSchema>;
export interface FeeAssessment {
  id: string;
  student_id: string;
  student_label: string;
  academic_session_id: string;
  class_id: string | null;
  class_label: string | null;
  fee_type: string;
  category: string;
  installment_label: string | null;
  base_amount?: string;
  discount_amount?: string;
  late_fee_amount?: string;
  amount_due: string;
  amount_paid: string;
  currency: string;
  due_on: string;
  status: string;
  display_status?: string;
  voided_at: string | null;
}
export interface FeePayment {
  id: string;
  receipt_no: string;
  payment_date: string;
  amount: string;
  currency: string;
  payment_method: string;
  reference: string;
  note: string;
  recorded_by: string | null;
  recorded_by_label: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  kind: 'PAYMENT' | 'OPENING';
  gateway_provider?: string | null;
  gateway_payment_id?: string | null;
  correction?: {
    action: string;
    previous_status: string;
    new_status: string;
    reason: string;
    replacement_payment_id: string | null;
    created_at: string;
  } | null;
  receipt_snapshot: FeeReceipt;
}
export interface FeeReceipt {
  school_name: string;
  student_name: string;
  student_code: string;
  roll_number: string | null;
  class_label: string | null;
  academic_year: string;
  receipt_no: string;
  payment_date: string | null;
  payment_method: string;
  reference: string;
  note: string;
  recorded_by: string;
  currency: string;
  amount: string;
  balance_after: string;
  lines: { label: string; installment: string; amount: string }[];
  legacy?: boolean;
}
export interface FeeSummary {
  currency: string;
  base_expected?: string;
  discount_total?: string;
  late_fee_total?: string;
  expected: string;
  collected: string;
  outstanding: string;
  overdue: string;
  next_due_on?: string | null;
  transport_expected: string;
  transport_paid: string;
  transport_outstanding: string;
}
export interface FeeMonthlyStatus {
  month: string;
  label: string;
  due_on: string;
  currency: string;
  total_due: string;
  amount_paid: string;
  balance: string;
  discount_amount: string;
  late_fee_amount: string;
  status: 'PAID' | 'PENDING' | 'OVERDUE' | 'PARTIAL';
  fee_ids: string[];
  fees: FeeAssessment[];
}
export interface FeeAdjustment {
  id: string;
  fee_id: string;
  fee_type: string;
  installment_label: string | null;
  kind: (typeof feeAdjustmentKinds)[number];
  mode: 'FIXED' | 'PERCENTAGE';
  rate: string | null;
  amount: string;
  title: string;
  reason: string;
  applied_by_label: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  created_at: string;
}
export interface FeeStudentConcession {
  id: string;
  student_id: string;
  academic_session_id: string;
  kind: (typeof feeConcessionKinds)[number];
  mode: 'FIXED' | 'PERCENTAGE';
  value: string;
  category: string | null;
  title: string;
  reason: string;
  active: boolean;
  created_at: string;
}
export interface FeeGatewayStatus {
  enabled: boolean;
  provider: (typeof feeGatewayProviders)[number] | null;
  mode: 'TEST' | 'LIVE' | null;
  public_key: string;
  checkout_url: string;
  auto_reminders: boolean;
  auto_late_fee: {
    enabled: boolean;
    mode: 'FIXED' | 'PERCENTAGE';
    value: number;
    grace_days: number;
  } | null;
}
export interface FeePaymentIntentSummary {
  id: string;
  provider: string;
  gateway_order_id: string;
  gateway_payment_id: string | null;
  amount: string;
  currency: string;
  status: string;
  payment_id: string | null;
  reference: string;
  created_at: string;
  verified_at: string | null;
}
export interface FeeStatement {
  student: { id: string; name: string; student_code: string };
  assessments: FeeAssessment[];
  monthly?: FeeMonthlyStatus[];
  payments: FeePayment[];
  adjustments?: FeeAdjustment[];
  concessions?: FeeStudentConcession[];
  student_structures?: Record<string, unknown>[];
  pending_intents?: FeePaymentIntentSummary[];
  gateway?: FeeGatewayStatus;
  summary: FeeSummary[];
  transport: Record<string, unknown>[];
}
