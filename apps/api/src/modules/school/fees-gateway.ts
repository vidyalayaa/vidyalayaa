import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, raw } from 'express';
import type pg from 'pg';
import type {
  FeeGatewayConfigInput,
  FeeGatewayStatus,
  FeeOnlineOrderInput,
  FeeOnlineVerifyInput,
  FeeReceipt,
} from '@vidyalayaa/contracts';
import { transaction, type Tx } from '../../lib/db.js';
import { decrypt, encrypt, hash } from '../../lib/crypto.js';
import { ApiError, asyncRoute } from '../../lib/errors.js';
import type { Actor } from '../../middleware/auth.js';

interface GatewayCreds {
  enabled: boolean;
  provider: 'RAZORPAY' | 'STRIPE' | 'SIGNED_CHECKOUT';
  mode: 'TEST' | 'LIVE';
  public_key: string;
  secret_encrypted: string;
  webhook_secret_encrypted: string;
  checkout_url: string;
}

interface IntentRow {
  id: string;
  school_id: string;
  student_id: string;
  academic_session_id: string;
  initiated_by: string;
  actor_role: string;
  provider: string;
  gateway_order_id: string;
  gateway_payment_id: string | null;
  amount: string;
  currency: string;
  allocations: { fee_id: string; amount: number }[];
  status: string;
  payment_id: string | null;
  note: string;
  request_hash: string;
}

const DEFAULT_GATEWAY_STATUS: FeeGatewayStatus = {
  enabled: false,
  provider: null,
  mode: null,
  public_key: '',
  checkout_url: '',
  auto_reminders: true,
  auto_late_fee: null,
};

function money(v: unknown) {
  return Number(v || 0).toFixed(2);
}

function timingSafeHexEqual(expectedHex: string, providedHex: string) {
  const normalized = providedHex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(normalized) || normalized.length !== expectedHex.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(normalized, 'hex'));
}

