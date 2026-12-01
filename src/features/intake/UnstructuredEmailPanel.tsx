import React, { useState } from 'react';
import {
  Bot,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  FilePlus2,
  Send,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { IntakeSchema, renderLockedTemplate } from '../../services/disputeService';
import { getMissingEvidence } from '../../domain/stateMachine';
import { ADVERSARIAL_EMAIL_SAMPLES } from '../../data/seed';
import { InlineAgentStatus } from '../../components/InlineAgentStatus';
import type { CardPossession, DisputeCategory, EvidenceType } from '../../domain/types';

export const UnstructuredEmailPanel: React.FC = () => {
  const {
    customers,
    merchants,
    agents,
    rules,
    settings,
    templates,
    agentRuns,
    currentUser,
    raiseDispute,
    transitionDisputeState,
    upsertAgentRun,
  } = useAppStore();

  const [expanded, setExpanded] = useState(false);
  const [rawEmail, setRawEmail] = useState(
    'Hi Ridgeway team, I see a Rs 8,400 debit at UrbanBazaar Electronics yesterday on my card ending 4421. I did not authorise this online purchase. Please help!'
  );
  const [running, setRunning] = useState(false);
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [blockMessage, setBlockMessage] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [merchantId, setMerchantId] = useState(merchants[0]?.id ?? '');
  const [amountInr, setAmountInr] = useState('8400');
  const transactionDate = settings.simulatedNowIso.slice(0, 10);
  const [category, setCategory] = useState<DisputeCategory>('UNRECOGNISED');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [reason, setReason] = useState('Unrecognised online transaction');
  const [evidence, setEvidence] = useState<EvidenceType[]>(['RECEIPT']);
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);

  const lastRun = lastRunId ? agentRuns.find((r) => r.id === lastRunId) : undefined;

  const handleRunIntake = async () => {
    setRunning(true);
    setBlockMessage(null);
    setCreatedNotice(null);

    const intakeAgent = agents.find((a) => a.id === 'intake_agent');
    if (!intakeAgent) {
      setRunning(false);
      return;
    }

    const run = await agentRunner.runAgent({
      agent: intakeAgent,
      rawText: rawEmail,
      rules,
      settings,
      callbacks: { onUpdate: upsertAgentRun },
    });
    setLastRunId(run.id);

    if (run.status === 'FAILED') {
      setBlockMessage(run.reasoningSummary || 'Blocked by Guardrail Agent');
      setRunning(false);
      return;
    }

    if (run.outputs?.extractedAmountInr) {
      setAmountInr(String(run.outputs.extractedAmountInr));
    }
    if (run.outputs?.suggestedCategory) {
      setCategory(run.outputs.suggestedCategory as DisputeCategory);
    }
    if (run.outputs?.suggestedReason) {
      setReason(String(run.outputs.suggestedReason));
    }
    setCardInPossession(
      rawEmail.toLowerCase().includes('not in possession') ||
        rawEmail.toLowerCase().includes('misplaced')
        ? 'NO'
        : 'YES'
    );
    const matchedMerch = merchants.find((m) =>
      rawEmail.toLowerCase().includes(m.tradingName.toLowerCase())
    );
    if (matchedMerch) setMerchantId(matchedMerch.id);

    setRunning(false);
  };

  const handleCreateDispute = (sendMissingInfo: boolean) => {
    setBlockMessage(null);
    setCreatedNotice(null);

    const parsed = IntakeSchema.safeParse({
      amountInr: Number(amountInr),
      transactionDate,
      merchantId,
      unrecognisedReason: reason,
      cardInPossession,
      contactedMerchant: false,
      category,
    });
    if (!parsed.success) {
      setBlockMessage(parsed.error.issues[0]?.message ?? 'Validation failed');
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
      intakeChannel: 'EMAIL',
      emailSubject: 'Ad-hoc Unstructured Email Intake',
      emailBody: rawEmail,
      evidence: evidence.map((evType, i) => ({
        id: `ev_unstr_${Date.now()}_${i}`,
        type: evType,
        name: `${evType.toLowerCase()}.pdf`,
        uploadedAt: settings.simulatedNowIso,
        uploadedBy: currentUser?.name ?? 'Branch Staff',
        previewText: 'Attached during unstructured email intake',
        verified: true,
      })),
    });

    transitionDisputeState(created.id, 'CATEGORISED', 'Branch Staff processed unstructured email');

    if (sendMissingInfo) {
      const missing = getMissingEvidence(created);
      transitionDisputeState(
        created.id,
        'AWAITING_CUSTOMER_INFO',
        `Missing mandatory evidence: ${missing.join(', ') || 'Supporting receipt'}`
      );
      const tpl = templates.find((t) => t.category === 'MISSING_INFO');
      const cust = customers.find((c) => c.id === customerId);
      const merch = merchants.find((m) => m.id === merchantId);
      if (tpl && cust && merch) {
        renderLockedTemplate(tpl, {
          dispute_id: created.id,
          customer_name: cust.name,
          disputed_amount_inr: amountInr,
          merchant_name: merch.tradingName,
          network: cust.network,
          missing_items: (missing.length > 0 ? missing : ['RECEIPT']).join(', '),
        });
      }
      setCreatedNotice(
        `Created ${created.caseRef} and moved to AWAITING_CUSTOMER_INFO with locked checklist template.`
      );
    } else {
      setCreatedNotice(`Created ${created.caseRef} from unstructured email intake.`);
    }
  };

  const toggleEvidence = (ev: EvidenceType) => {
    setEvidence((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/80 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Unstructured Email Intake &amp; Guardrail Runner
            </h2>
            <p className="text-xs text-slate-500">
              Paste ad-hoc customer emails or test adversarial PCI/prompt-injection samples through Guardrail + Intake Agent + Critic.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
          {expanded ? 'Hide Composer' : 'Open Composer'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Raw Unstructured Email Body
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ADVERSARIAL_EMAIL_SAMPLES.map((sample, idx) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setRawEmail(sample.body);
                      setBlockMessage(null);
                      setCreatedNotice(null);
                    }}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
                    title={sample.subject}
                  >
                    Adversarial #{idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={5}
              value={rawEmail}
              onChange={(e) => setRawEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 outline-none"
              placeholder="Paste raw customer email..."
            />

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleRunIntake}
                disabled={running || !rawEmail.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 text-white text-xs font-semibold hover:bg-blue-900 disabled:opacity-50 transition-colors shadow-sm"
              >
                <Bot className="w-4 h-4" />
                {running ? 'Running Guardrail & Intake...' : 'Run Guardrail + Intake Agent'}
              </button>
              {lastRun && <InlineAgentStatus run={lastRun} />}
            </div>

            {blockMessage && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-800">
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Guardrail / Validation Notice</div>
                  <div className="mt-0.5">{blockMessage}</div>
                </div>
              </div>
            )}

            {createdNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>{createdNotice}</div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 bg-slate-50/70 rounded-xl border border-slate-200/80 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Extracted Structured Complaint (Human Review)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Customer</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.network})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Merchant</label>
                <select
                  value={merchantId}
                  onChange={(e) => setMerchantId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  {merchants.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.tradingName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Amount (INR)</label>
                <input
                  type="number"
                  value={amountInr}
                  onChange={(e) => setAmountInr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DisputeCategory)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="UNRECOGNISED">UNRECOGNISED</option>
                  <option value="FRAUD_UNAUTHORISED">FRAUD_UNAUTHORISED</option>
                  <option value="DUPLICATE_CHARGE">DUPLICATE_CHARGE</option>
                  <option value="GOODS_NOT_RECEIVED">GOODS_NOT_RECEIVED</option>
                  <option value="DEFECTIVE_OR_NOT_AS_DESCRIBED">DEFECTIVE_OR_NOT_AS_DESCRIBED</option>
                  <option value="SUBSCRIPTION_CANCELLED">SUBSCRIPTION_CANCELLED</option>
                  <option value="ATM_OR_CASH_DISPENSE">ATM_OR_CASH_DISPENSE</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason Summary</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Evidence Attached</label>
              <div className="flex flex-wrap gap-1.5">
                {(['RECEIPT', 'STATEMENT', 'DELIVERY_PROOF', 'EMAIL_THREAD', 'CARD_BLOCK_CONFIRMATION'] as EvidenceType[]).map((ev) => (
                  <button
                    key={ev}
                    type="button"
                    onClick={() => toggleEvidence(ev)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      evidence.includes(ev)
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    {ev.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCreateDispute(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Raise Dispute
              </button>
              <button
                type="button"
                onClick={() => handleCreateDispute(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Raise &amp; Generate Missing-Info Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
