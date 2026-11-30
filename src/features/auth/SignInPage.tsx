import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield,
  Lock,
  UserCheck,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  Mail,
  Sparkles,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { DEMO_ACCOUNTS, useAppStore } from '../../state/useAppStore';
import { ThemeToggleButton } from '../../state/useTheme';
import { defaultRouteForRole } from '../../components/AppShell';
import type { Role } from '../../domain/types';

const SHOWCASE_PILLARS = [
  {
    id: 'clarity',
    label: 'Customer Clarity',
    icon: Sparkles,
    badge: 'Instant Deflection',
    metric: '42% fewer false disputes',
    title: 'Proactive Cardholder Recognition',
    detail:
      'When a cardholder flags an unfamiliar charge, the Clarity Agent surfaces merchant location, category, and receipt context in real time.',
  },
  {
    id: 'critic',
    label: 'Critic AI Engine',
    icon: CheckCircle2,
    badge: '>90% Groundedness',
    metric: '100% cited evidence',
    title: 'Dual-Agent Verification Gate',
    detail:
      'Every auto-intake case, evidence check, and reason code recommendation is scored by the Critic Agent before entering the analyst queue.',
  },
  {
    id: 'sla',
    label: 'RBI SLA Guard',
    icon: Clock,
    badge: '17:00 IST Cut-Off',
    metric: 'T+10 / T+90 Protected',
    title: 'Zero Statutory Breach Watchlist',
    detail:
      'Live cohort countdowns prioritize urgent network cut-offs and statutory RBI deadlines ahead of standard backlog.',
  },
] as const;

export const SignInPage: React.FC = () => {
  const { signInAsRole } = useAppStore();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState<Role>('DISPUTE_ANALYST');
  const [showCredentials, setShowCredentials] = useState(false);
  const [activePillarId, setActivePillarId] = useState<string>('clarity');

  const selectedAccount = DEMO_ACCOUNTS.find((a) => a.role === selectedRole) ?? DEMO_ACCOUNTS[0]!;
  const [username, setUsername] = useState(selectedAccount.email);
  const [password, setPassword] = useState('Ridgeway@2026');
  const [error, setError] = useState('');

  const activePillar =
    SHOWCASE_PILLARS.find((p) => p.id === activePillarId) ?? SHOWCASE_PILLARS[0];

  const handleSelectRole = (role: Role) => {
    setSelectedRole(role);
    const acc = DEMO_ACCOUNTS.find((a) => a.role === role);
    if (acc) setUsername(acc.email);
    setShowCredentials(true);
    setError('');
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || password.trim().length < 4) {
      setError('Please enter a valid username and password.');
      return;
    }
    signInAsRole(selectedRole);
    navigate(defaultRouteForRole(selectedRole));
  };

  return (
    <div className="min-h-screen bg-[#f5f7fb] dark:bg-[#070b14] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Left Branding Panel — Refined Logo, Big + Small Sentence, Interactive Showcase */}
      <div className="lg:w-5/12 relative overflow-hidden bg-gradient-to-br from-[#0b1120] via-[#111c3a] to-[#0b1120] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div
          className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-blue-600/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-16 w-72 h-72 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 space-y-7 my-auto">
          {/* Brand Logo */}
          <div className="flex items-center gap-3.5">
            <div className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-950/60 ring-1 ring-white/20">
              <Shield className="w-6 h-6 text-white" />
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-[#0b1120]" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight text-white">Ridgeway Bank</div>
              <div className="text-xs text-sky-300/90 font-medium">
                Card Disputes Command Center
              </div>
            </div>
          </div>

          {/* Big Headline + Small Sentence */}
          <div className="space-y-2.5 max-w-md">
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight leading-tight text-white">
              Resolve Card Disputes Faster with Critic-Verified AI.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Instant cardholder clarity, automated network cut-off protection, and compliant RBI
              resolution in one command center.
            </p>
          </div>

          {/* Interactive Pillar Selector + Live Preview Card */}
          <div className="space-y-3 max-w-md pt-1">
            <div className="flex flex-wrap gap-1.5">
              {SHOWCASE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                const isActive = pillar.id === activePillar.id;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    onClick={() => setActivePillarId(pillar.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-950/50 ring-1 ring-blue-400/50'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {pillar.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-white/[0.06] border border-white/15 backdrop-blur-sm p-4 space-y-2 transition-all">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  {activePillar.badge}
                </span>
                <span className="text-[11px] font-semibold text-sky-200 bg-white/10 px-2 py-0.5 rounded-md tabular-nums">
                  {activePillar.metric}
                </span>
              </div>
              <div className="text-sm font-semibold text-white">{activePillar.title}</div>
              <p className="text-xs text-slate-300 leading-relaxed">{activePillar.detail}</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-6 text-[11px] text-slate-400">
          Ridgeway Bank Operations • Synthetic Sandbox Environment
        </div>
      </div>

      {/* Right Login Interface */}
      <div className="flex-1 flex flex-col justify-center items-center p-6 lg:p-10 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggleButton />
        </div>
        <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-5 animate-fade-in-up">
          {!showCredentials ? (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                  Sign In
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Select your operational role to continue.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => handleSelectRole(acc.role)}
                    className={`text-left rounded-xl border p-3 transition-all group ${
                      selectedRole === acc.role
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20'
                        : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                        {acc.role.replace(/_/g, ' ')}
                      </span>
                      <UserCheck className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 transition-colors" />
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{acc.name}</div>
                    <div className="text-[11px] text-slate-500">{acc.title}</div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowCredentials(false);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change role
                </button>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800">
                  <Lock className="w-3 h-3" />
                  {selectedAccount.title}
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                  Sign in as {selectedAccount.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter your credentials to open the {selectedRole.replace(/_/g, ' ').toLowerCase()} workspace.
                </p>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Username / Bank Email
                <div className="relative mt-1">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="user@ridgewaybank.in"
                    className="w-full rounded-lg bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                    required
                  />
                </div>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Password
                <div className="relative mt-1">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-lg bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                    required
                  />
                </div>
              </label>

              {error && <div className="text-xs text-red-600">{error}</div>}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white shadow-xs transition-colors"
              >
                Sign In
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