export function signCheckoutConfirmation(
  secret: string,
  orderId: string,
  paymentId: string,
  amount: string | number,
  currency: string,
) {
  return createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}|${Number(amount).toFixed(2)}|${currency}`)
    .digest('hex');
}

export function signRazorpayOrderPayment(secret: string, orderId: string, paymentId: string) {
  return createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function verifyWebhookHmac(
  provider: string,
  secret: string,
  rawBody: Buffer,
  headers: Record<string, string | undefined>,
) {
  if (provider === 'RAZORPAY') {
    const sig = headers['x-razorpay-signature'] || '';
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    return timingSafeHexEqual(expected, sig);
  }
  if (provider === 'STRIPE') {
    const sigHeader = headers['stripe-signature'] || '';
    const parts = Object.fromEntries(
      sigHeader.split(',').map((p) => {
        const idx = p.indexOf('=');
        return idx === -1 ? ['', ''] : [p.slice(0, idx).trim(), p.slice(idx + 1).trim()];
      }),
    );
    const ts = parts.t || '';
    const v1 = parts.v1 || '';
    if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
    const expected = createHmac('sha256', secret)
      .update(`${ts}.${rawBody.toString('utf8')}`)
      .digest('hex');
    return timingSafeHexEqual(expected, v1);
  }
  const sig = headers['x-fee-signature'] || headers['x-webhook-signature'] || '';
  const ts = headers['x-fee-timestamp'] || headers['x-webhook-timestamp'] || '';
  const payload = ts ? `${ts}.${rawBody.toString('utf8')}` : rawBody;
  if (ts && (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300)) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  return timingSafeHexEqual(expected, sig);
}

function decryptSecret(encrypted: string, key: string) {
  if (!encrypted) return '';
  return decrypt(encrypted, key);
}

export async function getGatewayPublicStatus(tx: Tx, schoolId: string): Promise<FeeGatewayStatus> {
  const row = (
    await tx.query<FeeGatewayStatus>(
      'SELECT enabled,provider,mode,public_key,checkout_url,auto_reminders,auto_late_fee FROM app.fee_gateway_public_status($1)',
      [schoolId],
    )
  ).rows[0];
  return row ?? DEFAULT_GATEWAY_STATUS;
}

export async function saveGatewayConfig(
  tx: Tx,
  a: Actor,
  body: FeeGatewayConfigInput,
  encryptionKey: string,
) {
  const sid = a.context.schoolId;
  await tx.query("SELECT set_config('app.fee_gateway_lookup','true',true)");
  const existing = (
    await tx.query<GatewayCreds>(
      'SELECT enabled,provider,mode,public_key,secret_encrypted,webhook_secret_encrypted,checkout_url FROM app.fee_gateway_credentials($1)',
      [sid],
    )
  ).rows[0];

  const secretEncrypted = body.secret?.trim()
    ? encrypt(body.secret.trim(), encryptionKey)
    : existing?.secret_encrypted || '';
  const webhookEncrypted = body.webhook_secret?.trim()
    ? encrypt(body.webhook_secret.trim(), encryptionKey)
    : existing?.webhook_secret_encrypted || '';

  if (body.enabled) {
    if (!secretEncrypted) {
      throw new ApiError(
        400,
        'GATEWAY_SECRET_REQUIRED',
        'Provide a gateway secret key before enabling online payments.',
      );
    }
    if (body.provider !== 'SIGNED_CHECKOUT' && !body.public_key.trim()) {
      throw new ApiError(
        400,
        'GATEWAY_KEY_REQUIRED',
        'Provide the publishable / API key ID before enabling this payment gateway.',
      );
    }
  }

  const saved = (
    await tx.query<{ id: string }>(
      `INSERT INTO fee_gateway_configs(school_id,provider,enabled,mode,public_key,secret_encrypted,webhook_secret_encrypted,checkout_url,auto_reminders,auto_late_fee,updated_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
       ON CONFLICT(school_id) DO UPDATE SET
         provider=EXCLUDED.provider,
         enabled=EXCLUDED.enabled,
         mode=EXCLUDED.mode,
         public_key=EXCLUDED.public_key,
         secret_encrypted=EXCLUDED.secret_encrypted,
         webhook_secret_encrypted=EXCLUDED.webhook_secret_encrypted,
         checkout_url=EXCLUDED.checkout_url,
         auto_reminders=EXCLUDED.auto_reminders,
         auto_late_fee=EXCLUDED.auto_late_fee,
         updated_by=EXCLUDED.updated_by,
         updated_at=now()
       RETURNING id`,
      [
        sid,
        body.provider,
        body.enabled,
        body.mode,
        body.public_key ?? '',
        secretEncrypted,
        webhookEncrypted,
        body.checkout_url ?? '',
        body.auto_reminders ?? true,
        body.auto_late_fee ? JSON.stringify(body.auto_late_fee) : null,
        a.id,
      ],
    )
  ).rows[0];

  await tx.query(
    "INSERT INTO audit_logs(school_id,actor_type,actor_id,action,entity_type,entity_id,after) VALUES($1,'USER',$2,'fee.gateway_configured','fee_gateway_configs',$3,$4::jsonb)",
    [
      sid,
      a.id,
      saved.id,
      JSON.stringify({
        provider: body.provider,
        enabled: body.enabled,
        mode: body.mode,
        auto_reminders: body.auto_reminders,
        auto_late_fee: body.auto_late_fee,
      }),
    ],
  );

  return getGatewayPublicStatus(tx, sid);
}

async function createProviderOrder(
  creds: GatewayCreds,
  secret: string,
  amount: number,
  currency: string,
  idempotencyKey: string,
) {
  if (creds.provider === 'SIGNED_CHECKOUT') {
    return `ord_${randomUUID().replace(/-/g, '')}`;
  }
  const baseUrl = creds.checkout_url.trim().replace(/\/$/, '');
  if (creds.provider === 'RAZORPAY') {
    const endpoint = baseUrl ? `${baseUrl}/orders` : 'https://api.razorpay.com/v1/orders';
    const auth = Buffer.from(`${creds.public_key}:${secret}`).toString('base64');
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100),
        currency,
        receipt: idempotencyKey.slice(0, 40),
      }),
    });
    if (!r.ok) {
      throw new ApiError(502, 'GATEWAY_ERROR', 'Unable to initialize online payment order with Razorpay.');
    }
    const data = (await r.json()) as { id?: string };
    if (!data.id) {
      throw new ApiError(502, 'GATEWAY_ERROR', 'Payment gateway did not return a valid order ID.');
    }
    return data.id;
  }

  const endpoint = baseUrl
    ? `${baseUrl}/payment_intents`
    : 'https://api.stripe.com/v1/payment_intents';
  const form = new URLSearchParams({
    amount: String(Math.round(amount * 100)),
    currency: currency.toLowerCase(),
  });
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Bearer ${secret}`,
      'Idempotency-Key': idempotencyKey,
    },
    body: form.toString(),
  });
  if (!r.ok) {
    throw new ApiError(502, 'GATEWAY_ERROR', 'Unable to initialize online payment intent with Stripe.');
  }
  const data = (await r.json()) as { id?: string };
  if (!data.id) {
    throw new ApiError(502, 'GATEWAY_ERROR', 'Payment gateway did not return a valid payment intent ID.');
  }
  return data.id;
}

