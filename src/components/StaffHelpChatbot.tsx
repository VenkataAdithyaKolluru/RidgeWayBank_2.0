import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X, Send, Sparkles, ArrowRight } from 'lucide-react';
import { useAppStore } from '../state/useAppStore';

const CopilotLogo: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#copilotGrad)" />
    <path
      d="M8.5 11.5C8.5 9.84 9.84 8.5 11.5 8.5H12.5C14.16 8.5 15.5 9.84 15.5 11.5V13C15.5 14.66 14.16 16 12.5 16H11.5C9.84 16 8.5 14.66 8.5 13V11.5Z"
      stroke="white"
      strokeWidth="1.6"
    />
    <circle cx="10.7" cy="12.2" r="0.9" fill="white" />
    <circle cx="13.3" cy="12.2" r="0.9" fill="white" />
    <path d="M12 5.5V7.5M18 6.5L16.8 7.7M6 6.5L7.2 7.7" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
    <defs>
      <linearGradient id="copilotGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#7C3AED" />
        <stop offset="1" stopColor="#5B21B6" />
      </linearGradient>
    </defs>
  </svg>
);

interface ChatMsg {
  id: string;
  sender: 'USER' | 'AGENT';
  text: string;
  actionLabel?: string;
  actionRoute?: string;
}

const ROUTE_GUIDANCE: Record<string, { title: string; summary: string; nextRoute?: string; nextLabel?: string }> = {
  '/home': {
    title: 'Operations SLA Command Home',
    summary:
      'Use the Recommended Next Case picker to tackle the highest-urgency case first. Filter Urgent Network Deadlines (17:00 IST) or RBI Breach Watchlist (T+8/T+10 PC, T+75/T+90 Res), or test +24h/+72h clock shifts.',
    nextRoute: '/queue',
    nextLabel: 'Open Disputes Queue',
  },
  '/intake': {
    title: 'Branch Manual Entry',
    summary:
      'Enter walk-in disputes directly. For incoming emails or customer clarity verifications, switch to Email & Clarity Queue.',
    nextRoute: '/email-queue',
    nextLabel: 'Go to Email & Clarity Queue',
  },
  '/email-queue': {
    title: 'Branch Email & Customer Clarity Hub',
    summary:
      'Incoming emails & unstructured complaints auto-run Guardrail (Luhn PAN + injection block), Intake Agent, and Critic. High-confidence (>=90%) cases can be Final Approved in one click; <90% cases go to Needs Review; missing proofs auto-send the locked checklist. You can also monitor Customer Clarity Agent verifications here.',
    nextRoute: '/queue',
    nextLabel: 'Open Disputes Queue',
  },
  '/queue': {
    title: 'Structured Disputes Queue',
    summary:
      'Follow the Critic-orchestrated pipeline: 1. Clarity & Intake -> 2. Evidence & Backend Tx Check -> 3. Reason Code & Critic (>90% auto-batch eligible -> Daily Batch Exporter; gated reason codes -> Stage-4 Ops Governance Approver; <=90% -> Dispute Operator Review Queue).',
    nextRoute: '/batch',
    nextLabel: 'Open Daily Batch Exporter',
  },
  '/batch': {
    title: 'Daily Network Batch Exporter (17:00 IST)',
    summary:
      'Select a card network card, stage READY_TO_FILE disputes into QUEUED_FOR_DAILY_BATCH, preview the CSV manifest, and run Simulated Export & File before 17:00 IST.',
    nextRoute: '/home',
    nextLabel: 'Back to Operations Home',
  },
  '/dashboard': {
    title: 'Executive Business & Agentic Dashboard',
    summary:
      'Live-computed KPIs, weekly decreasing SLA/missed-cutoff trends, Network Deadline Hit Map, and Agentic Automation overview. Open Live Architecture to see the end-to-end visual topology.',
    nextRoute: '/architecture',
    nextLabel: 'Open Live Architecture',
  },
  '/architecture': {
    title: 'Live System Architecture & Workflow Map',
    summary:
      'Interactive graphical view of all roles, agents, guardrails, and live case counts flowing from Customer Portal through Batch Export.',
    nextRoute: '/dashboard',
    nextLabel: 'Back to Business Dashboard',
  },
  '/governance': {
    title: 'Governance & Conduct Oversight',
    summary:
      'Monitors RBI T+10/T+90 breaches, maker-checker approvals, Critic groundedness, PAN redactions, and locked templates.',
    nextRoute: '/compliance',
    nextLabel: 'Manage Locked Templates',
  },
  '/compliance': {
    title: 'Locked Compliance Templates',
    summary:
      'Edit and approve Zod-validated templates. Freeform customer AI chat remains strictly disabled per 2025 Conduct Policy.',
  },
  '/fraud': {
    title: 'Fraud Handoff (Read-Only)',
    summary:
      'Shows disputes routed to FRAUD_HANDOFF in read-only mode pending external Fraud Risk acknowledgement.',
  },
  '/backtest': {
    title: '60-Case Synthetic Rule-Alignment Backtest',
    summary:
      'Compare deterministic reason-code suggestions against the 60 seeded cases and ~78% synthetic human baseline.',
  },
  '/admin': {
    title: 'Admin Command Center',
    summary:
      'Manage Agent Registry, Prompt Studio, Primary/Fallback/Critic models, Cost Dashboard (52k/mo), Tracing, Rules, and MCP Connections.',
    nextRoute: '/architecture',
    nextLabel: 'View Live Architecture',
  },
};

