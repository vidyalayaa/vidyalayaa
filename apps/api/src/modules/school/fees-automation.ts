import type {
  FeeAdjustmentInput,
  FeeAssessmentInput,
  FeeCollectionInput,
  FeePaymentUpdateInput,
  FeeReceipt,
  FeeStudentConcessionInput,
  FeeStudentStructureInput,
} from '@vidyalayaa/contracts';
import {
  feeInstallments,
  resolveFeeScheduleInstallments,
} from '@vidyalayaa/contracts';
import type { z } from 'zod';
import { audit, type Tx } from '../../lib/db.js';
import { hash } from '../../lib/crypto.js';
import { ApiError, notFound } from '../../lib/errors.js';
import type { Actor } from '../../middleware/auth.js';

type CollectFn = (
  tx: Tx,
  a: Actor,
  b: FeeCollectionInput,
  key: string,
) => Promise<{ id: string; receipt: FeeReceipt }>;

const iso = (v: string | Date) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);

function safeInstallmentDates(...args: Parameters<typeof feeInstallments>) {
  try {
    return feeInstallments(...args);
  } catch (e) {
    if (e instanceof RangeError) {
      throw new ApiError(422, 'FEE_SCHEDULE_TOO_LONG', e.message);
    }
    throw e;
  }
}

function safeResolveSchedule(...args: Parameters<typeof resolveFeeScheduleInstallments>) {
  try {
    return resolveFeeScheduleInstallments(...args);
  } catch (e) {
    if (e instanceof RangeError) {
      throw new ApiError(422, 'FEE_SCHEDULE_TOO_LONG', e.message);
    }
    throw e;
  }
}

export async function applyConcessionsToFees(
  tx: Tx,
  sid: string,
  studentId: string,
  sessionId: string,
  onlyFeeIds?: string[],
) {
  const concessions = (
    await tx.query<{
      id: string;
      kind: 'DISCOUNT' | 'SCHOLARSHIP' | 'CONCESSION';
      mode: 'FIXED' | 'PERCENTAGE';
      value: string;
      category: string | null;
      title: string;
      reason: string;
    }>(
      `SELECT id,kind,mode,value,category,title,reason
       FROM fee_student_concessions
       WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3 AND active=true
       ORDER BY created_at,id`,
      [sid, studentId, sessionId],
    )
  ).rows;
  if (!concessions.length) return 0;

  const fees = (
    await tx.query<{
      id: string;
      category: string;
      base_amount: string;
      discount_amount: string;
      late_fee_amount: string;
      amount_paid: string;
    }>(
      `SELECT id,category,coalesce(base_amount,amount_due) AS base_amount,discount_amount,late_fee_amount,amount_paid
       FROM fee_records
       WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3
         AND voided_at IS NULL AND status IN ('UNPAID','PARTIAL')
         ${onlyFeeIds?.length ? 'AND id=ANY($4::uuid[])' : ''}
       ORDER BY due_on,id FOR UPDATE`,
      onlyFeeIds?.length ? [sid, studentId, sessionId, onlyFeeIds] : [sid, studentId, sessionId],
    )
  ).rows;

  let applied = 0;
  for (const fee of fees) {
    const baseCents = Math.round(Number(fee.base_amount) * 100);
    let currentDiscCents = Math.round(Number(fee.discount_amount) * 100);
    const lateCents = Math.round(Number(fee.late_fee_amount) * 100);
    const paidCents = Math.round(Number(fee.amount_paid) * 100);

    for (const c of concessions) {
      if (c.category && c.category !== fee.category) continue;
      const roomCents = Math.max(baseCents + lateCents - paidCents - currentDiscCents, 0);
      if (roomCents <= 0) continue;

      const rawCents =
        c.mode === 'PERCENTAGE'
          ? Math.round((baseCents * Number(c.value)) / 100)
          : Math.round(Number(c.value) * 100);
      const applyCents = Math.min(rawCents, roomCents);
      if (applyCents <= 0) continue;

      const dedupeKey = `CONCESSION:${c.id}:${fee.id}`;
      const inserted = await tx.query(
        `INSERT INTO fee_adjustments(school_id,fee_id,student_id,academic_session_id,kind,mode,rate,amount,title,reason,dedupe_key)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT(school_id,dedupe_key) WHERE dedupe_key IS NOT NULL AND reversed_at IS NULL DO NOTHING
         RETURNING id`,
        [
          sid,
          fee.id,
          studentId,
          sessionId,
          c.kind,
          c.mode,
          c.mode === 'PERCENTAGE' ? Number(c.value).toFixed(2) : null,
          (applyCents / 100).toFixed(2),
          c.title,
          c.reason,
          dedupeKey,
        ],
      );
      if (inserted.rowCount) {
        currentDiscCents += applyCents;
        applied += 1;
      }
    }
  }
  return applied;
}