export async function createOnlinePaymentOrder(
  tx: Tx,
  a: Actor,
  body: FeeOnlineOrderInput,
  encryptionKey: string,
) {
  const sid = a.context.schoolId;
  const visible = (
    await tx.query<{ ok: boolean }>('SELECT app.fee_student_visible($1,$2) AS ok', [
      sid,
      body.student_id,
    ])
  ).rows[0]?.ok;
  if (!visible) {
    throw new ApiError(403, 'FORBIDDEN', 'You cannot initiate payments for this student.');
  }

  const reqHash = hash(JSON.stringify(body));
  const previous = (
    await tx.query<IntentRow>(
      'SELECT * FROM fee_payment_intents WHERE school_id=$1 AND initiated_by=$2 AND idempotency_key=$3',
      [sid, a.id, body.idempotency_key],
    )
  ).rows[0];
  await tx.query("SELECT set_config('app.fee_gateway_lookup','true',true)");
  const creds = (
    await tx.query<GatewayCreds>(
      'SELECT enabled,provider,mode,public_key,secret_encrypted,webhook_secret_encrypted,checkout_url FROM app.fee_gateway_credentials($1)',
      [sid],
    )
  ).rows[0];

  if (previous) {
    if (previous.request_hash !== reqHash) {
      throw new ApiError(
        409,
        'IDEMPOTENCY_CONFLICT',
        'That idempotency key was already used for another online payment order.',
      );
    }
    return {
      intent_id: previous.id,
      gateway_order_id: previous.gateway_order_id,
      provider: previous.provider,
      mode: creds?.mode ?? 'TEST',
      public_key: creds?.public_key ?? '',
      checkout_url: creds?.checkout_url ?? '',
      amount: previous.amount,
      currency: previous.currency,
      status: previous.status,
    };
  }

  if (!creds?.enabled || !creds.secret_encrypted) {
    throw new ApiError(
      409,
      'PAYMENT_GATEWAY_DISABLED',
      'Online fee payments are not enabled for this school.',
    );
  }

  const feeIds = [...new Set(body.allocations.map((line: { fee_id: string }) => line.fee_id))];
  const fees = (
    await tx.query<{
      id: string;
      student_id: string;
      academic_session_id: string;
      amount_due: string;
      amount_paid: string;
      currency: string;
      status: string;
      voided_at: string | null;
    }>(
      'SELECT id,student_id,academic_session_id,amount_due,amount_paid,currency,status,voided_at FROM fee_records WHERE school_id=$1 AND id=ANY($2::uuid[])',
      [sid, feeIds],
    )
  ).rows;
  if (fees.length !== feeIds.length || feeIds.length !== body.allocations.length) {
    throw new ApiError(400, 'FEE_ALLOCATION_INVALID', 'Select each fee item once with a valid balance.');
  }

  const byId = new Map(fees.map((f) => [f.id, f]));
  let totalCents = 0;
  const normalizedAllocations: { fee_id: string; amount: number }[] = [];
  for (const line of body.allocations) {
    const f = byId.get(line.fee_id);
    if (
      !f ||
      f.student_id !== body.student_id ||
      f.academic_session_id !== body.academic_session_id ||
      f.status === 'WAIVED' ||
      f.voided_at !== null
    ) {
      throw new ApiError(400, 'FEE_ALLOCATION_INVALID', 'Selected fees are not payable.');
    }
    const lineCents = Math.round(line.amount * 100);
    const remainingCents = Math.round((Number(f.amount_due) - Number(f.amount_paid)) * 100);
    if (lineCents <= 0 || lineCents > remainingCents) {
      throw new ApiError(
        409,
        'FEE_ALLOCATION_INVALID',
        'Payment allocation exceeds the remaining balance on one of the selected fees.',
      );
    }
    totalCents += lineCents;
    normalizedAllocations.push({ fee_id: f.id, amount: lineCents / 100 });
  }
  const currency = fees[0].currency;
  const totalAmount = totalCents / 100;
  const secret = decryptSecret(creds.secret_encrypted, encryptionKey);
  const orderId = await createProviderOrder(
    creds,
    secret,
    totalAmount,
    currency,
    body.idempotency_key,
  );

  const inserted = (
    await tx.query<IntentRow>(
      `INSERT INTO fee_payment_intents(school_id,student_id,academic_session_id,initiated_by,actor_role,provider,gateway_order_id,amount,currency,allocations,status,note,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,'CREATED',$11,$12,$13)
       RETURNING *`,
      [
        sid,
        body.student_id,
        body.academic_session_id,
        a.id,
        a.active!.role,
        creds.provider,
        orderId,
        money(totalAmount),
        currency,
        JSON.stringify(normalizedAllocations),
        body.note || '',
        body.idempotency_key,
        reqHash,
      ],
    )
  ).rows[0];

  await tx.query(
    "INSERT INTO audit_logs(school_id,actor_type,actor_id,action,entity_type,entity_id,after) VALUES($1,'USER',$2,'fee.online_order_created','fee_payment_intents',$3,$4::jsonb)",
    [
      sid,
      a.id,
      inserted.id,
      JSON.stringify({ provider: creds.provider, order_id: orderId, amount: inserted.amount }),
    ],
  );

  return {
    intent_id: inserted.id,
    gateway_order_id: inserted.gateway_order_id,
    provider: inserted.provider,
    mode: creds.mode,
    public_key: creds.public_key,
    checkout_url: creds.checkout_url,
    amount: inserted.amount,
    currency: inserted.currency,
    status: inserted.status,
  };
}

