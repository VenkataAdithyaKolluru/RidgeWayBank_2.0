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
  GitBranch,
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
    <div className="min-h-screen bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex flex-col lg:flex-row">
      {/* Left Branding Panel — GitHub Primer Dark Canvas */}
      <div className="lg:w-5/12 relative overflow-hidden bg-[#0d1117] border-b lg:border-b-0 lg:border-r border-[#30363d] text-[#f0f6fc] p-8 lg:p-12 flex flex-col justify-between">
        <div
          className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#1f6feb]/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-16 w-72 h-72 rounded-full bg-[#238636]/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 space-y-7 my-auto">
          {/* Brand Logo */}
          <div className="flex items-center gap-3.5">
            <div className="relative w-11 h-11 rounded-full bg-[#f0f6fc] flex items-center justify-center shadow-sm">
              <Shield className="w-5 h-5 text-[#0d1117]" />
              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#238636] border-2 border-[#0d1117]" />
            </div>
            <div>
              <div className="text-lg font-semibold tracking-tight text-[#f0f6fc]">
                Ridgeway Bank
              </div>
              <div className="text-xs text-[#8b949e] font-medium flex items-center gap-1.5">
                <GitBranch className="w-3 h-3 text-[#58a6ff]" />
                Card Disputes Command Center
              </div>
            </div>
          </div>

          {/* Big Headline + Small Sentence */}
          <div className="space-y-2.5 max-w-md">
            <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight leading-tight text-[#f0f6fc]">
              Resolve Card Disputes Faster with Critic-Verified AI.
            </h1>
            <p className="text-sm text-[#8b949e] leading-relaxed">
              Instant cardholder clarity, automated network cut-off protection, and compliant RBI
              resolution in one command center.
            </p>
          </div>

          {/* Interactive GitHub-Style Tabbed Showcase */}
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      isActive
                        ? 'bg-[#21262d] text-[#f0f6fc] border-[#58a6ff]'
                        : 'bg-[#161b22] text-[#8b949e] border-[#30363d] hover:text-[#e6edf3] hover:border-[#484f58]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {pillar.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-md bg-[#161b22] border border-[#30363d] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#238636]/20 border border-[#238636]/50 text-[#3fb950]">
                  {activePillar.badge}
                </span>
                <span className="text-[11px] font-mono text-[#79c0ff] bg-[#388bfd]/15 border border-[#388bfd]/30 px-2 py-0.5 rounded-md tabular-nums">
                  {activePillar.metric}
                </span>
              </div>
              <div className="text-sm font-semibold text-[#f0f6fc]">{activePillar.title}</div>
              <p className="text-xs text-[#8b949e] leading-relaxed">{activePillar.detail}</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-6 text-[11px] text-[#8b949e]">
          Ridgeway Bank Operations • Synthetic Sandbox Environment
        </div>
      </div>

      {/* Right Login Interface — GitHub Primer Card */}
      <div className="flex-1 flex flex-col justify-center items-center p-6 lg:p-10 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggleButton />
        </div>
        <div className="w-full max-w-lg bg-[#ffffff] dark:bg-[#161b22] rounded-md border border-[#d1d9e0] dark:border-[#30363d] p-6 sm:p-8 space-y-5 animate-fade-in-up">
          {!showCredentials ? (
            <>
              <div>
                <h2 className="text-xl font-semibold text-[#1f2328] dark:text-[#f0f6fc] tracking-tight">
                  Sign in to Ridgeway
                </h2>
                <p className="text-xs text-[#59636e] dark:text-[#8b949e] mt-1">
                  Select your operational role to continue.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => handleSelectRole(acc.role)}
                    className={`text-left rounded-md border p-3 transition-colors group ${
                      selectedRole === acc.role
                        ? 'border-[#0969da] dark:border-[#58a6ff] bg-[#ddf4ff]/50 dark:bg-[#388bfd]/10'
                        : 'border-[#d1d9e0] dark:border-[#30363d] bg-[#ffffff] dark:bg-[#0d1117] hover:border-[#0969da] dark:hover:border-[#58a6ff] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-[#0969da] dark:text-[#58a6ff] uppercase tracking-wider">
                        {acc.role.replace(/_/g, ' ')}
                      </span>
                      <UserCheck className="w-3.5 h-3.5 text-[#59636e] dark:text-[#8b949e] group-hover:text-[#0969da] dark:group-hover:text-[#58a6ff] transition-colors" />
                    </div>
                    <div className="text-sm font-semibold text-[#1f2328] dark:text-[#f0f6fc] mt-0.5">
                      {acc.name}
                    </div>
                    <div className="text-[11px] text-[#59636e] dark:text-[#8b949e]">{acc.title}</div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#d1d9e0] dark:border-[#30363d]">
                <button
                  type="button"
                  onClick={() => {
                    setShowCredentials(false);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0969da] dark:text-[#58a6ff] hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change role
                </button>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ddf4ff] dark:bg-[#388bfd]/15 border border-[#54aeff]/40 dark:border-[#388bfd]/40 text-[11px] font-medium text-[#0969da] dark:text-[#58a6ff]">
                  <Lock className="w-3 h-3" />
                  {selectedAccount.title}
                </span>
              </div>

              <div>
                <h2 className="text-lg font-semibold text-[#1f2328] dark:text-[#f0f6fc] tracking-tight">
                  Sign in as {selectedAccount.name}
                </h2>
                <p className="text-xs text-[#59636e] dark:text-[#8b949e] mt-0.5">
                  Enter your credentials to open the {selectedRole.replace(/_/g, ' ').toLowerCase()} workspace.
                </p>
              </div>

              <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3]">
                Username or email address
                <div className="relative mt-1">
                  <Mail className="w-4 h-4 text-[#59636e] dark:text-[#8b949e] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="user@ridgewaybank.in"
                    className="w-full rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d1d9e0] dark:border-[#30363d] pl-9 pr-3 py-2 text-sm text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff] transition-colors"
                    required
                  />
                </div>
              </label>

              <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3]">
                Password
                <div className="relative mt-1">
                  <KeyRound className="w-4 h-4 text-[#59636e] dark:text-[#8b949e] absolute left-3 top-2.5" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d1d9e0] dark:border-[#30363d] pl-9 pr-3 py-2 text-sm text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff] transition-colors"
                    required
                  />
                </div>
              </label>

              {error && <div className="text-xs text-[#cf222e] dark:text-[#f85149]">{error}</div>}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2 rounded-md bg-[#1f883d] hover:bg-[#1a7f37] dark:bg-[#238636] dark:hover:bg-[#2ea043] text-sm font-semibold text-white border border-[rgba(31,35,40,0.15)] dark:border-[rgba(240,246,252,0.1)] transition-colors"
              >
                Sign in
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