export async function assessClassFees(
  tx: Tx,
  a: Actor,
  b: FeeAssessmentInput,
  preview: boolean,
  roster?: { student_id: string; starts_on: string; ends_on: string | null }[],
  studentIds?: string[],
) {
  const sid = a.context.schoolId;
  const st = (
    await tx.query(
      'SELECT st.*,ac.ends_on::text AS ends_on FROM fee_structures st JOIN academic_sessions ac ON ac.school_id=st.school_id AND ac.id=st.academic_session_id JOIN fee_structure_sections sec ON sec.school_id=st.school_id AND sec.structure_id=st.id AND sec.class_id=$3 WHERE st.school_id=$1 AND st.id=$2',
      [sid, b.structure_id, b.class_id],
    )
  ).rows[0];
  if (!st) throw notFound();

  const items = (
    await tx.query<{
      id: string;
      label: string;
      amount: string;
      category: string;
      frequency: 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'ONE_TIME' | 'CUSTOM';
      first_due_on: string;
      custom_schedule: { due_on: string; amount: number; label?: string }[] | null;
    }>(
      'SELECT *,first_due_on::text AS first_due_on FROM fee_structure_items WHERE school_id=$1 AND structure_id=$2 AND (class_id IS NULL OR class_id=$3)',
      [sid, b.structure_id, b.class_id],
    )
  ).rows;

  const dates = items.flatMap((i) => {
    if (i.frequency === 'CUSTOM') {
      return safeResolveSchedule(
        iso(i.first_due_on),
        iso(st.ends_on),
        'CUSTOM',
        Number(i.amount),
        i.custom_schedule,
      ).map((entry, index) => ({
        item_id: i.id,
        fee_type: i.label,
        amount: entry.amount.toFixed(2),
        category: i.category,
        due_on: entry.due_on,
        installment_label: `${i.label} · ${index + 1} · ${entry.installment_label}`,
        key: hash(
          JSON.stringify([
            st.academic_session_id,
            i.category,
            i.label.toLowerCase(),
            entry.assessment_suffix,
          ]),
        ),
      }));
    }
    return safeInstallmentDates(iso(i.first_due_on), iso(st.ends_on), i.frequency).map(
      (due, index) => ({
        item_id: i.id,
        fee_type: i.label,
        amount: i.amount,
        category: i.category,
        due_on: due,
        installment_label: `${i.label} · ${index + 1} · ${due}`,
        key: hash(JSON.stringify([st.academic_session_id, i.category, i.label.toLowerCase(), due])),
      }),
    );
  });

  const base = `SELECT DISTINCT $1::uuid AS school_id,e.student_id,$3::uuid AS academic_session_id,$2::uuid AS class_id,x.item_id,x.fee_type,x.amount,x.category,x.due_on,x.installment_label,'ACADEMIC:'||e.student_id||':'||x.key AS assessment_key FROM ${roster ? 'jsonb_to_recordset($6::jsonb) AS e(student_id uuid,starts_on date,ends_on date)' : 'enrollments e'} CROSS JOIN jsonb_to_recordset($4::jsonb) AS x(item_id uuid,fee_type text,amount numeric,category text,due_on date,installment_label text,key text) WHERE ${roster ? '$1::uuid IS NOT NULL AND $2::uuid IS NOT NULL AND $3::uuid IS NOT NULL' : "e.school_id=$1 AND e.class_id=$2 AND e.academic_session_id=$3 AND e.status='ACTIVE'"} AND ($5::uuid IS NULL OR e.student_id=$5) AND x.due_on>=e.starts_on AND (e.ends_on IS NULL OR x.due_on<=e.ends_on)`;
  const scopedBase = studentIds ? `${base} AND e.student_id=ANY($${roster ? 7 : 6}::uuid[])` : base;
  const v = [
    sid,
    b.class_id,
    st.academic_session_id,
    JSON.stringify(dates),
    b.student_id || null,
    ...(roster ? [JSON.stringify(roster)] : []),
    ...(studentIds ? [studentIds] : []),
  ];

  if (preview) {
    return (
      await tx.query(
        `WITH desired AS(${scopedBase}) SELECT count(*)::int AS installments,coalesce(sum(amount),0)::text AS amount FROM desired d WHERE NOT EXISTS(SELECT FROM fee_records f WHERE f.school_id=d.school_id AND f.assessment_key=d.assessment_key AND f.voided_at IS NULL)`,
        v,
      )
    ).rows[0];
  }

  const result = await tx.query<{ id: string; student_id: string }>(
    `WITH desired AS(${scopedBase}) INSERT INTO fee_records(school_id,student_id,academic_session_id,class_id,structure_item_id,fee_type,amount_due,category,due_on,installment_label,assessment_key,status) SELECT school_id,student_id,academic_session_id,class_id,item_id,fee_type,amount,category,due_on,installment_label,assessment_key,'UNPAID' FROM desired ORDER BY student_id,due_on,item_id ON CONFLICT(school_id,assessment_key) WHERE voided_at IS NULL DO NOTHING RETURNING id,student_id`,
    v,
  );

  if (result.rows.length) {
    const byStudent = new Map<string, string[]>();
    for (const r of result.rows) {
      const list = byStudent.get(r.student_id) ?? [];
      list.push(r.id);
      byStudent.set(r.student_id, list);
    }
    for (const [studentId, feeIds] of byStudent) {
      await applyConcessionsToFees(tx, sid, studentId, st.academic_session_id, feeIds);
    }
  }

  return { created: result.rowCount ?? 0 };
}