async function verifyStripeIntentRemote(
  creds: GatewayCreds,
  secret: string,
  paymentId: string,
  expectedAmount: string,
  expectedCurrency: string,
) {
  const baseUrl = creds.checkout_url.trim().replace(/\/$/, '');
  const endpoint = baseUrl
    ? `${baseUrl}/payment_intents/${encodeURIComponent(paymentId)}`
    : `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentId)}`;
  const r = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!r.ok) return false;
  const data = (await r.json()) as {
    id?: string;
    status?: string;
    amount_received?: number;
    amount?: number;
    currency?: string;
  };
  const paidMinor = Number(data.amount_received ?? data.amount ?? 0);
  return (
    data.id === paymentId &&
    data.status === 'succeeded' &&
    paidMinor === Math.round(Number(expectedAmount) * 100) &&
    (data.currency ?? '').toUpperCase() === expectedCurrency.toUpperCase()
  );
}

async function settleVerifiedIntent(
  tx: Tx,
  sid: string,
  intent: IntentRow,
  gatewayPaymentId: string,
  paymentMethod: string,
  actorId: string | null,
) {
  if (intent.payment_id) {
    const existing = (
      await tx.query<{ id: string; receipt_snapshot: FeeReceipt }>(
        'SELECT id,receipt_snapshot FROM fee_payments WHERE school_id=$1 AND id=$2',
        [sid, intent.payment_id],
      )
    ).rows[0];
    return {
      payment_id: existing.id,
      receipt: existing.receipt_snapshot,
      already_settled: true,
    };
  }

  await tx.query("SELECT set_config('app.fee_gateway_verified','true',true)");
  await tx.query('SELECT app.lock_fee_account($1,$2,$3)', [
    sid,
    intent.student_id,
    intent.academic_session_id,
  ]);

  const paymentDate = (
    await tx.query<{ today: string }>(
      "SELECT to_char((now() AT TIME ZONE timezone)::date,'YYYY-MM-DD') AS today FROM schools WHERE id=$1",
      [sid],
    )
  ).rows[0].today;

  const school = (
    await tx.query<{ name: string }>('SELECT name FROM schools WHERE id=$1', [sid])
  ).rows[0];
  const student = (
    await tx.query<{ first_name: string; last_name: string | null; student_code: string }>(
      'SELECT first_name,last_name,student_code FROM students WHERE school_id=$1 AND id=$2',
      [sid, intent.student_id],
    )
  ).rows[0];
  const session = (
    await tx.query<{ name: string }>(
      'SELECT name FROM academic_sessions WHERE school_id=$1 AND id=$2',
      [sid, intent.academic_session_id],
    )
  ).rows[0];
  const enrollment = (
    await tx.query<{ grade: string; section: string; roll_number: string | null }>(
      `SELECT c.grade,c.section,e.roll_number
       FROM enrollments e
       JOIN classes c ON c.school_id=e.school_id AND c.id=e.class_id
       WHERE e.school_id=$1 AND e.student_id=$2 AND e.academic_session_id=$3
       ORDER BY e.starts_on DESC LIMIT 1`,
      [sid, intent.student_id, intent.academic_session_id],
    )
  ).rows[0];

  const allocations = intent.allocations;
  const feeIds = allocations.map((line) => line.fee_id);
  const records = (
    await tx.query<{
      id: string;
      fee_type: string;
      due_on: string;
      amount_due: string;
      amount_paid: string;
      status: string;
      voided_at: string | null;
    }>(
      'SELECT id,fee_type,due_on::text,amount_due,amount_paid,status,voided_at FROM fee_records WHERE school_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE',
      [sid, feeIds],
    )
  ).rows;
  const recordById = new Map(records.map((r) => [r.id, r]));

  for (const line of allocations) {
    const f = recordById.get(line.fee_id);
    if (!f || f.voided_at !== null || f.status === 'WAIVED') {
      throw new ApiError(409, 'FEE_ALLOCATION_INVALID', 'Target fee record is no longer payable.');
    }
    const remainingCents = Math.round((Number(f.amount_due) - Number(f.amount_paid)) * 100);
    if (Math.round(line.amount * 100) > remainingCents) {
      throw new ApiError(
        409,
        'FEE_ALLOCATION_INVALID',
        'Fee balance changed before online payment could settle.',
      );
    }
  }

  await tx.query(
    `UPDATE fee_payment_intents
     SET gateway_payment_id=$1,status='VERIFIED',verified_at=now()
     WHERE school_id=$2 AND id=$3`,
    [gatewayPaymentId, sid, intent.id],
  );

  const paymentId = randomUUID();
  const receiptNo = `ONL-${paymentId}`;
  const currentBalance = Number(
    (
      await tx.query<{ remaining: string }>(
        "SELECT coalesce(sum(amount_due-amount_paid) FILTER(WHERE status<>'WAIVED' AND voided_at IS NULL),0) AS remaining FROM fee_records WHERE school_id=$1 AND student_id=$2 AND academic_session_id=$3",
        [sid, intent.student_id, intent.academic_session_id],
      )
    ).rows[0].remaining,
  );
  const balanceAfter = Math.max(currentBalance - Number(intent.amount), 0);

  const snapshot: FeeReceipt = {
    school_name: school.name,
    student_name: `${student.first_name}${student.last_name ? ' ' + student.last_name : ''}`,
    student_code: student.student_code,
    roll_number: enrollment?.roll_number ?? null,
    class_label: enrollment ? `${enrollment.grade} - ${enrollment.section}` : null,
    academic_year: session.name,
    receipt_no: receiptNo,
    payment_date: paymentDate,
    payment_method: paymentMethod,
    reference: gatewayPaymentId,
    note: intent.note || `Online payment (${intent.provider})`,
    recorded_by: `Online Gateway (${intent.provider})`,
    currency: intent.currency,
    amount: money(intent.amount),
    balance_after: money(balanceAfter),
    lines: allocations.map((line) => ({
      label: recordById.get(line.fee_id)!.fee_type,
      installment: recordById.get(line.fee_id)!.due_on,
      amount: money(line.amount),
    })),
  };

  await tx.query(
    `INSERT INTO fee_payments(id,school_id,student_id,academic_session_id,receipt_no,payment_date,amount,currency,payment_method,reference,note,recorded_by,online_intent_id,gateway_provider,gateway_payment_id,receipt_snapshot,idempotency_key,request_hash)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NULL,$12,$13,$14,$15::jsonb,$16,$17)`,
    [
      paymentId,
      sid,
      intent.student_id,
      intent.academic_session_id,
      receiptNo,
      paymentDate,
      money(intent.amount),
      intent.currency,
      paymentMethod,
      gatewayPaymentId,
      intent.note || `Online payment (${intent.provider})`,
      intent.id,
      intent.provider,
      gatewayPaymentId,
      JSON.stringify(snapshot),
      `INTENT:${intent.id}`,
      intent.request_hash,
    ],
  );

  for (const line of allocations) {
    await tx.query(
      'INSERT INTO fee_payment_allocations(school_id,payment_id,fee_id,amount) VALUES($1,$2,$3,$4)',
      [sid, paymentId, line.fee_id, money(line.amount)],
    );
  }

  await tx.query('UPDATE fee_payment_intents SET payment_id=$1 WHERE school_id=$2 AND id=$3', [
    paymentId,
    sid,
    intent.id,
  ]);

  await tx.query(
    'SELECT app.queue_verified_fee_payment_notification($1,$2,$3,$4::jsonb)',
    [
      sid,
      intent.student_id,
      paymentId,
      JSON.stringify({
        payment_id: paymentId,
        receipt_no: receiptNo,
        amount: money(intent.amount),
        currency: intent.currency,
        payment_method: paymentMethod,
        balance_after: money(balanceAfter),
        fee_ids: feeIds,
      }),
    ],
  );

  await tx.query(
    "INSERT INTO audit_logs(school_id,actor_type,actor_id,action,entity_type,entity_id,after) VALUES($1,$2,$3,'fee.online_payment_verified','fee_payments',$4,$5::jsonb)",
    [
      sid,
      actorId ? 'USER' : 'SYSTEM',
      actorId,
      paymentId,
      JSON.stringify({
        intent_id: intent.id,
        provider: intent.provider,
        gateway_order_id: intent.gateway_order_id,
        gateway_payment_id: gatewayPaymentId,
        amount: money(intent.amount),
      }),
    ],
  );

  return {
    payment_id: paymentId,
    receipt: snapshot,
    already_settled: false,
  };
}

