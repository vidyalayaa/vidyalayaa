import { useState } from 'react';
import { Download, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import type { FeeAssessment, FeeGatewayStatus, FeeMonthlyStatus } from '@vidyalayaa/contracts';
import { api } from '../../lib/auth';
import { saveCsv } from '../../lib/csv';
import { Dialog } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { feeAmount } from './FeeReceipt';

export async function downloadFeeReceiptPdf(paymentId: string, receiptNo: string) {
  const blob = await api<Blob>(`/fees/payments/${paymentId}/receipt`, {}, true, 'blob');
  const safe = (receiptNo || paymentId).replace(/[^A-Za-z0-9._-]/g, '_');
  saveCsv(blob, `receipt-${safe}.pdf`);
}

export function normalizeFeeStatusLabel(status: string): string {
  switch (status.toUpperCase()) {
    case 'PAID':
      return 'Paid';
    case 'OVERDUE':
      return 'Overdue';
    case 'PARTIAL':
    case 'PARTIALLY_PAID':
      return 'Partially Paid';
    case 'WAIVED':
      return 'Waived';
    case 'VOIDED':
      return 'Voided';
    default:
      return 'Pending';
  }
}

export function feeStatusBadgeClass(status: string): string {
  switch (status.toUpperCase()) {
    case 'PAID':
      return 'bg-lime-100 text-lime-900 border border-lime-300';
    case 'OVERDUE':
      return 'bg-rose-50 text-rose-800 border border-rose-200';
    case 'PARTIAL':
    case 'PARTIALLY_PAID':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'WAIVED':
    case 'VOIDED':
      return 'bg-stone-100 text-stone-500 border border-stone-200';
    default:
      return 'bg-blue-50 text-blue-900 border border-blue-900/25';
  }
}

export function MonthlyFeeGrid({
  monthly,
  gatewayEnabled,
  onPayOnline,
}: {
  monthly: FeeMonthlyStatus[];
  gatewayEnabled?: boolean;
  onPayOnline?: (feeIds: string[]) => void;
}) {
  if (!monthly.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Month-wise fee breakdown</h3>
        <span className="text-xs text-stone-500">
          {monthly.length} month{monthly.length === 1 ? '' : 's'}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {monthly.map((m) => (
          <article
            key={m.month}
            aria-label={`Monthly fee card ${m.label}`}
            className="rounded-2xl border border-line bg-surface p-4 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-stone-900">{m.label}</p>
                  <p className="text-xs text-stone-500">Due {m.due_on}</p>
                </div>
                <span
                  className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${feeStatusBadgeClass(m.status)}`}
                >
                  {normalizeFeeStatusLabel(m.status)}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <dt className="text-stone-500">Total</dt>
                  <dd className="font-semibold text-stone-900">
                    {feeAmount(m.total_due, m.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500">Paid</dt>
                  <dd className="font-semibold text-lime-800">
                    {feeAmount(m.amount_paid, m.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500">Balance</dt>
                  <dd
                    className={`font-semibold ${Number(m.balance) > 0 ? 'text-rose-700' : 'text-stone-700'}`}
                  >
                    {feeAmount(m.balance, m.currency)}
                  </dd>
                </div>
              </dl>
              {(Number(m.discount_amount) > 0 || Number(m.late_fee_amount) > 0) && (
                <p className="mt-2 text-xs text-stone-500">
                  {Number(m.discount_amount) > 0
                    ? `Concessions: -${feeAmount(m.discount_amount, m.currency)} `
                    : ''}
                  {Number(m.late_fee_amount) > 0
                    ? `Late fees: +${feeAmount(m.late_fee_amount, m.currency)}`
                    : ''}
                </p>
              )}
            </div>
            {gatewayEnabled && onPayOnline && Number(m.balance) > 0 && (
              <Button
                size="sm"
                variant="lime"
                onClick={() =>
                  onPayOnline(
                    m.fees
                      .filter((f) => Number(f.amount_due) > Number(f.amount_paid))
                      .map((f) => f.id),
                  )
                }
              >
                Pay online
              </Button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

interface CreatedOrder {
  intent_id: string;
  gateway_order_id: string;
  provider: string;
  mode: string;
  public_key: string;
  checkout_url: string;
  amount: string;
  currency: string;
  status: string;
}

export function OnlinePaymentDialog({
  open,
  studentId,
  academicSessionId,
  fees,
  initialSelectedIds,
  gateway,
  onClose,
  onSettled,
}: {
  open: boolean;
  studentId: string;
  academicSessionId: string;
  fees: FeeAssessment[];
  initialSelectedIds?: string[];
  gateway: FeeGatewayStatus;
  onClose: () => void;
  onSettled: () => void;
}) {
  const payable = fees.filter(
    (f) => !f.voided_at && f.status !== 'WAIVED' && Number(f.amount_due) > Number(f.amount_paid),
  );
  const [selected, setSelected] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    const seeds =
      initialSelectedIds && initialSelectedIds.length
        ? payable.filter((f) => initialSelectedIds.includes(f.id))
        : payable;
    for (const f of seeds) {
      map[f.id] = Number((Number(f.amount_due) - Number(f.amount_paid)).toFixed(2));
    }
    return map;
  });
  const [method, setMethod] = useState<'ONLINE' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('ONLINE');
  const [note, setNote] = useState('');
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [paymentIdInput, setPaymentIdInput] = useState('');
  const [signatureInput, setSignatureInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!open) return null;

  const chosenLines = payable
    .filter((f) => (selected[f.id] ?? 0) > 0)
    .map((f) => ({ fee_id: f.id, amount: selected[f.id] }));
  const totalAmount = chosenLines.reduce((sum, x) => sum + x.amount, 0);

  async function createOrder() {
    if (!chosenLines.length || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const created = await api<CreatedOrder>('/fees/online/orders', {
        method: 'POST',
        body: JSON.stringify({
          student_id: studentId,
          academic_session_id: academicSessionId,
          payment_method: method,
          allocations: chosenLines,
          note,
          idempotency_key: crypto.randomUUID(),
        }),
      });
      setOrder(created);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyPayment() {
    if (!order || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/fees/online/verify', {
        method: 'POST',
        body: JSON.stringify({
          intent_id: order.intent_id,
          gateway_order_id: order.gateway_order_id,
          gateway_payment_id: paymentIdInput.trim(),
          gateway_signature:
            gateway.provider === 'STRIPE' ? 'stripe_verify' : signatureInput.trim(),
          payment_method: method,
        }),
      });
      setMessage('Payment verified and receipt issued.');
      onSettled();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title="Pay fees online"
      description={`Gateway: ${gateway.provider || 'Online'} (${gateway.mode || 'LIVE'}). Payments are marked paid only after gateway confirmation.`}
    >
      <div className="space-y-4">
        {!order ? (
          <>
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {payable.map((f) => {
                const max = Number((Number(f.amount_due) - Number(f.amount_paid)).toFixed(2));
                const active = (selected[f.id] ?? 0) > 0;
                return (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3 text-sm"
                  >
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) => {
                          const next = { ...selected };
                          if (e.target.checked) next[f.id] = max;
                          else delete next[f.id];
                          setSelected(next);
                        }}
                      />
                      <span>
                        {f.fee_type}
                        <span className="block text-xs text-stone-500">
                          Due {f.due_on} · Bal {feeAmount(max, f.currency)}
                        </span>
                      </span>
                    </label>
                    {active && (
                      <input
                        className="input w-28"
                        type="number"
                        min={0.01}
                        max={max}
                        step="0.01"
                        value={selected[f.id] ?? ''}
                        onChange={(e) =>
                          setSelected({ ...selected, [f.id]: Number(e.target.value) })
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Payment method
                <select
                  className="input mt-1"
                  value={method}
                  onChange={(e) =>
                    setMethod(e.target.value as 'ONLINE' | 'UPI' | 'CARD' | 'BANK_TRANSFER')
                  }
                >
                  <option value="ONLINE">Online gateway</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Net banking</option>
                </select>
              </label>
              <label className="text-sm">
                Note (optional)
                <input
                  className="input mt-1"
                  value={note}
                  maxLength={200}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional reference note"
                />
              </label>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-stone-50 p-3 text-sm">
              <span>Payable total</span>
              <strong>{feeAmount(totalAmount, payable[0]?.currency || 'INR')}</strong>
            </div>
            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button
                variant="lime"
                disabled={busy || !chosenLines.length || totalAmount <= 0}
                onClick={createOrder}
              >
                {busy ? 'Initializing…' : 'Proceed to checkout'}
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm space-y-1">
              <p className="font-semibold flex items-center gap-2">
                <ShieldCheck size={16} className="text-lime-700" />
                Order {order.gateway_order_id}
              </p>
              <p className="text-stone-600">
                Amount: <strong>{feeAmount(order.amount, order.currency)}</strong> · Status:{' '}
                <span>{order.status} (awaiting verified confirmation)</span>
              </p>
            </div>
            {order.checkout_url && (
              <a
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-100"
                href={`${order.checkout_url}${order.checkout_url.includes('?') ? '&' : '?'}order_id=${encodeURIComponent(order.gateway_order_id)}&amount=${encodeURIComponent(order.amount)}&currency=${encodeURIComponent(order.currency)}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Open hosted payment checkout
              </a>
            )}
            <div className="space-y-3 rounded-xl border border-stone-200 p-4">
              <p className="text-xs font-medium text-stone-600">
                Enter gateway confirmation details returned after completing payment:
              </p>
              <label className="block text-sm">
                Gateway payment ID
                <input
                  className="input mt-1"
                  value={paymentIdInput}
                  onChange={(e) => setPaymentIdInput(e.target.value)}
                  placeholder="pay_..."
                />
              </label>
              {gateway.provider !== 'STRIPE' && (
                <label className="block text-sm">
                  Gateway signature
                  <input
                    className="input mt-1 font-mono text-xs"
                    value={signatureInput}
                    onChange={(e) => setSignatureInput(e.target.value)}
                    placeholder="HMAC signature from checkout callback"
                  />
                </label>
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="text-sm text-lime-800">
                {message}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onSettled();
                }}
              >
                <RefreshCw size={14} />
                Refresh status
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={onClose} disabled={busy}>
                  Close
                </Button>
                <Button
                  variant="lime"
                  disabled={
                    busy ||
                    !paymentIdInput.trim() ||
                    (gateway.provider !== 'STRIPE' && !signatureInput.trim())
                  }
                  onClick={verifyPayment}
                >
                  {busy ? 'Verifying…' : 'Verify & complete payment'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function DownloadPdfButton({
  paymentId,
  receiptNo,
}: {
  paymentId: string;
  receiptNo: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadFeeReceiptPdf(paymentId, receiptNo);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download size={14} />
      {busy ? 'Downloading…' : 'Download PDF'}
    </Button>
  );
}