export async function assessStudentStructure(tx: Tx, sid: string, structureId: string) {
  const st = (
    await tx.query<{
      id: string;
      student_id: string;
      academic_session_id: string;
      starts_on: string;
      ends_on: string;
    }>(
      `SELECT st.id,st.student_id,st.academic_session_id,ac.starts_on::text AS starts_on,ac.ends_on::text AS ends_on
       FROM fee_student_structures st
       JOIN academic_sessions ac ON ac.school_id=st.school_id AND ac.id=st.academic_session_id
       WHERE st.school_id=$1 AND st.id=$2`,
      [sid, structureId],
    )
  ).rows[0];
  if (!st) throw new ApiError(404, 'NOT_FOUND', 'Student fee structure not found.');

  const enrollment = (
    await tx.query<{ class_id: string; starts_on: string; ends_on: string | null }>(
      `SELECT class_id,starts_on::text AS starts_on,ends_on::text AS ends_on
       FROM enrollments
       WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3 AND status='ACTIVE'
       ORDER BY starts_on DESC LIMIT 1`,
      [sid, st.student_id, st.academic_session_id],
    )
  ).rows[0];

  const items = (
    await tx.query<{
      id: string;
      category: string;
      label: string;
      amount: string;
      frequency: 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'ONE_TIME' | 'CUSTOM';
      first_due_on: string;
      custom_schedule: { due_on: string; amount: number; label?: string }[] | null;
    }>(
      'SELECT *,first_due_on::text AS first_due_on FROM fee_student_structure_items WHERE school_id=$1 AND structure_id=$2',
      [sid, structureId],
    )
  ).rows;

  const createdIds: string[] = [];
  for (const item of items) {
    const entries = safeResolveSchedule(
      iso(item.first_due_on),
      iso(st.ends_on),
      item.frequency,
      Number(item.amount),
      item.custom_schedule,
    );
    for (const [idx, entry] of entries.entries()) {
      if (entry.due_on < iso(st.starts_on) || entry.due_on > iso(st.ends_on)) continue;
      const assessmentKey = `STUDENT_STRUCT:${st.student_id}:${hash(
        JSON.stringify([
          st.academic_session_id,
          item.category,
          item.label.toLowerCase(),
          entry.assessment_suffix,
        ]),
      )}`;
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO fee_records(school_id,student_id,academic_session_id,class_id,student_structure_item_id,fee_type,amount_due,category,due_on,installment_label,assessment_key,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'UNPAID')
         ON CONFLICT(school_id,assessment_key) WHERE voided_at IS NULL DO NOTHING
         RETURNING id`,
        [
          sid,
          st.student_id,
          st.academic_session_id,
          enrollment?.class_id ?? null,
          item.id,
          item.label,
          entry.amount.toFixed(2),
          item.category,
          entry.due_on,
          `${item.label} · ${idx + 1} · ${entry.installment_label}`,
          assessmentKey,
        ],
      );
      if (ins.rows[0]) createdIds.push(ins.rows[0].id);
    }
  }

  let concessionsApplied = 0;
  if (createdIds.length) {
    concessionsApplied = await applyConcessionsToFees(
      tx,
      sid,
      st.student_id,
      st.academic_session_id,
      createdIds,
    );
  }
  return { created: createdIds.length, concessions_applied: concessionsApplied };
}

export async function autoGenerateDues(
  tx: Tx,
  a: Actor,
  options: { academic_session_id: string; class_id?: string; student_id?: string },
) {
  const sid = a.context.schoolId;
  let createdClassFees = 0;
  let createdStudentFees = 0;

  const classPairs = (
    await tx.query<{ structure_id: string; class_id: string }>(
      `WITH latest_structures AS (
         SELECT DISTINCT ON (grade, mode) id, academic_session_id, grade, mode, auto_generate
         FROM fee_structures
         WHERE school_id=$1 AND academic_session_id=$2
         ORDER BY grade, mode, version DESC
       )
       SELECT ls.id AS structure_id, sec.class_id
       FROM latest_structures ls
       JOIN fee_structure_sections sec ON sec.school_id=$1 AND sec.structure_id=ls.id
       WHERE ls.auto_generate=true
         AND ($3::uuid IS NULL OR sec.class_id=$3)
         AND ($4::uuid IS NULL OR EXISTS(
           SELECT FROM enrollments e
           WHERE e.school_id=$1 AND e.student_id=$4 AND e.class_id=sec.class_id
             AND e.academic_session_id=$2 AND e.status='ACTIVE'
         ))`,
      [sid, options.academic_session_id, options.class_id ?? null, options.student_id ?? null],
    )
  ).rows;

  for (const pair of classPairs) {
    const res = (await assessClassFees(
      tx,
      a,
      {
        structure_id: pair.structure_id,
        class_id: pair.class_id,
        ...(options.student_id ? { student_id: options.student_id } : {}),
      },
      false,
    )) as { created: number };
    createdClassFees += res.created;
  }

  const studentStructures = (
    await tx.query<{ id: string }>(
      `SELECT DISTINCT ON (student_id, academic_session_id) id, auto_generate
       FROM fee_student_structures
       WHERE school_id=$1 AND academic_session_id=$2
         AND ($3::uuid IS NULL OR student_id=$3)
         AND ($4::uuid IS NULL OR EXISTS(
           SELECT FROM enrollments e
           WHERE e.school_id=$1 AND e.student_id=fee_student_structures.student_id
             AND e.class_id=$4 AND e.academic_session_id=$2 AND e.status='ACTIVE'
         ))
       ORDER BY student_id, academic_session_id, version DESC`,
      [sid, options.academic_session_id, options.student_id ?? null, options.class_id ?? null],
    )
  ).rows;

  for (const ss of studentStructures) {
    const autoRow = (
      await tx.query<{ auto_generate: boolean }>(
        'SELECT auto_generate FROM fee_student_structures WHERE school_id=$1 AND id=$2',
        [sid, ss.id],
      )
    ).rows[0];
    if (!autoRow?.auto_generate) continue;
    const res = await assessStudentStructure(tx, sid, ss.id);
    createdStudentFees += res.created;
  }

  return {
    created_class_fees: createdClassFees,
    created_student_fees: createdStudentFees,
    total_created: createdClassFees + createdStudentFees,
  };
}

export async function autoAssessForStudent(
  tx: Tx,
  a: Actor,
  studentId: string,
  academicSessionId: string,
  classId?: string,
) {
  if (!['school_admin', 'finance_staff'].includes(a.active?.role ?? '')) {
    return { created_class_fees: 0, created_student_fees: 0, total_created: 0 };
  }
  return autoGenerateDues(tx, a, {
    academic_session_id: academicSessionId,
    student_id: studentId,
    class_id: classId,
  });
}

export async function createStudentStructure(
  tx: Tx,
  a: Actor,
  b: FeeStudentStructureInput,
) {
  const sid = a.context.schoolId;
  const student = (
    await tx.query('SELECT id FROM students WHERE school_id=$1 AND id=$2', [sid, b.student_id])
  ).rows[0];
  if (!student) throw new ApiError(404, 'STUDENT_NOT_FOUND', 'Student not found.');
  const session = (
    await tx.query(
      'SELECT starts_on::text AS starts_on,ends_on::text AS ends_on FROM academic_sessions WHERE school_id=$1 AND id=$2',
      [sid, b.academic_session_id],
    )
  ).rows[0];
  if (!session) throw new ApiError(400, 'BAD_REQUEST', 'Academic year not found.');

  for (const item of b.items) {
    if (
      item.first_due_on < iso(session.starts_on) ||
      item.first_due_on > iso(session.ends_on)
    ) {
      throw new ApiError(
        400,
        'FEE_STRUCTURE_INVALID',
        'Due date must fall within the selected academic year.',
      );
    }
  }

  const latest =
    (
      await tx.query<{ version: number }>(
        'SELECT coalesce(max(version),0) AS version FROM fee_student_structures WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3',
        [sid, b.student_id, b.academic_session_id],
      )
    ).rows[0]?.version ?? 0;

  if (latest !== b.expected_version) {
    throw new ApiError(
      409,
      'VERSION_CONFLICT',
      'Student fee structure was updated concurrently. Refresh and save again.',
    );
  }

  const st = (
    await tx.query<{ id: string; version: number }>(
      `INSERT INTO fee_student_structures(school_id,student_id,academic_session_id,name,version,auto_generate,note,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        sid,
        b.student_id,
        b.academic_session_id,
        b.name,
        latest + 1,
        b.auto_generate,
        b.note || '',
        a.id,
      ],
    )
  ).rows[0];

  for (const item of b.items) {
    await tx.query(
      `INSERT INTO fee_student_structure_items(school_id,structure_id,category,label,amount,frequency,first_due_on,custom_schedule)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [
        sid,
        st.id,
        item.category,
        item.label,
        item.amount.toFixed(2),
        item.frequency,
        item.first_due_on,
        item.frequency === 'CUSTOM' && item.custom_schedule
          ? JSON.stringify(item.custom_schedule)
          : null,
      ],
    );
  }

  let assessed = { created: 0, concessions_applied: 0 };
  if (b.auto_generate) {
    assessed = await assessStudentStructure(tx, sid, st.id);
  }
  await audit(tx, sid, a.id, 'fee.student_structure_created', 'fee_student_structures', st.id);
  return { ...st, ...assessed };
}

export async function createStudentConcession(
  tx: Tx,
  a: Actor,
  b: FeeStudentConcessionInput,
) {
  const sid = a.context.schoolId;
  const student = (
    await tx.query('SELECT id FROM students WHERE school_id=$1 AND id=$2', [sid, b.student_id])
  ).rows[0];
  if (!student) throw new ApiError(404, 'STUDENT_NOT_FOUND', 'Student not found.');

  const created = (
    await tx.query<{ id: string }>(
      `INSERT INTO fee_student_concessions(school_id,student_id,academic_session_id,kind,mode,value,category,title,reason,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        sid,
        b.student_id,
        b.academic_session_id,
        b.kind,
        b.mode,
        b.value.toFixed(2),
        b.category ?? null,
        b.title,
        b.reason,
        a.id,
      ],
    )
  ).rows[0];

  const applied = await applyConcessionsToFees(tx, sid, b.student_id, b.academic_session_id);
  await audit(tx, sid, a.id, 'fee.concession_created', 'fee_student_concessions', created.id);
  return { ...created, applied_count: applied };
}