export async function verifyOnlinePayment(
  tx: Tx,
  a: Actor,
  body: FeeOnlineVerifyInput,
  encryptionKey: string,
) {
  const sid = a.context.schoolId;
  await tx.query("SELECT set_config('app.fee_gateway_lookup','true',true)");
  const intent = (
    await tx.query<IntentRow>(
      'SELECT * FROM fee_payment_intents WHERE school_id=$1 AND id=$2 FOR UPDATE',
      [sid, body.intent_id],
    )
  ).rows[0];
  if (!intent || intent.gateway_order_id !== body.gateway_order_id) {
    throw new ApiError(404, 'PAYMENT_INTENT_NOT_FOUND', 'Online payment order was not found.');
  }
  const visible = (
    await tx.query<{ ok: boolean }>('SELECT app.fee_student_visible($1,$2) AS ok', [
      sid,
      intent.student_id,
    ])
  ).rows[0]?.ok;
  if (!visible) {
    throw new ApiError(403, 'FORBIDDEN', 'You cannot verify payments for this student.');
  }
  if (intent.payment_id) {
    const existing = (
      await tx.query<{ id: string; receipt_snapshot: FeeReceipt }>(
        'SELECT id,receipt_snapshot FROM fee_payments WHERE school_id=$1 AND id=$2',
        [sid, intent.payment_id],
      )
    ).rows[0];
    return {
      payment_id: existing.id,
      receipt: existing.receipt_snapshot,
      already_settled: true,
    };
  }

  const creds = (
    await tx.query<GatewayCreds>(
      'SELECT enabled,provider,mode,public_key,secret_encrypted,webhook_secret_encrypted,checkout_url FROM app.fee_gateway_credentials($1)',
      [sid],
    )
  ).rows[0];
  if (!creds?.enabled || !creds.secret_encrypted || creds.provider !== intent.provider) {
    throw new ApiError(
      409,
      'PAYMENT_GATEWAY_DISABLED',
      'Online payment gateway is unavailable for verification.',
    );
  }

  const secret = decryptSecret(creds.secret_encrypted, encryptionKey);
  let verified = false;
  if (intent.provider === 'SIGNED_CHECKOUT') {
    const expected = signCheckoutConfirmation(
      secret,
      intent.gateway_order_id,
      body.gateway_payment_id,
      intent.amount,
      intent.currency,
    );
    verified = timingSafeHexEqual(expected, body.gateway_signature);
  } else if (intent.provider === 'RAZORPAY') {
    const expected = signRazorpayOrderPayment(
      secret,
      intent.gateway_order_id,
      body.gateway_payment_id,
    );
    verified = timingSafeHexEqual(expected, body.gateway_signature);
  } else if (intent.provider === 'STRIPE') {
    verified = await verifyStripeIntentRemote(
      creds,
      secret,
      body.gateway_payment_id,
      intent.amount,
      intent.currency,
    );
  }

  if (!verified) {
    throw new ApiError(
      400,
      'GATEWAY_SIGNATURE_INVALID',
      'Payment verification failed. No fee payment was recorded.',
    );
  }

  return settleVerifiedIntent(
    tx,
    sid,
    intent,
    body.gateway_payment_id,
    body.payment_method,
    a.id,
  );
}

