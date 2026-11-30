import { useState, type FormEvent } from 'react';
import {
  feeAdjustmentKinds,
  feeAllCategories,
  feeConcessionKinds,
  feeFrequencies,
  feeGatewayProviders,
  feeMethods,
  type FeeAssessment,
  type FeeGatewayStatus,
  type FeePayment,
} from '@vidyalayaa/contracts';
import { api } from '../../lib/auth';
import { Dialog } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { feeAmount } from './FeeReceipt';

export function FeeAdjustmentDialog({
  fee,
  onClose,
  onSaved,
}: {
  fee: FeeAssessment;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [kind, setKind] = useState<(typeof feeAdjustmentKinds)[number]>('DISCOUNT');
  const [mode, setMode] = useState<'FIXED' | 'PERCENTAGE'>('FIXED');
  const [value, setValue] = useState('');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/fees/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          fee_id: fee.id,
          kind,
          mode,
          value: Number(value),
          title: title.trim(),
          reason: reason.trim(),
        }),
      });
      onSaved(`${kind.replaceAll('_', ' ')} applied to ${fee.fee_type}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title="Apply discount, scholarship, concession or late fee"
      description={`${fee.fee_type} (${fee.due_on}) · Current net ${feeAmount(fee.amount_due, fee.currency)}, Paid ${feeAmount(fee.amount_paid, fee.currency)}`}
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Adjustment type
            <select
              className="input mt-1"
              value={kind}
              onChange={(e) => setKind(e.target.value as (typeof feeAdjustmentKinds)[number])}
            >
              {feeAdjustmentKinds.map((k) => (
                <option key={k} value={k}>
                  {k.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Calculation mode
            <select
              className="input mt-1"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'FIXED' | 'PERCENTAGE')}
            >
              <option value="FIXED">Fixed amount</option>
              <option value="PERCENTAGE">Percentage (%)</option>
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            {mode === 'PERCENTAGE' ? 'Percentage (%)' : 'Amount'}
            <input
              className="input mt-1"
              type="number"
              min="0.01"
              max={mode === 'PERCENTAGE' ? 100 : undefined}
              step="0.01"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Title
            <input
              className="input mt-1"
              required
              minLength={1}
              maxLength={120}
              placeholder="e.g. Merit Scholarship"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm">
          Audit reason
          <textarea
            className="input mt-1 min-h-20"
            required
            minLength={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="lime" disabled={busy}>
            {busy ? 'Applying…' : 'Apply adjustment'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function FeeConcessionDialog({
  studentId,
  academicSessionId,
  onClose,
  onSaved,
}: {
  studentId: string;
  academicSessionId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [kind, setKind] = useState<(typeof feeConcessionKinds)[number]>('SCHOLARSHIP');
  const [mode, setMode] = useState<'FIXED' | 'PERCENTAGE'>('PERCENTAGE');
  const [value, setValue] = useState('');
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ applied_count?: number }>('/fees/concessions', {
        method: 'POST',
        body: JSON.stringify({
          student_id: studentId,
          academic_session_id: academicSessionId,
          kind,
          mode,
          value: Number(value),
          category: category || null,
          title: title.trim(),
          reason: reason.trim(),
        }),
      });
      onSaved(
        `Standing ${kind.toLowerCase()} saved and applied to ${res.applied_count ?? 0} open installments.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title="Add standing student concession / scholarship"
      description="Applies automatically to eligible existing and newly generated dues in this academic year."
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            Kind
            <select
              className="input mt-1"
              value={kind}
              onChange={(e) => setKind(e.target.value as (typeof feeConcessionKinds)[number])}
            >
              {feeConcessionKinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Mode
            <select
              className="input mt-1"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'FIXED' | 'PERCENTAGE')}
            >
              <option value="PERCENTAGE">Percentage (%)</option>
              <option value="FIXED">Fixed</option>
            </select>
          </label>
          <label className="text-sm">
            Category filter
            <select
              className="input mt-1"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All fee categories</option>
              {feeAllCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            {mode === 'PERCENTAGE' ? 'Rate (%)' : 'Amount'}
            <input
              className="input mt-1"
              type="number"
              min="0.01"
              max={mode === 'PERCENTAGE' ? 100 : undefined}
              step="0.01"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Title
            <input
              className="input mt-1"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Sibling Concession / Academic Scholarship"
            />
          </label>
        </div>
        <label className="block text-sm">
          Approval reason
          <textarea
            className="input mt-1 min-h-20"
            required
            minLength={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="lime" disabled={busy}>
            {busy ? 'Saving…' : 'Save concession'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface CustomEntryDraft {
  due_on: string;
  amount: number;
  label?: string;
}

interface StudentItemDraft {
  category: (typeof feeAllCategories)[number];
  label: string;
  amount: number;
  frequency: (typeof feeFrequencies)[number];
  first_due_on: string;
  custom_schedule?: CustomEntryDraft[] | null;
}

export function FeeStudentStructureDialog({
  studentId,
  academicSessionId,
  expectedVersion,
  defaultStart,
  onClose,
  onSaved,
}: {
  studentId: string;
  academicSessionId: string;
  expectedVersion: number;
  defaultStart: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState('Individual Fee Plan');
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [note, setNote] = useState('');
  const [items, setItems] = useState<StudentItemDraft[]>([
    {
      category: 'TUITION',
      label: 'Custom Tuition Plan',
      amount: 0,
      frequency: 'MONTHLY',
      first_due_on: defaultStart,
      custom_schedule: null,
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function updateItem(idx: number, patch: Partial<StudentItemDraft>) {
    setItems((prev) =>
      prev.map((row, n) => {
        if (n !== idx) return row;
        const merged = { ...row, ...patch };
        if (patch.frequency === 'CUSTOM' && !merged.custom_schedule?.length) {
          merged.custom_schedule = [{ due_on: merged.first_due_on, amount: merged.amount || 0 }];
        } else if (patch.frequency && patch.frequency !== 'CUSTOM') {
          merged.custom_schedule = null;
        }
        return merged;
      }),
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ created?: number }>('/fees/student-structures', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          student_id: studentId,
          academic_session_id: academicSessionId,
          name: name.trim(),
          expected_version: expectedVersion,
          auto_generate: autoGenerate,
          note: note.trim(),
          items: items.map((it) => ({
            ...it,
            custom_schedule: it.frequency === 'CUSTOM' ? it.custom_schedule || [] : null,
          })),
        }),
      });
      onSaved(
        `Student fee plan v${expectedVersion + 1} saved${autoGenerate ? ` (${res.created ?? 0} dues generated)` : ''}.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title={`Student-wise fee structure (v${expectedVersion + 1})`}
      description="Configure custom monthly, quarterly, annual or custom-date schedules for this student."
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Plan name
            <input
              className="input mt-1"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Note
            <input className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={autoGenerate}
            onChange={(e) => setAutoGenerate(e.target.checked)}
          />
          Automatically generate student fee dues now
        </label>
        <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
          {items.map((item, idx) => (
            <div key={idx} className="rounded-xl border border-stone-200 p-3 space-y-3">
              <div className="grid gap-2 sm:grid-cols-5">
                <label className="text-xs">
                  Category
                  <select
                    className="input mt-1"
                    value={item.category}
                    onChange={(e) =>
                      updateItem(idx, {
                        category: e.target.value as (typeof feeAllCategories)[number],
                      })
                    }
                  >
                    {feeAllCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  Label
                  <input
                    className="input mt-1"
                    required
                    value={item.label}
                    onChange={(e) => updateItem(idx, { label: e.target.value })}
                  />
                </label>
                <label className="text-xs">
                  Amount
                  <input
                    className="input mt-1"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={item.amount || ''}
                    onChange={(e) => updateItem(idx, { amount: Number(e.target.value) })}
                  />
                </label>
                <label className="text-xs">
                  Schedule
                  <select
                    className="input mt-1"
                    value={item.frequency}
                    onChange={(e) =>
                      updateItem(idx, {
                        frequency: e.target.value as (typeof feeFrequencies)[number],
                      })
                    }
                  >
                    {feeFrequencies.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  First due date
                  <input
                    className="input mt-1"
                    type="date"
                    required
                    value={item.first_due_on}
                    onChange={(e) => updateItem(idx, { first_due_on: e.target.value })}
                  />
                </label>
              </div>
              {item.frequency === 'CUSTOM' && (
                <div className="space-y-2 rounded-lg bg-stone-50 p-2">
                  <p className="text-xs font-medium text-stone-700">Custom schedule dates</p>
                  {(item.custom_schedule || []).map((cs, cIdx) => (
                    <div key={cIdx} className="grid grid-cols-3 gap-2 items-center">
                      <input
                        className="input"
                        type="date"
                        required
                        value={cs.due_on}
                        onChange={(e) => {
                          const copy = [...(item.custom_schedule || [])];
                          copy[cIdx] = { ...cs, due_on: e.target.value };
                          updateItem(idx, { custom_schedule: copy });
                        }}
                      />
                      <input
                        className="input"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={cs.amount || ''}
                        onChange={(e) => {
                          const copy = [...(item.custom_schedule || [])];
                          copy[cIdx] = { ...cs, amount: Number(e.target.value) };
                          updateItem(idx, { custom_schedule: copy });
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          updateItem(idx, {
                            custom_schedule: (item.custom_schedule || []).filter(
                              (_, n) => n !== cIdx,
                            ),
                          })
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      updateItem(idx, {
                        custom_schedule: [
                          ...(item.custom_schedule || []),
                          { due_on: item.first_due_on, amount: item.amount || 0 },
                        ],
                      })
                    }
                  >
                    Add custom date
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            setItems([
              ...items,
              {
                category: 'OTHER',
                label: 'Additional Fee',
                amount: 0,
                frequency: 'ONE_TIME',
                first_due_on: defaultStart,
                custom_schedule: null,
              },
            ])
          }
        >
          Add item
        </Button>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="lime" disabled={busy || !items.length}>
            {busy ? 'Saving…' : 'Save student plan'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function FeeUpdatePaymentDialog({
  payment,
  isAdmin,
  today,
  onClose,
  onSaved,
}: {
  payment: FeePayment;
  isAdmin: boolean;
  today: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [status, setStatus] = useState<'PAID' | 'REVERSED'>('PAID');
  const [paymentDate, setPaymentDate] = useState(payment.payment_date || today);
  const [method, setMethod] = useState(payment.payment_method || 'CASH');
  const [reference, setReference] = useState(payment.reference || '');
  const [note, setNote] = useState(payment.note || '');
  const [receiptNo, setReceiptNo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/fees/payments/${payment.id}/update`, {
        method: 'POST',
        body: JSON.stringify({
          payment_date: paymentDate,
          payment_method: method,
          reference: reference.trim(),
          note: note.trim(),
          ...(isAdmin && receiptNo.trim() ? { receipt_no: receiptNo.trim() } : {}),
          status,
          reason: reason.trim(),
          idempotency_key: crypto.randomUUID(),
        }),
      });
      onSaved(`Payment ${payment.receipt_no} updated (${status}).`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title={`Update payment (${payment.receipt_no})`}
      description="Atomically logs an audited correction while preserving immutable ledger history."
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Payment status
            <select
              className="input mt-1"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'PAID' | 'REVERSED')}
            >
              <option value="PAID">Paid / Verified</option>
              <option value="REVERSED">Reversed / Bounced</option>
            </select>
          </label>
          <label className="text-sm">
            Payment date
            <input
              className="input mt-1"
              type="date"
              max={today}
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
          </label>
        </div>
        {status === 'PAID' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Payment method
                <select
                  className="input mt-1"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  {feeMethods.map((m) => (
                    <option key={m} value={m}>
                      {m.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Transaction / cheque reference ID
                <input
                  className="input mt-1"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Note
                <input className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              {isAdmin && (
                <label className="text-sm">
                  New receipt number (optional)
                  <input
                    className="input mt-1"
                    placeholder="Auto-generated if blank"
                    value={receiptNo}
                    onChange={(e) => setReceiptNo(e.target.value)}
                  />
                </label>
              )}
            </div>
          </>
        )}
        <label className="block text-sm">
          Audit reason
          <textarea
            className="input mt-1 min-h-20"
            required
            minLength={5}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="lime" disabled={busy}>
            {busy ? 'Saving…' : 'Save payment update'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function FeeGatewaySettingsPanel({
  initial,
  isAdmin,
  onSaved,
}: {
  initial: FeeGatewayStatus;
  isAdmin: boolean;
  onSaved: (message: string) => void;
}) {
  const [provider, setProvider] = useState<(typeof feeGatewayProviders)[number]>(
    initial.provider || 'SIGNED_CHECKOUT',
  );
  const [enabled, setEnabled] = useState(initial.enabled);
  const [mode, setMode] = useState<'TEST' | 'LIVE'>(initial.mode || 'TEST');
  const [publicKey, setPublicKey] = useState(initial.public_key || '');
  const [secret, setSecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [checkoutUrl, setCheckoutUrl] = useState(initial.checkout_url || '');
  const [autoReminders, setAutoReminders] = useState(initial.auto_reminders ?? true);
  const [lateEnabled, setLateEnabled] = useState(initial.auto_late_fee?.enabled ?? false);
  const [lateMode, setLateMode] = useState<'FIXED' | 'PERCENTAGE'>(
    initial.auto_late_fee?.mode || 'FIXED',
  );
  const [lateValue, setLateValue] = useState(
    initial.auto_late_fee ? String(initial.auto_late_fee.value) : '50',
  );
  const [graceDays, setGraceDays] = useState(
    initial.auto_late_fee ? String(initial.auto_late_fee.grace_days) : '5',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/fees/gateway', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          enabled,
          mode,
          public_key: publicKey.trim(),
          ...(secret.trim() ? { secret: secret.trim() } : {}),
          ...(webhookSecret.trim() ? { webhook_secret: webhookSecret.trim() } : {}),
          checkout_url: checkoutUrl.trim(),
          auto_reminders: autoReminders,
          auto_late_fee: lateEnabled
            ? {
                enabled: true,
                mode: lateMode,
                value: Number(lateValue),
                grace_days: Number(graceDays),
              }
            : { enabled: false, mode: lateMode, value: Number(lateValue || 1), grace_days: Number(graceDays || 0) },
        }),
      });
      setSecret('');
      setWebhookSecret('');
      onSaved('Online payment gateway and fee automation settings saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="rounded-2xl border border-line bg-surface p-5 space-y-5" onSubmit={save}>
      <div>
        <h2 className="text-xl font-semibold">Online payment gateway & automation</h2>
        <p className="text-sm text-stone-600 mt-1">
          Configure verified online payment checkout for parents along with automatic due-date
          reminders and late-fee rules. Secrets are encrypted at rest and never exposed in the UI.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm">
          Payment provider
          <select
            className="input mt-1"
            disabled={!isAdmin}
            value={provider}
            onChange={(e) => setProvider(e.target.value as (typeof feeGatewayProviders)[number])}
          >
            <option value="SIGNED_CHECKOUT">Signed Checkout (HMAC Verified)</option>
            <option value="RAZORPAY">Razorpay</option>
            <option value="STRIPE">Stripe</option>
          </select>
        </label>
        <label className="text-sm">
          Mode
          <select
            className="input mt-1"
            disabled={!isAdmin}
            value={mode}
            onChange={(e) => setMode(e.target.value as 'TEST' | 'LIVE')}
          >
            <option value="TEST">Test / Sandbox</option>
            <option value="LIVE">Live Production</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm pt-6">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Enable parent online fee payments
        </label>
      </div>
      {isAdmin && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            Public / API Key ID
            <input
              className="input mt-1"
              value={publicKey}
              onChange={(e) => setPublicKey(e.target.value)}
              placeholder="rzp_test_... / pk_test_..."
            />
          </label>
          <label className="text-sm">
            Secret Key (leave blank to keep existing)
            <input
              className="input mt-1"
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Enter secret to set or rotate"
            />
          </label>
          <label className="text-sm">
            Webhook Secret (optional, falls back to secret key)
            <input
              className="input mt-1"
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Hosted Checkout URL (optional)
            <input
              className="input mt-1"
              value={checkoutUrl}
              onChange={(e) => setCheckoutUrl(e.target.value)}
              placeholder="https://checkout.school.example/pay"
            />
          </label>
        </div>
      )}
      <div className="rounded-xl border border-stone-200 p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={autoReminders}
            onChange={(e) => setAutoReminders(e.target.checked)}
          />
          Send automatic upcoming & overdue fee reminders
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={lateEnabled}
            onChange={(e) => setLateEnabled(e.target.checked)}
          />
          Automatically apply late fee after grace period
        </label>
        {lateEnabled && (
          <div className="grid gap-3 sm:grid-cols-3 pt-2">
            <label className="text-xs">
              Late fee mode
              <select
                className="input mt-1"
                disabled={!isAdmin}
                value={lateMode}
                onChange={(e) => setLateMode(e.target.value as 'FIXED' | 'PERCENTAGE')}
              >
                <option value="FIXED">Fixed amount</option>
                <option value="PERCENTAGE">Percentage (%)</option>
              </select>
            </label>
            <label className="text-xs">
              Value
              <input
                className="input mt-1"
                type="number"
                min="0.01"
                step="0.01"
                disabled={!isAdmin}
                value={lateValue}
                onChange={(e) => setLateValue(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Grace days after due date
              <input
                className="input mt-1"
                type="number"
                min="0"
                max="90"
                disabled={!isAdmin}
                value={graceDays}
                onChange={(e) => setGraceDays(e.target.value)}
              />
            </label>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {isAdmin ? (
        <div className="flex justify-end">
          <Button type="submit" variant="lime" disabled={busy}>
            {busy ? 'Saving…' : 'Save gateway & automation settings'}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-stone-500">
          Only School Admin can modify gateway credentials and automation settings.
        </p>
      )}
    </form>
  );
}
