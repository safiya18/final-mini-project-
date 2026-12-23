import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, formatDate, formatINR } from '../lib/api.ts';
import type { UpiPaymentRecord, WebhookEventRecord } from '../lib/types.ts';

interface PaymentSyncViewProps {
  onDataChanged: () => void;
}

export default function PaymentSyncView({ onDataChanged }: PaymentSyncViewProps) {
  const [mode, setMode] = useState<'live' | 'demo'>('demo');
  const [payments, setPayments] = useState<UpiPaymentRecord[]>([]);
  const [events, setEvents] = useState<WebhookEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Demo Simulator
  const [payerName, setPayerName] = useState('Kiran Rao');
  const [payerVpa, setPayerVpa] = useState('kiran@okaxis');
  const [amount, setAmount] = useState('450');
  const [status, setStatus] = useState<'success' | 'pending' | 'failed'>('success');
  const [externalTxnId, setExternalTxnId] = useState('');
  const [sending, setSending] = useState(false);

  async function loadPayments() {
    setLoading(true);
    try {
      const data = await apiFetch<{
        mode: 'live' | 'demo';
        payments: UpiPaymentRecord[];
        webhookEvents: WebhookEventRecord[];
      }>('/api/payments');
      setMode(data.mode);
      setPayments(data.payments);
      setEvents(data.webhookEvents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payment sync records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPayments();
  }, []);

  async function handleSimulate(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ outcome: string; message?: string }>('/api/payments/demo-simulate', {
        method: 'POST',
        body: JSON.stringify({
          payerName,
          payerVpa,
          amount: Number(amount),
          status,
          externalTxnId: externalTxnId.trim() || undefined,
        }),
      });
      if (res.outcome === 'duplicate') {
        setNotice('DEMO check: Duplicate transaction ID detected and blocked from double-recording.');
      } else if (res.outcome === 'ignored') {
        setNotice(
          `DEMO check: Payment status "${status}" logged for audit, and NOT recorded as a completed sale.`,
        );
      } else {
        setNotice('DEMO payment verified and added to Sales history (labelled DEMO).');
      }
      await loadPayments();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Smart Payment Sync</h2>
        <p className="text-sm text-[#5A645E] mt-1 max-w-2xl">
          Records verified digital UPI payments received through authorized merchant payment APIs
          and HMAC-signed backend webhooks with duplicate-event protection.
        </p>
      </div>

      {/* Mode Transparency Notice */}
      <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 text-sm text-[#92400E] leading-relaxed">
        <p className="font-semibold text-[#78350F]">
          {mode === 'live'
            ? 'Authorized Merchant Webhook Integration Active'
            : 'DEMO MODE Active — Merchant API Credentials Not Configured'}
        </p>
        <p className="mt-1 text-xs">
          Paytm Soundbox hardware does not provide a direct third-party developer API. In
          production, connect an authorized merchant payment gateway webhook to{' '}
          <span className="font-mono-num text-[#78350F]">POST /api/payments/webhook</span> with{' '}
          <span className="font-mono-num text-[#78350F]">PAYTM_WEBHOOK_SECRET</span>. Every
          simulated payment below is permanently labelled <strong>DEMO</strong> and never shown as a
          real collection.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#EBF1EC] border border-[#CDDAD1] text-sm text-[#1A3A2F]">
          {notice}
        </div>
      )}

      {/* Clearly Separated DEMO Simulator */}
      <section className="bg-white border border-[#E2E0D8] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFECE4]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#1E2421]">
              DEMO Payment Webhook Simulator
            </h3>
            <p className="text-xs text-[#5A645E]">
              Test verified sales sync, non-success rejection (pending/failed), or reuse a Txn ID to
              verify duplicate protection.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#B45309]">DEMO ONLY</span>
        </div>

        <form onSubmit={handleSimulate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            required
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
            placeholder="Payer name"
            className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
          />
          <input
            value={payerVpa}
            onChange={(e) => setPayerVpa(e.target.value)}
            placeholder="customer@upi"
            className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg"
          />
          <input
            type="number"
            required
            min="1"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount ₹"
            className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'success' | 'pending' | 'failed')}
            className="px-3 py-2 text-sm bg-white border border-[#D8D5CC] rounded-lg"
          >
            <option value="success">Success (adds sale)</option>
            <option value="pending">Pending (ignored)</option>
            <option value="failed">Failed (ignored)</option>
          </select>
          <input
            value={externalTxnId}
            onChange={(e) => setExternalTxnId(e.target.value)}
            placeholder="Custom Txn ID (test dup)"
            className="px-3 py-2 text-sm border border-[#D8D5CC] rounded-lg font-mono-num"
          />
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg disabled:opacity-60"
          >
            {sending ? 'Sending...' : 'Simulate DEMO'}
          </button>
        </form>
      </section>

      {/* UPI Payments Table */}
      <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFECE4]">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">
            UPI payment records
          </h3>
        </div>
        {loading ? (
          <p className="p-6 text-sm text-[#5A645E]">Loading payments...</p>
        ) : payments.length === 0 ? (
          <p className="p-6 text-sm text-[#5A645E]">No UPI payment notifications received yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F7F6F1] text-left text-xs font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Transaction ID</th>
                  <th className="px-5 py-2.5">Payer</th>
                  <th className="px-5 py-2.5">Mode & Status</th>
                  <th className="px-5 py-2.5">Received</th>
                  <th className="px-5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-mono-num text-xs text-[#1E2421]">
                      {p.externalTxnId}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#1E2421]">
                      {p.payerName}
                      {p.payerVpa ? ` · ${p.payerVpa}` : ''}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium">
                      <span className={p.mode === 'demo' ? 'text-[#B45309]' : 'text-[#1A3A2F]'}>
                        {p.mode.toUpperCase()}
                      </span>
                      {' · '}
                      <span
                        className={
                          p.status === 'success'
                            ? 'text-[#1F6B45]'
                            : p.status === 'failed'
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                        }
                      >
                        {p.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-[#5A645E] whitespace-nowrap">
                      {formatDate(p.receivedAt)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num font-semibold text-[#1E2421]">
                      {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Webhook Audit Events */}
      <section className="bg-white border border-[#E2E0D8] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFECE4]">
          <h3 className="font-display text-base font-semibold text-[#1E2421]">
            Webhook verification & duplicate log
          </h3>
        </div>
        {events.length === 0 ? (
          <p className="p-6 text-sm text-[#5A645E]">No webhook events logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F6F1] text-left font-medium text-[#5A645E] border-b border-[#E2E0D8]">
                  <th className="px-5 py-2.5">Event ID</th>
                  <th className="px-5 py-2.5">Outcome</th>
                  <th className="px-5 py-2.5">Signature</th>
                  <th className="px-5 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-5 py-2.5 font-mono-num text-[#1E2421]">{ev.eventId}</td>
                    <td className="px-5 py-2.5 font-medium uppercase">
                      <span
                        className={
                          ev.status === 'processed'
                            ? 'text-[#1F6B45]'
                            : ev.status === 'duplicate' || ev.status === 'ignored'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                        }
                      >
                        {ev.status}
                      </span>
                      {' · '}
                      <span className={ev.mode === 'demo' ? 'text-[#B45309]' : 'text-[#1A3A2F]'}>
                        {ev.mode.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-5 py-2.5">{ev.signatureValid ? 'Valid' : 'Invalid'}</td>
                    <td className="px-5 py-2.5 text-[#5A645E]">
                      {ev.payloadSummary}
                      {ev.errorMessage ? ` — ${ev.errorMessage}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