export function feeGatewayWebhookRouter(pool: pg.Pool, encryptionKey: string) {
  const r = Router();
  r.post(
    '/',
    raw({ type: 'application/json', limit: '64kb' }),
    asyncRoute(async (req, res) => {
      const bodyBuf = req.body as Buffer;
      if (!Buffer.isBuffer(bodyBuf) || bodyBuf.length === 0) {
        throw new ApiError(400, 'BAD_REQUEST', 'Webhook body is required.');
      }
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(bodyBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        throw new ApiError(400, 'BAD_REQUEST', 'Webhook payload is not valid JSON.');
      }
      const querySchoolId = typeof req.query.school_id === 'string' ? req.query.school_id : '';
      const rawSchoolId = typeof payload.school_id === 'string' ? payload.school_id : querySchoolId;
      if (!/^[0-9a-f-]{36}$/i.test(rawSchoolId)) {
        throw new ApiError(400, 'BAD_REQUEST', 'Missing school_id for fee gateway webhook.');
      }

      const result = await transaction(
        pool,
        { schoolId: rawSchoolId, actorType: 'SYSTEM' },
        async (tx) => {
          await tx.query("SELECT set_config('app.fee_gateway_lookup','true',true)");
          const creds = (
            await tx.query<GatewayCreds>(
              'SELECT enabled,provider,mode,public_key,secret_encrypted,webhook_secret_encrypted,checkout_url FROM app.fee_gateway_credentials($1)',
              [rawSchoolId],
            )
          ).rows[0];
          if (!creds?.enabled) {
            throw new ApiError(409, 'PAYMENT_GATEWAY_DISABLED', 'Gateway is not enabled.');
          }
          const secret = decryptSecret(
            creds.webhook_secret_encrypted || creds.secret_encrypted,
            encryptionKey,
          );
          if (!secret) {
            throw new ApiError(401, 'INVALID_SIGNATURE', 'Webhook secret is not configured.');
          }
          const headers: Record<string, string | undefined> = {
            'x-fee-signature': req.header('x-fee-signature'),
            'x-fee-timestamp': req.header('x-fee-timestamp'),
            'x-webhook-signature': req.header('x-webhook-signature'),
            'x-webhook-timestamp': req.header('x-webhook-timestamp'),
            'x-razorpay-signature': req.header('x-razorpay-signature'),
            'stripe-signature': req.header('stripe-signature'),
          };
          if (!verifyWebhookHmac(creds.provider, secret, bodyBuf, headers)) {
            throw new ApiError(401, 'INVALID_SIGNATURE', 'Invalid gateway webhook signature.');
          }

          let orderId = '';
          let paymentId = '';
          let method = 'ONLINE';
          let eventStatus = 'CAPTURED';

          if (creds.provider === 'RAZORPAY') {
            const pEntity = ((payload.payload as Record<string, unknown> | undefined)?.payment as
              | Record<string, unknown>
              | undefined)?.entity as Record<string, unknown> | undefined;
            orderId = String(pEntity?.order_id || payload.gateway_order_id || '');
            paymentId = String(pEntity?.id || payload.gateway_payment_id || '');
            eventStatus = String(payload.event || '').includes('failed') ? 'FAILED' : 'CAPTURED';
          } else if (creds.provider === 'STRIPE') {
            const obj = ((payload.data as Record<string, unknown> | undefined)?.object ??
              {}) as Record<string, unknown>;
            orderId = String(obj.id || payload.gateway_order_id || '');
            paymentId = String(obj.latest_charge || obj.id || payload.gateway_payment_id || '');
            eventStatus = String(payload.type || '').includes('failed') ? 'FAILED' : 'CAPTURED';
          } else {
            orderId = String(payload.gateway_order_id || '');
            paymentId = String(payload.gateway_payment_id || '');
            method = String(payload.payment_method || 'ONLINE');
            eventStatus = String(payload.status || 'CAPTURED').toUpperCase();
          }

          if (!orderId) {
            throw new ApiError(400, 'BAD_REQUEST', 'Missing gateway order ID.');
          }
          const intent = (
            await tx.query<IntentRow>(
              'SELECT * FROM fee_payment_intents WHERE school_id=$1 AND gateway_order_id=$2 FOR UPDATE',
              [rawSchoolId, orderId],
            )
          ).rows[0];
          if (!intent) {
            return { ok: true, ignored: true };
          }
          if (eventStatus === 'FAILED') {
            if (!intent.payment_id) {
              await tx.query(
                `UPDATE fee_payment_intents SET status='FAILED',failure_reason=$1 WHERE school_id=$2 AND id=$3`,
                [
                  String(payload.failure_reason || 'Payment failed at gateway').slice(0, 500),
                  rawSchoolId,
                  intent.id,
                ],
              );
            }
            return { ok: true, status: 'FAILED' };
          }

          if (!paymentId) {
            throw new ApiError(400, 'BAD_REQUEST', 'Missing gateway payment ID.');
          }
          const settled = await settleVerifiedIntent(
            tx,
            rawSchoolId,
            intent,
            paymentId,
            ['ONLINE', 'UPI', 'CARD', 'BANK_TRANSFER'].includes(method) ? method : 'ONLINE',
            null,
          );
          return { ok: true, ...settled };
        },
        false,
        'repeatable read',
      );
      res.status(200).json(result);
    }),
  );
  return r;
}
