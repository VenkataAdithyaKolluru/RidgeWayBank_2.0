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
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { IntakeSchema } from '../../services/disputeService';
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
    raiseDispute,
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

  const handleOpenClarity = (tx: Transaction) => {
    setClarityTx(tx);
    setBannerMsg(null);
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
    <div className="max-w-md mx-auto space-y-4 pb-8">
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
        <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-3 shadow-md">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
            Merchant Clarity Gate
          </div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-blue-800" />
                {clarityTx.merchantName}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Statement descriptor: <span className="font-mono">{clarityTx.rawDescriptor}</span>
              </div>
            </div>
            <div className="text-base font-bold text-slate-900 tabular-nums">
              ₹{clarityTx.amountInr.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs text-slate-700">
            <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-1 rounded-md">
              <MapPin className="w-3 h-3 text-blue-800" /> {clarityTx.merchantCity}
            </span>
            <span className="bg-slate-100 px-2 py-1 rounded-md">{clarityTx.merchantCategory}</span>
            <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-1 rounded-md">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />{' '}
              {clarityTx.authMethod.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 pt-1">
            <button
              type="button"
              onClick={handleRecogniseNow}
              className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white"
            >
              I recognise this now
            </button>
            <button
              type="button"
              onClick={handleContinueDispute}
              className="w-full py-2.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-300"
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
              <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  {tx.transactionDate.slice(0, 10)} • {tx.maskedPan}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenClarity(tx)}
                  className="text-xs font-semibold text-blue-800 hover:text-blue-900"
                >
                  I don&apos;t recognise this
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
