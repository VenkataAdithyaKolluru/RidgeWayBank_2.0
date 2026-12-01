import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  CheckCircle2,
  FileText,
  Mail,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { IntakeSchema, renderLockedTemplate } from '../../services/disputeService';
import { getMissingEvidence } from '../../domain/stateMachine';
import type { CardPossession, DisputeCategory, EvidenceItem, EvidenceType } from '../../domain/types';

export const StaffIntakePage: React.FC = () => {
  const {
    currentUser,
    customers,
    merchants,
    settings,
    templates,
    raiseDispute,
    transitionDisputeState,
  } = useAppStore();
  const navigate = useNavigate();

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? 'cust_001');
  const [merchantId, setMerchantId] = useState(merchants[0]?.id ?? 'm_01');
  const [amountInr, setAmountInr] = useState('6400');
  const [transactionDate, setTransactionDate] = useState('2026-11-26');
  const [category, setCategory] = useState<DisputeCategory>('UNRECOGNISED');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [contactedMerchant, setContactedMerchant] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);

  const [intakeStatus, setIntakeStatus] = useState<{
    type: 'OK' | 'BLOCKED' | 'AWAITING_INFO';
    message: string;
    disputeId?: string;
    missing?: EvidenceType[];
  } | null>(null);

  const handleFillSynthetic = () => {
    setCustomerId(customers[2]?.id ?? 'cust_003');
    setMerchantId(merchants[38]?.id ?? 'm_39');
    setAmountInr('8200');
    setTransactionDate('2026-11-25');
    setCategory('GOODS_NOT_RECEIVED');
    setCardInPossession('YES');
    setContactedMerchant(true);
    setReason('Customer reports online order never shipped.');
    setNote('Branch KYC verified; customer submitted printed bank statement.');
  };

  const handleAddSyntheticDoc = (type: EvidenceType) => {
    setEvidence((prev) => [
      ...prev,
      {
        id: `ev_stf_${Date.now()}`,
        type,
        name: `${type.toLowerCase()}_staff_upload.pdf`,
        uploadedAt: settings.simulatedNowIso,
        uploadedBy: currentUser?.id ?? 'staff',
        previewText: `Synthetic ${type} uploaded by ${currentUser?.name}.`,
        verified: true,
      },
    ]);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = IntakeSchema.safeParse({
      amountInr: Number(amountInr),
      transactionDate,
      merchantId,
      unrecognisedReason: reason,
      cardInPossession,
      contactedMerchant,
      category,
    });
    if (!parsed.success) {
      setIntakeStatus({
        type: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Validation failed',
      });
      return;
    }

    const created = raiseDispute({
      customerId,
      merchantId: parsed.data.merchantId,
      amountInr: parsed.data.amountInr,
      transactionDate: new Date(parsed.data.transactionDate).toISOString(),
      category: parsed.data.category,
      cardInPossession: parsed.data.cardInPossession,
      contactedMerchant: parsed.data.contactedMerchant,
      unrecognisedReason: parsed.data.unrecognisedReason,
      intakeChannel: 'BRANCH',
      evidence,
      notes: note ? [note] : [],
    });

    const missing = getMissingEvidence(created);
    if (missing.length > 0) {
      transitionDisputeState(created.id, 'CATEGORISED', 'Auto-categorised at branch manual entry');
      transitionDisputeState(
        created.id,
        'AWAITING_CUSTOMER_INFO',
        `Missing mandatory evidence: ${missing.join(', ')}`
      );
      setIntakeStatus({
        type: 'AWAITING_INFO',
        message: `Dispute ${created.caseRef} raised and moved to AWAITING_CUSTOMER_INFO (missing: ${missing.join(', ')}).`,
        disputeId: created.id,
        missing,
      });
    } else {
      setIntakeStatus({
        type: 'OK',
        message: `Dispute ${created.caseRef} raised with complete initial evidence.`,
        disputeId: created.id,
      });
    }
    setEvidence([]);
  };

  const handleSendMissingInfoTemplate = () => {
    if (!intakeStatus?.disputeId) return;
    const tpl = templates.find((t) => t.category === 'MISSING_INFO')!;
    const cust = customers.find((c) => c.id === customerId)!;
    const merch = merchants.find((m) => m.id === merchantId)!;
    const rendered = renderLockedTemplate(tpl, {
      dispute_id: intakeStatus.disputeId,
      customer_name: cust.name,
      disputed_amount_inr: amountInr,
      merchant_name: merch.tradingName,
      network: cust.network,
      missing_items: (intakeStatus.missing ?? ['RECEIPT']).join(', '),
    });
    if (rendered.ok) {
      setIntakeStatus({
        type: 'OK',
        message: `Sent locked Compliance template "${tpl.name}" to ${cust.email}.`,
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Branch Manual Dispute Entry
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Structured in-person intake with Zod validation, merchant clarity lookup, and document
            attachment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/email-queue')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-300 shadow-xs transition-colors"
        >
          <Mail className="w-3.5 h-3.5 text-blue-800" />
          Open Email Queue
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
      </div>

      <form
        onSubmit={handleSubmitForm}
        className="rounded-xl border border-slate-200/90 bg-white p-6 space-y-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Dispute Details
          </span>
          <button
            type="button"
            onClick={handleFillSynthetic}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-medium"
          >
            <Sparkles className="w-3.5 h-3.5" /> Fill with synthetic data
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            Customer (Tokenised Card)
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            >
              {customers.slice(0, 20).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.network} {c.maskedPan})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Merchant (Clarity Directory)
            <select
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            >
              {merchants.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.tradingName} — {m.rawDescriptor} ({m.city})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            Amount (₹)
            <input
              type="number"
              value={amountInr}
              onChange={(e) => setAmountInr(e.target.value)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
              required
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Transaction Date
            <input
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
              required
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DisputeCategory)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            >
              <option value="UNRECOGNISED">Unrecognised</option>
              <option value="FRAUD_UNAUTHORISED">Fraud / Unauthorised</option>
              <option value="DUPLICATE_CHARGE">Duplicate Charge</option>
              <option value="GOODS_NOT_RECEIVED">Goods Not Received</option>
              <option value="DEFECTIVE_OR_NOT_AS_DESCRIBED">Defective / Not as Described</option>
              <option value="SUBSCRIPTION_CANCELLED">Cancelled Subscription</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            Card in possession?
            <select
              value={cardInPossession}
              onChange={(e) => setCardInPossession(e.target.value as CardPossession)}
              className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            >
              <option value="YES">Yes</option>
              <option value="NO">No</option>
              <option value="NOT_SURE">Not sure</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 pt-5">
            <input
              type="checkbox"
              checked={contactedMerchant}
              onChange={(e) => setContactedMerchant(e.target.checked)}
              className="rounded border-slate-300 text-blue-800"
            />
            Customer already contacted merchant
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-700">
          Customer Statement / Reason
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe why the customer is disputing this transaction..."
            className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            required
          />
        </label>

        <label className="block text-xs font-medium text-slate-700">
          Branch Officer Note
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional KYC / in-person note..."
            className="mt-1 w-full rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
          />
        </label>

        <div className="space-y-2 pt-1">
          <div className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-blue-800" /> Attach Supporting Document (Synthetic)
          </div>
          <div className="flex flex-wrap gap-2">
            {(['RECEIPT', 'STATEMENT', 'DELIVERY_PROOF', 'EMAIL_THREAD'] as EvidenceType[]).map(
              (t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleAddSyntheticDoc(t)}
                  className="px-2.5 py-1.5 rounded-md bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 border border-slate-300 transition-colors"
                >
                  + {t.replace(/_/g, ' ')}
                </button>
              )
            )}
          </div>
          {evidence.length > 0 && (
            <div className="text-xs font-medium text-emerald-700">
              Attached: {evidence.map((e) => e.name).join(', ')}
            </div>
          )}
        </div>

        {intakeStatus && (
          <div
            className={`rounded-lg border p-3.5 text-xs space-y-2 ${
              intakeStatus.type === 'BLOCKED'
                ? 'border-red-200 bg-red-50 text-red-900'
                : intakeStatus.type === 'AWAITING_INFO'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {intakeStatus.type === 'BLOCKED' ? (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              {intakeStatus.message}
            </div>
            {intakeStatus.type === 'AWAITING_INFO' && (
              <button
                type="button"
                onClick={handleSendMissingInfoTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-xs font-semibold text-white"
              >
                <Send className="w-3.5 h-3.5" /> Generate Missing-Info Communication Preview
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-sm font-semibold text-white transition-colors"
        >
          Raise Structured Dispute
        </button>
      </form>
    </div>
  );
};
