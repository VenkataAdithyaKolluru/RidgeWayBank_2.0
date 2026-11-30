import React, { useState } from 'react';
import {
  MapPin,
  ShoppingBag,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Upload,
  CheckCircle2,
  Ban,
  Building2,
  Clock,
  CreditCard,
  Hash,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { IntakeSchema } from '../../services/disputeService';
import { agentRunner } from '../../services/agentRunner';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import type {
  CardPossession,
  DisputeCategory,
  EvidenceItem,
  EvidenceType,
  Transaction,
} from '../../domain/types';

export const CustomerPortalPage: React.FC = () => {
  const {
    currentUser,
    transactions,
    disputes,
    merchants,
    deflectByMerchantClarity,
    attachClarityPacket,
    respondToClarityPacket,
    attachEvidenceToDispute,
    raiseDispute,
    agents,
    rules,
    upsertAgentRun,
    settings,
  } = useAppStore();

  const customerId = currentUser?.customerId ?? 'cust_001';
  const myTransactions = transactions.filter((t) => t.customerId === customerId).slice(0, 8);
  const myDisputes = disputes.filter((d) => d.customerId === customerId);

  const [clarityTx, setClarityTx] = useState<Transaction | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'TX' | 'DISPUTES'>('TX');

  // Form state
  const [selectedMerchantId, setSelectedMerchantId] = useState(merchants[0]?.id ?? 'm_01');
  const [amountInr, setAmountInr] = useState('2450');
  const [transactionDate, setTransactionDate] = useState('2026-11-26');
  const [category, setCategory] = useState<DisputeCategory>('UNRECOGNISED');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [contactedMerchant, setContactedMerchant] = useState(false);
  const [unrecognisedReason, setUnrecognisedReason] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | undefined>(undefined);
  const [uploadedEvidence, setUploadedEvidence] = useState<EvidenceItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const [raisingForTx, setRaisingForTx] = useState<string | null>(null);

  const handleOpenClarity = async (tx: Transaction) => {
    setRaisingForTx(tx.id);
    setBannerMsg(null);
    try {
      const created = raiseDispute({
        customerId,
        transactionId: tx.id,
        merchantId: tx.merchantId,
        amountInr: tx.amountInr,
        transactionDate: tx.transactionDate,
        category: 'UNRECOGNISED',
        cardInPossession: 'YES',
        contactedMerchant: false,
        unrecognisedReason: `Customer flagged unrecognised charge (${tx.rawDescriptor})`,
        intakeChannel: 'CUSTOMER_APP',
      });

      const clarityAgent = agents.find((a) => a.id === 'merchant_clarity_agent');
      let runId: string | undefined;
      if (clarityAgent) {
        const run = await agentRunner.runAgent({
          agent: clarityAgent,
          dispute: created,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        runId = run.id;
      }

      const txTimeIst = `${new Date(tx.transactionDate).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })} IST`;

      attachClarityPacket(created.id, {
        sentAt: settings.simulatedNowIso,
        agentRunId: runId,
        brandName: tx.merchantBrandName ?? tx.merchantName,
        registeredName: tx.merchantRegisteredName ?? `${tx.merchantName} Commerce Pvt. Ltd.`,
        rawDescriptor: tx.rawDescriptor,
        address: tx.merchantAddress ?? `${tx.merchantCity}, India`,
        mcc: tx.mcc ?? '5999',
        terminalId: tx.terminalId ?? 'TID-ONLINE',
        paymentChannel: tx.paymentChannel ?? tx.authMethod.replace(/_/g, ' '),
        transactionDateIst: txTimeIst,
        customerDecision: 'PENDING',
      });

      setActiveTab('DISPUTES');
      setBannerMsg(
        `Dispute ${created.caseRef} raised. Merchant Clarity Agent automatically sent full merchant verification details below for your approval or rejection.`
      );
    } finally {
      setRaisingForTx(null);
    }
  };

  const handleRecogniseNow = () => {
    if (!clarityTx) return;
    deflectByMerchantClarity(clarityTx);
    setBannerMsg(
      `Thanks! "${clarityTx.merchantName}" (${clarityTx.merchantCity}) marked as recognised. No dispute needed.`
    );
    setClarityTx(null);
  };

  const handleContinueDispute = () => {
    if (!clarityTx) return;
    setSelectedTxId(clarityTx.id);
    setSelectedMerchantId(clarityTx.merchantId);
    setAmountInr(String(clarityTx.amountInr));
    setTransactionDate(clarityTx.transactionDate.slice(0, 10));
    setClarityTx(null);
    setIntakeOpen(true);
  };

  const handleFillSynthetic = () => {
    const sampleTx = myTransactions[0];
    if (sampleTx) {
      setSelectedTxId(sampleTx.id);
      setSelectedMerchantId(sampleTx.merchantId);
      setAmountInr(String(sampleTx.amountInr));
      setTransactionDate(sampleTx.transactionDate.slice(0, 10));
    } else {
      setAmountInr('3850');
      setTransactionDate('2026-11-25');
    }
    setCategory('GOODS_NOT_RECEIVED');
    setCardInPossession('YES');
    setContactedMerchant(true);
    setUnrecognisedReason('Order was never delivered and merchant stopped responding to emails.');
    setFormError(null);
  };

  const handleAttachSyntheticDoc = (type: EvidenceType) => {
    const doc: EvidenceItem = {
      id: `ev_cust_${Date.now()}`,
      type,
      name: `${type.toLowerCase()}_synthetic.pdf`,
      uploadedAt: settings.simulatedNowIso,
      uploadedBy: customerId,
      previewText: `Synthetic ${type} uploaded by customer (${currentUser?.name}).`,
      verified: true,
    };
    setUploadedEvidence((prev) => [...prev, doc]);
  };

  const handleSubmitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = IntakeSchema.safeParse({
      amountInr: Number(amountInr),
      transactionDate,
      merchantId: selectedMerchantId,
      unrecognisedReason,
      cardInPossession,
      contactedMerchant,
      category,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }
    const created = raiseDispute({
      customerId,
      transactionId: selectedTxId,
      merchantId: parsed.data.merchantId,
      amountInr: parsed.data.amountInr,
      transactionDate: new Date(parsed.data.transactionDate).toISOString(),
      category: parsed.data.category,
      cardInPossession: parsed.data.cardInPossession,
      contactedMerchant: parsed.data.contactedMerchant,
      unrecognisedReason: parsed.data.unrecognisedReason,
      intakeChannel: 'CUSTOMER_APP',
      evidence: uploadedEvidence,
    });
    setIntakeOpen(false);
    setUploadedEvidence([]);
    setUnrecognisedReason('');
    setFormError(null);
    setActiveTab('DISPUTES');
    setBannerMsg(`Dispute ${created.caseRef} raised! Track provisional credit & timeline below.`);
  };

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-8">
      {/* Cardholder Header */}
      <div className="rounded-xl bg-gradient-to-r from-slate-900 to-blue-950 text-white p-4 shadow-md flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold">
            Ridgeway Cardholder Portal
          </div>
          <div className="text-base font-bold mt-0.5">{currentUser?.name ?? 'Cardholder'}</div>
          <div className="text-xs text-slate-300 mt-0.5">
            {myTransactions[0]?.network ?? 'VISA'} {myTransactions[0]?.maskedPan ?? '•••• 4821'} •{' '}
            {myDisputes.length} active/past disputes
          </div>
        </div>
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
          <CreditCard className="w-5 h-5 text-blue-200" />
        </div>
      </div>

      {/* Legal & Conduct Policy Banner */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-900">
        <Ban className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold">Freeform Customer AI Chat Disabled</div>
          <div className="text-amber-800 mt-0.5">
            Freeform Customer AI Chat disabled per Legal and Conduct policy (2025 precedent). Use
            guided structured intake and live status tracking below.
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Mobile Tabs */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('TX')}
          className={`py-2 rounded-md text-xs font-semibold transition-colors ${
            activeTab === 'TX'
              ? 'bg-white text-blue-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Recent Transactions ({myTransactions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('DISPUTES')}
          className={`py-2 rounded-md text-xs font-semibold transition-colors ${
            activeTab === 'DISPUTES'
              ? 'bg-white text-blue-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          My Disputes ({myDisputes.length})
        </button>
      </div>

      {/* Merchant Clarity Gate Card */}
      {clarityTx && (
        <div className="rounded-xl border border-blue-200 bg-white p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-800 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-full">
              <Sparkles className="w-3 h-3" /> Merchant &amp; Transaction Clarity Gate
            </span>
            <span className="text-xs font-mono text-slate-500">{clarityTx.id}</span>
          </div>

          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="text-xs font-medium text-slate-500">Brand Name</div>
              <div className="text-lg font-bold text-slate-900 flex items-center gap-2 mt-0.5">
                <ShoppingBag className="w-4 h-4 text-blue-800 shrink-0" />
                {clarityTx.merchantBrandName ?? clarityTx.merchantName}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Statement descriptor:{' '}
                <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                  {clarityTx.rawDescriptor}
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-slate-500">Amount</div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                ₹{clarityTx.amountInr.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Detailed Transaction & Merchant Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-800" /> Registered Legal Name
              </div>
              <div className="font-semibold text-slate-900">
                {clarityTx.merchantRegisteredName ?? `${clarityTx.merchantName} Commerce Pvt. Ltd.`}
              </div>
              <div className="text-slate-500">
                {clarityTx.merchantCategory} • MCC {clarityTx.mcc ?? '5999'}
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-800" /> Date &amp; Time (IST)
              </div>
              <div className="font-semibold text-slate-900 tabular-nums">
                {new Date(clarityTx.transactionDate).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                IST
              </div>
              <div className="text-slate-500">
                {clarityTx.network} {clarityTx.maskedPan}
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-800" /> Merchant Address
              </div>
              <div className="font-medium text-slate-800">
                {clarityTx.merchantAddress ?? `${clarityTx.merchantCity}, India`}
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Auth &amp; Terminal
              </div>
              <div className="font-semibold text-slate-900">
                {clarityTx.paymentChannel ?? clarityTx.authMethod.replace(/_/g, ' ')}
              </div>
              <div className="text-slate-500 font-mono flex items-center gap-1">
                <Hash className="w-3 h-3" /> {clarityTx.terminalId ?? 'TID-ONLINE'} •{' '}
                {clarityTx.authMethod.replace(/_/g, ' ')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleRecogniseNow}
              className="w-full py-2.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white transition-colors shadow-xs"
            >
              I recognise this now
            </button>
            <button
              type="button"
              onClick={handleContinueDispute}
              className="w-full py-2.5 px-3 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-300 transition-colors"
            >
              Still don&apos;t recognise, raise dispute
            </button>
          </div>
        </div>
      )}

      {/* Guided Structured Intake Form */}
      {intakeOpen && (
        <form
          onSubmit={handleSubmitDispute}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Guided Dispute Intake</h2>
            <button
              type="button"
              onClick={handleFillSynthetic}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-xs font-medium"
            >
              <Sparkles className="w-3 h-3" /> Fill with synthetic data
            </button>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Merchant
            <select
              value={selectedMerchantId}
              onChange={(e) => setSelectedMerchantId(e.target.value)}
              className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
            >
              {merchants.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.tradingName} ({m.city})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-slate-700">
              Disputed Amount (₹)
              <input
                type="number"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                required
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Transaction Date
              <input
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                required
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Dispute Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DisputeCategory)}
              className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
            >
              <option value="UNRECOGNISED">Unrecognised Charge</option>
              <option value="FRAUD_UNAUTHORISED">Unauthorised / Fraud</option>
              <option value="DUPLICATE_CHARGE">Duplicate Charge</option>
              <option value="GOODS_NOT_RECEIVED">Goods / Services Not Received</option>
              <option value="DEFECTIVE_OR_NOT_AS_DESCRIBED">Defective / Not as Described</option>
              <option value="SUBSCRIPTION_CANCELLED">Cancelled Subscription</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-slate-700">
              Card still in possession?
              <select
                value={cardInPossession}
                onChange={(e) => setCardInPossession(e.target.value as CardPossession)}
                className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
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
                className="rounded border-slate-300"
              />
              Contacted merchant?
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Why do you dispute / not recognise this charge?
            <textarea
              rows={2}
              value={unrecognisedReason}
              onChange={(e) => setUnrecognisedReason(e.target.value)}
              className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
              placeholder="Describe briefly..."
              required
            />
          </label>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-blue-800" /> Optional Evidence (Use synthetic
              document)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['RECEIPT', 'STATEMENT', 'DELIVERY_PROOF'] as EvidenceType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleAttachSyntheticDoc(t)}
                  className="px-2 py-1 rounded bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 border border-slate-300"
                >
                  + {t.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            {uploadedEvidence.length > 0 && (
              <div className="text-[11px] font-medium text-emerald-700">
                Attached: {uploadedEvidence.map((e) => e.name).join(', ')}
              </div>
            )}
          </div>

          {formError && (
            <div className="text-xs text-red-600 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> {formError}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
            >
              Submit Guided Dispute
            </button>
            <button
              type="button"
              onClick={() => setIntakeOpen(false)}
              className="px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {activeTab === 'TX' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Card Transactions</h2>
            <button
              type="button"
              onClick={() => setIntakeOpen(true)}
              className="text-xs text-blue-800 hover:text-blue-900 font-semibold"
            >
              + Raise New Dispute
            </button>
          </div>
          {myTransactions.map((tx) => (
            <div
              key={tx.id}
              className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{tx.merchantName}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-blue-800" /> {tx.merchantCity}
                    </span>
                    <span>•</span>
                    <span>{tx.merchantCategory}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900 tabular-nums">
                    ₹{tx.amountInr.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {tx.authMethod.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {new Date(tx.transactionDate).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'Asia/Kolkata',
                  })}{' '}
                  IST • {tx.maskedPan}
                </span>
                <button
                  type="button"
                  disabled={raisingForTx === tx.id}
                  onClick={() => handleOpenClarity(tx)}
                  className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-xs font-semibold text-blue-800 transition-colors"
                >
                  {raisingForTx === tx.id ? 'Raising & Checking...' : "I don't recognise this"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'DISPUTES' && (
        <div className="space-y-3">
          {myDisputes.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white text-center py-8 text-xs text-slate-500">
              No disputes raised yet. Select a transaction to raise a dispute.
            </div>
          ) : (
            myDisputes.map((d) => (
              <div
                key={d.id}
                className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{d.caseRef}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {d.merchantName} • ₹{d.amountInr.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <StatusBadge state={d.state} />
                </div>

                {d.clarityPacket && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-800">
                        <Sparkles className="w-3.5 h-3.5" /> Merchant Clarity Agent Verification
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          d.clarityPacket.customerDecision === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : d.clarityPacket.customerDecision === 'APPROVED_RECOGNISED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {d.clarityPacket.customerDecision.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-500">
                          Brand &amp; Registered Name
                        </div>
                        <div className="font-bold text-slate-900 mt-0.5">
                          {d.clarityPacket.brandName}
                        </div>
                        <div className="text-slate-600">{d.clarityPacket.registeredName}</div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Descriptor: {d.clarityPacket.rawDescriptor}
                        </div>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-500">
                          Time, Address &amp; Channel
                        </div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {d.clarityPacket.transactionDateIst}
                        </div>
                        <div className="text-slate-600">{d.clarityPacket.address}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {d.clarityPacket.paymentChannel} • MCC {d.clarityPacket.mcc} •{' '}
                          {d.clarityPacket.terminalId}
                        </div>
                      </div>
                    </div>

                    {d.clarityPacket.customerDecision === 'PENDING' && (
                      <div className="space-y-2.5">
                        {d.requiredEvidence.some(
                          (req) => !d.evidence.some((e) => e.type === req)
                        ) && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="text-amber-900">
                              <span className="font-semibold">Documentation Needed:</span>{' '}
                              {d.requiredEvidence
                                .filter((req) => !d.evidence.some((e) => e.type === req))
                                .join(', ')}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const missingType =
                                  d.requiredEvidence.find(
                                    (req) => !d.evidence.some((e) => e.type === req)
                                  ) ?? 'RECEIPT';
                                attachEvidenceToDispute(d.id, {
                                  id: `ev_cust_notif_${Date.now()}`,
                                  type: missingType,
                                  name: `synthetic_${missingType.toLowerCase()}.pdf`,
                                  uploadedAt: settings.simulatedNowIso,
                                  uploadedBy: currentUser?.name ?? 'Customer',
                                  previewText: `Synthetic ${missingType} uploaded via Customer Clarity Notification`,
                                  verified: true,
                                });
                                setBannerMsg(
                                  `Uploaded synthetic ${missingType} document for ${d.caseRef}.`
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold"
                            >
                              <Upload className="w-3 h-3" /> Upload Synthetic Document
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              respondToClarityPacket(d.id, 'APPROVED_RECOGNISED');
                              setBannerMsg(
                                `Payment at ${d.clarityPacket!.brandName} approved as recognised. ${d.caseRef} closed (DEFLECTED_BY_MERCHANT_CLARITY).`
                              );
                            }}
                            className="py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white"
                          >
                            I Recognise &amp; Approve Payment
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              respondToClarityPacket(d.id, 'REJECTED_DISPUTED');
                              setBannerMsg(
                                `Dispute ${d.caseRef} confirmed and moved forward to Auto-Intake & Dispute Analyst.`
                              );
                            }}
                            className="py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                          >
                            I Reject — Move Dispute Forward
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="tabular-nums">
                    Follow-ups logged: {d.repeatContactCount ?? 0}
                  </span>
                  {d.state !== 'CLOSED' && d.state !== 'DEFLECTED_BY_MERCHANT_CLARITY' && (
                    <button
                      type="button"
                      onClick={() =>
                        useAppStore
                          .getState()
                          .logRepeatContact(d.id, 'PORTAL', 'Customer requested status update')
                      }
                      className="text-blue-800 hover:text-blue-900 font-semibold"
                    >
                      Request Status Update
                    </button>
                  )}
                </div>
                <DisputeTimeline dispute={d} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