export const StaffHelpChatbot: React.FC = () => {
  const { currentUser, disputes } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);

  const routeInfo = useMemo(
    () =>
      ROUTE_GUIDANCE[location.pathname] ?? {
        title: 'Ridgeway Staff Copilot',
        summary: 'Ask me how any stage, confidence threshold, RBI SLA, or handoff works.',
      },
    [location.pathname]
  );

  if (!currentUser || currentUser.role === 'CUSTOMER') return null;

  const answerQuestion = (q: string): ChatMsg => {
    const lower = q.toLowerCase();
    const readyCount = disputes.filter((d) => d.state === 'READY_TO_FILE').length;
    const queuedCount = disputes.filter((d) => d.state === 'QUEUED_FOR_DAILY_BATCH').length;
    const awaitingCount = disputes.filter((d) => d.state === 'AWAITING_CUSTOMER_INFO').length;

    if (lower.includes('confidence') || lower.includes('90') || lower.includes('critic')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: 'Confidence Routing: When Agent + Critic confidence is >= 90%, the UI surfaces a fast Review & Approve path. When confidence is < 90%, it flags Manual Check Required so staff inspect reason codes, evidence, or overrides before approval.',
      };
    }
    if (lower.includes('rbi') || lower.includes('sla') || lower.includes('17:00') || lower.includes('deadline')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: 'Dual-Clock SLA: (1) Network Clock cuts off at 17:00 IST (rolling weekends/holidays forward) with 72h Amber & 24h Red alerts. (2) RBI Clock tracks T+10 business days for Provisional Credit (T+8 watchlist) and T+90 calendar days for final resolution (T+75 watchlist).',
        actionLabel: 'Go to Operations Home',
        actionRoute: '/home',
      };
    }
    if (lower.includes('batch') || lower.includes('csv') || lower.includes('file')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: `Batching Flow: Currently ${readyCount} disputes are READY_TO_FILE and ${queuedCount} are QUEUED_FOR_DAILY_BATCH. Ops Supervisors stage ready disputes and export per-network CSVs before 17:00 IST.`,
        actionLabel: 'Open Batch Exporter',
        actionRoute: '/batch',
      };
    }
    if (lower.includes('customer') || lower.includes('clarity') || lower.includes('email') || lower.includes('proof')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: `Customer Clarity & Email Intake: When a customer raises an unrecognised dispute, the Clarity Agent sends full merchant details (legal name, brand, address, IST time, MCC) for approval/rejection. Incomplete emails auto-send the locked checklist (${awaitingCount} currently awaiting info).`,
      };
    }
    if (lower.includes('maker') || lower.includes('supervisor') || lower.includes('approve')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: 'Maker-Checker & Governance Approval: Auto-batch eligible disputes with >90% Critic score go straight to Daily Batch Exporter. Gated reason codes (>90%), manual overrides, low confidence, or RBI watchlist cases go to Stage-4 Ops Governance Approver (and preparedByUserId !== approvedByUserId is enforced).',
      };
    }
    if (lower.includes('stuck') || lower.includes('next') || lower.includes('what should i do') || lower.includes('how')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: `Here is your live next step on ${routeInfo.title}: ${routeInfo.summary} Right now there are ${readyCount} READY_TO_FILE, ${queuedCount} QUEUED_FOR_DAILY_BATCH, and ${awaitingCount} AWAITING_CUSTOMER_INFO cases.`,
        actionLabel: routeInfo.nextLabel,
        actionRoute: routeInfo.nextRoute,
      };
    }
    if (lower.includes('fraud') || lower.includes('risk') || lower.includes('block')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: 'Fraud & Guardrail Handling: Fraud Risk inspects FRAUD_HANDOFF cases and Guardrail-blocked emails on /fraud, using the Fraud Trade-Off Agent to Prepare Fraud Handoff or Clear & Return to Dispute Queue.',
      };
    }
    if (lower.includes('admin') || lower.includes('health') || lower.includes('backtest') || lower.includes('model')) {
      return {
        id: `m_${Date.now()}`,
        sender: 'AGENT',
        text: 'Admin Governance: Administrators monitor Agent Fleet Health, Human Approval Rates, Critic Pass Rates, Model Fallback, Tracing, and the exclusive 60-Case Backtest Runner.',
      };
    }
    return {
      id: `m_${Date.now()}`,
      sender: 'AGENT',
      text: `[${routeInfo.title}] ${routeInfo.summary} (Live: ${disputes.length} total disputes, ${readyCount} ready to file, ${queuedCount} queued).`,
      actionLabel: routeInfo.nextLabel,
      actionRoute: routeInfo.nextRoute,
    };
  };

  const handleSend = (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q) return;
    const userMsg: ChatMsg = { id: `u_${Date.now()}`, sender: 'USER', text: q };
    const botMsg = answerQuestion(q);
    setMessages((prev) => [...prev, userMsg, botMsg]);
    if (!textToSend) setInput('');
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 no-print">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 pl-2.5 pr-4 py-2 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] hover:from-[#6D28D9] hover:to-[#5B21B6] text-white text-xs font-semibold shadow-lg shadow-[#7C3AED]/30 transition-all"
          title="Open Staff Help Copilot"
        >
          <CopilotLogo className="w-6 h-6" />
          <span>Staff Help Copilot</span>
        </button>
      ) : (
        <div className="w-80 sm:w-96 rounded-2xl border border-[#E4DFFC] bg-white shadow-2xl overflow-hidden flex flex-col max-h-[480px]">
          <div className="bg-gradient-to-r from-[#1E1B3A] to-[#2E2656] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <CopilotLogo className="w-7 h-7 shrink-0" />
              <div>
                <div className="text-xs font-bold flex items-center gap-1.5">
                  Staff Help Copilot
                  <span className="px-1.5 py-0.5 rounded-full bg-[#7C3AED]/40 text-[#DDD6FE] text-[9px] font-semibold">
                    AI
                  </span>
                </div>
                <div className="text-[10px] text-[#C4B5FD]">
                  {currentUser.role.replace(/_/g, ' ')} • {routeInfo.title}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded hover:bg-white/10 text-slate-300"
              aria-label="Close help chatbot"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 space-y-2.5 overflow-y-auto flex-1 bg-slate-50/70 text-xs">
            <div className="rounded-xl bg-white border border-blue-100 p-3 text-slate-700 space-y-1.5">
              <div className="font-semibold text-blue-900 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                Current Screen Guide
              </div>
              <p>{routeInfo.summary}</p>
              {routeInfo.nextRoute && routeInfo.nextLabel && (
                <button
                  type="button"
                  onClick={() => navigate(routeInfo.nextRoute!)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline pt-1"
                >
                  {routeInfo.nextLabel} <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'How does confidence >=90% work?',
                'Explain RBI & 17:00 IST SLAs',
                'How does batching work?',
                'Maker-checker rules?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  className="px-2 py-1 rounded-full bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-[11px] text-slate-700"
                >
                  {q}
                </button>
              ))}
            </div>

            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl p-2.5 ${
                  m.sender === 'USER'
                    ? 'bg-blue-800 text-white ml-8'
                    : 'bg-white border border-slate-200 text-slate-800 mr-6'
                }`}
              >
                <div>{m.text}</div>
                {m.actionRoute && m.actionLabel && (
                  <button
                    type="button"
                    onClick={() => navigate(m.actionRoute!)}
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {m.actionLabel} <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about any workflow or step..."
              className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-blue-600 outline-none"
            />
            <button
              type="submit"
              className="p-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-white"
              aria-label="Send help question"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
