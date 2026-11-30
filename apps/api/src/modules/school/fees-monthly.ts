import type { FeeAssessment, FeeMonthlyStatus } from '@vidyalayaa/contracts';

export function computeDisplayStatus(
  status: string,
  dueOn: string,
  today: string,
  voidedAt: string | null,
): string {
  if (voidedAt) return 'VOIDED';
  if (status === 'WAIVED') return 'WAIVED';
  if (status === 'PAID') return 'PAID';
  if (dueOn < today) return 'OVERDUE';
  if (status === 'PARTIAL') return 'PARTIAL';
  return 'PENDING';
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function groupFeesByMonth(
  assessments: FeeAssessment[],
  today: string,
): FeeMonthlyStatus[] {
  const buckets = new Map<string, FeeAssessment[]>();
  for (const row of assessments) {
    if (row.voided_at || row.status === 'WAIVED') continue;
    const month = row.due_on.slice(0, 7);
    const list = buckets.get(month) ?? [];
    list.push({
      ...row,
      display_status: computeDisplayStatus(row.status, row.due_on, today, row.voided_at),
    });
    buckets.set(month, list);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, fees]) => {
      let totalDueCents = 0;
      let paidCents = 0;
      let discountCents = 0;
      let lateFeeCents = 0;
      let hasOverdue = false;
      let nextDue: string | null = null;

      for (const f of fees) {
        const due = Math.round(Number(f.amount_due || 0) * 100);
        const paid = Math.round(Number(f.amount_paid || 0) * 100);
        const disc = Math.round(Number(f.discount_amount || 0) * 100);
        const late = Math.round(Number(f.late_fee_amount || 0) * 100);
        totalDueCents += due;
        paidCents += paid;
        discountCents += disc;
        lateFeeCents += late;
        if (due > paid) {
          if (f.due_on < today) hasOverdue = true;
          if (!nextDue || f.due_on < nextDue) nextDue = f.due_on;
        }
      }

      const balanceCents = Math.max(totalDueCents - paidCents, 0);
      let status: FeeMonthlyStatus['status'] = 'PENDING';
      if (balanceCents === 0) status = 'PAID';
      else if (hasOverdue) status = 'OVERDUE';
      else if (paidCents > 0) status = 'PARTIAL';

      return {
        month,
        label: formatMonthLabel(month),
        due_on: nextDue ?? fees[0].due_on,
        currency: fees[0].currency,
        total_due: (totalDueCents / 100).toFixed(2),
        amount_paid: (paidCents / 100).toFixed(2),
        balance: (balanceCents / 100).toFixed(2),
        discount_amount: (discountCents / 100).toFixed(2),
        late_fee_amount: (lateFeeCents / 100).toFixed(2),
        status,
        fee_ids: fees.map((f) => f.id),
        fees,
      };
    });
}

export const enrichedSummaryColumns = (alias = 'f') =>
  `coalesce(sum(coalesce(${alias}.base_amount,${alias}.amount_due)) FILTER(WHERE ${alias}.status<>'WAIVED' AND ${alias}.voided_at IS NULL),0)::text AS base_expected,
  coalesce(sum(${alias}.discount_amount) FILTER(WHERE ${alias}.status<>'WAIVED' AND ${alias}.voided_at IS NULL),0)::text AS discount_total,
  coalesce(sum(${alias}.late_fee_amount) FILTER(WHERE ${alias}.status<>'WAIVED' AND ${alias}.voided_at IS NULL),0)::text AS late_fee_total,
  min(${alias}.due_on) FILTER(WHERE ${alias}.status IN ('UNPAID','PARTIAL') AND ${alias}.voided_at IS NULL AND ${alias}.amount_due>${alias}.amount_paid)::text AS next_due_on`;