export async function applyFeeAdjustment(tx: Tx, a: Actor, b: FeeAdjustmentInput) {
  const sid = a.context.schoolId;
  const fee = (
    await tx.query<{
      id: string;
      student_id: string;
      academic_session_id: string;
      base_amount: string;
      discount_amount: string;
      late_fee_amount: string;
      amount_paid: string;
      status: string;
      voided_at: string | null;
    }>(
      `SELECT id,student_id,academic_session_id,coalesce(base_amount,amount_due) AS base_amount,discount_amount,late_fee_amount,amount_paid,status,voided_at
       FROM fee_records WHERE school_id=$1 AND id=$2 FOR UPDATE`,
      [sid, b.fee_id],
    )
  ).rows[0];
  if (!fee) throw new ApiError(404, 'FEE_NOT_FOUND', 'Fee assessment not found.');
  if (fee.voided_at || fee.status === 'WAIVED') {
    throw new ApiError(
      409,
      'FEE_ADJUSTMENT_INVALID',
      'Cannot adjust a waived or voided fee record.',
    );
  }

  const baseCents = Math.round(Number(fee.base_amount) * 100);
  const discCents = Math.round(Number(fee.discount_amount) * 100);
  const lateCents = Math.round(Number(fee.late_fee_amount) * 100);
  const paidCents = Math.round(Number(fee.amount_paid) * 100);

  const rawCents =
    b.mode === 'PERCENTAGE'
      ? Math.round((baseCents * b.value) / 100)
      : Math.round(b.value * 100);
  if (rawCents <= 0) {
    throw new ApiError(400, 'FEE_ADJUSTMENT_INVALID', 'Calculated adjustment must exceed zero.');
  }

  if (b.kind !== 'LATE_FEE') {
    const maxDiscountCents = Math.max(baseCents + lateCents - paidCents - discCents, 0);
    if (rawCents > maxDiscountCents) {
      throw new ApiError(
        409,
        'FEE_ADJUSTMENT_INVALID',
        `Discount cannot exceed the remaining unpaid balance (${(maxDiscountCents / 100).toFixed(2)}).`,
      );
    }
  }

  const inserted = (
    await tx.query(
      `INSERT INTO fee_adjustments(school_id,fee_id,student_id,academic_session_id,kind,mode,rate,amount,title,reason,applied_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        sid,
        fee.id,
        fee.student_id,
        fee.academic_session_id,
        b.kind,
        b.mode,
        b.mode === 'PERCENTAGE' ? b.value.toFixed(2) : null,
        (rawCents / 100).toFixed(2),
        b.title,
        b.reason,
        a.id,
      ],
    )
  ).rows[0];

  await audit(tx, sid, a.id, 'fee.adjustment_applied', 'fee_adjustments', inserted.id);
  const updatedFee = (
    await tx.query('SELECT * FROM fee_records WHERE school_id=$1 AND id=$2', [sid, fee.id])
  ).rows[0];
  return { adjustment: inserted, fee: updatedFee };
}

export async function reverseFeeAdjustment(
  tx: Tx,
  a: Actor,
  adjustmentId: string,
  reason: string,
) {
  const sid = a.context.schoolId;
  const row = (
    await tx.query(
      `UPDATE fee_adjustments
       SET reversed_at=now(),reversed_by=$3,reversal_reason=$4
       WHERE school_id=$1 AND id=$2 AND reversed_at IS NULL
       RETURNING *`,
      [sid, adjustmentId, a.id, reason],
    )
  ).rows[0];
  if (!row) {
    throw new ApiError(409, 'FEE_ADJUSTMENT_INVALID', 'Fee adjustment was not found or already reversed.');
  }
  await audit(tx, sid, a.id, 'fee.adjustment_reversed', 'fee_adjustments', row.id);
  return row;
}

export async function updateFeePayment(
  tx: Tx,
  a: Actor,
  paymentId: string,
  b: FeePaymentUpdateInput,
  collectFn: CollectFn,
) {
  const sid = a.context.schoolId;
  if (!['school_admin', 'finance_staff'].includes(a.active?.role ?? '')) {
    throw new ApiError(403, 'FORBIDDEN', 'Only authorized finance staff can update payments.');
  }

  const payment = (
    await tx.query<{
      id: string;
      student_id: string;
      academic_session_id: string;
      receipt_no: string;
      kind: string;
      amount: string;
    }>(
      'SELECT id,student_id,academic_session_id,receipt_no,kind,amount FROM fee_payments WHERE school_id=$1 AND id=$2',
      [sid, paymentId],
    )
  ).rows[0];
  if (!payment) throw new ApiError(404, 'PAYMENT_NOT_FOUND', 'Fee payment not found.');
  if (payment.kind !== 'PAYMENT') {
    throw new ApiError(
      400,
      'FEE_PAYMENT_INVALID',
      'Historical opening balances cannot be edited directly.',
    );
  }

  await tx.query('SELECT app.lock_fee_account($1,$2,$3)', [
    sid,
    payment.student_id,
    payment.academic_session_id,
  ]);
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    sid + ':fee-ledger:' + paymentId,
  ]);

  const prevCorrection = (
    await tx.query<{
      original_payment_id: string;
      replacement_payment_id: string | null;
      new_status: string;
    }>(
      'SELECT original_payment_id,replacement_payment_id,new_status FROM fee_payment_corrections WHERE school_id=$1 AND original_payment_id=$2',
      [sid, paymentId],
    )
  ).rows[0];

  const alreadyReversed = (
    await tx.query('SELECT id FROM fee_payment_reversals WHERE school_id=$1 AND payment_id=$2', [
      sid,
      paymentId,
    ])
  ).rows.length;
  if (alreadyReversed) {
    if (prevCorrection?.replacement_payment_id) {
      const rep = (
        await tx.query<{ receipt_snapshot: FeeReceipt }>(
          'SELECT receipt_snapshot FROM fee_payments WHERE school_id=$1 AND id=$2',
          [sid, prevCorrection.replacement_payment_id],
        )
      ).rows[0];
      return {
        original_payment_id: paymentId,
        status: prevCorrection.new_status,
        replacement_payment_id: prevCorrection.replacement_payment_id,
        receipt: rep?.receipt_snapshot ?? null,
      };
    }
    throw new ApiError(409, 'FEE_PAYMENT_REVERSED', 'This payment was already reversed or superseded.');
  }
  const allocations = (
    await tx.query<{ fee_id: string; amount: string }>(
      'SELECT fee_id,amount FROM fee_payment_allocations WHERE school_id=$1 AND payment_id=$2 ORDER BY fee_id',
      [sid, paymentId],
    )
  ).rows.map((r) => ({ fee_id: r.fee_id, amount: Number(r.amount) }));

  await tx.query(
    'INSERT INTO fee_payment_reversals(school_id,payment_id,reason,recorded_by) VALUES($1,$2,$3,$4)',
    [sid, paymentId, `Corrected (${b.status}): ${b.reason}`, a.id],
  );

  if (b.status === 'REVERSED') {
    await tx.query(
      `INSERT INTO fee_payment_corrections(school_id,original_payment_id,replacement_payment_id,action,previous_status,new_status,reason,corrected_by)
       VALUES($1,$2,NULL,'STATUS_UPDATED','POSTED','REVERSED',$3,$4)`,
      [sid, paymentId, b.reason, a.id],
    );
    await audit(tx, sid, a.id, 'fee.payment_status_updated', 'fee_payments', paymentId);
    return {
      original_payment_id: paymentId,
      status: 'REVERSED',
      replacement_payment_id: null,
      receipt: null,
    };
  }

  const nextReceiptNo =
    b.receipt_no && b.receipt_no.toLowerCase() !== payment.receipt_no.toLowerCase()
      ? b.receipt_no
      : undefined;
  const rep = await collectFn(
    tx,
    a,
    {
      student_id: payment.student_id,
      academic_session_id: payment.academic_session_id,
      payment_date: b.payment_date,
      payment_method: b.payment_method,
      ...(nextReceiptNo ? { receipt_no: nextReceiptNo } : {}),
      reference: b.reference,
      note: b.note || `Updated from ${payment.receipt_no}: ${b.reason}`,
      allocations,
    },
    b.idempotency_key,
  );

  await tx.query(
    `INSERT INTO fee_payment_corrections(school_id,original_payment_id,replacement_payment_id,action,previous_status,new_status,reason,corrected_by)
     VALUES($1,$2,$3,'METADATA_UPDATED','POSTED','PAID',$4,$5)`,
    [sid, paymentId, rep.id, b.reason, a.id],
  );
  await audit(tx, sid, a.id, 'fee.payment_updated', 'fee_payments', rep.id);
  return {
    original_payment_id: paymentId,
    status: 'PAID',
    replacement_payment_id: rep.id,
    receipt: rep.receipt,
  };
}

export async function getFeeAnalyticsReports(
  tx: Tx,
  sid: string,
  today: string,
  filters: {
    academic_session_id?: string | null;
    class_id?: string | null;
    from?: string | null;
    to?: string | null;
  },
) {
  const sessionId = filters.academic_session_id ?? null;
  const classId = filters.class_id ?? null;
  const from = filters.from ?? null;
  const to = filters.to ?? null;

  const defaulters = (
    await tx.query(
      `SELECT f.student_id,
              concat_ws(' ',s.first_name,s.last_name) AS student_name,
              s.student_code,
              c.grade||' - '||c.section AS class_label,
              f.currency,
              coalesce(sum(f.amount_due-f.amount_paid) FILTER(WHERE f.due_on<$4::date),0)::text AS overdue_amount,
              coalesce(sum(f.amount_due-f.amount_paid) FILTER(WHERE f.due_on>=$4::date),0)::text AS pending_amount,
              coalesce(sum(f.amount_due-f.amount_paid),0)::text AS total_outstanding,
              count(*) FILTER(WHERE f.due_on<$4::date)::int AS overdue_count,
              min(f.due_on)::text AS oldest_due_on,
              (SELECT max(p.payment_date)::text FROM fee_payments p WHERE p.school_id=$1 AND p.student_id=f.student_id AND ($2::uuid IS NULL OR p.academic_session_id=$2) AND NOT EXISTS(SELECT FROM fee_payment_reversals r WHERE r.school_id=p.school_id AND r.payment_id=p.id)) AS last_payment_date
       FROM fee_records f
       JOIN students s ON s.school_id=f.school_id AND s.id=f.student_id
       LEFT JOIN classes c ON c.school_id=f.school_id AND c.id=f.class_id
       WHERE f.school_id=$1
         AND f.voided_at IS NULL
         AND f.status IN ('UNPAID','PARTIAL')
         AND f.amount_due>f.amount_paid
         AND ($2::uuid IS NULL OR f.academic_session_id=$2)
         AND ($3::uuid IS NULL OR f.class_id=$3)
       GROUP BY f.student_id,s.first_name,s.last_name,s.student_code,c.grade,c.section,f.currency
       ORDER BY sum(f.amount_due-f.amount_paid) FILTER(WHERE f.due_on<$4::date) DESC,sum(f.amount_due-f.amount_paid) DESC
       LIMIT 100`,
      [sid, sessionId, classId, today],
    )
  ).rows;

  const monthlyAnalytics = (
    await tx.query(
      `SELECT to_char(f.due_on,'YYYY-MM') AS month,
              f.currency,
              coalesce(sum(f.amount_due),0)::text AS expected,
              coalesce(sum(f.amount_paid),0)::text AS collected,
              coalesce(sum(f.amount_due-f.amount_paid) FILTER(WHERE f.status<>'WAIVED'),0)::text AS outstanding,
              coalesce(sum(f.amount_due-f.amount_paid) FILTER(WHERE f.status IN ('UNPAID','PARTIAL') AND f.due_on<$4::date),0)::text AS overdue,
              coalesce(sum(f.discount_amount),0)::text AS discounts,
              coalesce(sum(f.late_fee_amount),0)::text AS late_fees
       FROM fee_records f
       WHERE f.school_id=$1
         AND f.voided_at IS NULL
         AND f.status<>'WAIVED'
         AND ($2::uuid IS NULL OR f.academic_session_id=$2)
         AND ($3::uuid IS NULL OR f.class_id=$3)
       GROUP BY to_char(f.due_on,'YYYY-MM'),f.currency
       ORDER BY month`,
      [sid, sessionId, classId, today],
    )
  ).rows;

  const classBreakdown = (
    await tx.query(
      `SELECT f.class_id,
              coalesce(c.grade||' - '||c.section,'Unassigned / Student-specific') AS class_label,
              f.currency,
              count(DISTINCT f.student_id)::int AS students_count,
              coalesce(sum(f.amount_due),0)::text AS expected,
              coalesce(sum(f.amount_paid),0)::text AS collected,
              coalesce(sum(f.amount_due-f.amount_paid),0)::text AS outstanding,
              coalesce(sum(f.amount_due-f.amount_paid) FILTER(WHERE f.status IN ('UNPAID','PARTIAL') AND f.due_on<$4::date),0)::text AS overdue
       FROM fee_records f
       LEFT JOIN classes c ON c.school_id=f.school_id AND c.id=f.class_id
       WHERE f.school_id=$1
         AND f.voided_at IS NULL
         AND f.status<>'WAIVED'
         AND ($2::uuid IS NULL OR f.academic_session_id=$2)
         AND ($3::uuid IS NULL OR f.class_id=$3)
       GROUP BY f.class_id,c.grade,c.section,f.currency
       ORDER BY class_label`,
      [sid, sessionId, classId, today],
    )
  ).rows;

  const methodBreakdown = (
    await tx.query(
      `SELECT p.payment_method,
              p.currency,
              count(*)::int AS payments_count,
              coalesce(sum(p.amount),0)::text AS total_amount
       FROM fee_payments p
       WHERE p.school_id=$1
         AND NOT EXISTS(SELECT FROM fee_payment_reversals r WHERE r.school_id=p.school_id AND r.payment_id=p.id)
         AND ($2::uuid IS NULL OR p.academic_session_id=$2)
         AND ($3::date IS NULL OR p.payment_date>=$3)
         AND ($4::date IS NULL OR p.payment_date<=$4)
       GROUP BY p.payment_method,p.currency
       ORDER BY sum(p.amount) DESC`,
      [sid, sessionId, from, to],
    )
  ).rows;

  const adjustmentsSummary = (
    await tx.query(
      `SELECT adj.kind,
              count(*)::int AS count,
              coalesce(sum(adj.amount),0)::text AS total_amount
       FROM fee_adjustments adj
       WHERE adj.school_id=$1
         AND adj.reversed_at IS NULL
         AND ($2::uuid IS NULL OR adj.academic_session_id=$2)
       GROUP BY adj.kind
       ORDER BY adj.kind`,
      [sid, sessionId],
    )
  ).rows;

  return {
    defaulters,
    monthly_analytics: monthlyAnalytics,
    class_breakdown: classBreakdown,
    method_breakdown: methodBreakdown,
    adjustments_summary: adjustmentsSummary,
  };
}
