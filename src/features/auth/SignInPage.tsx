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
  const [selectedRole, setSelectedRole] = useState<Role>('DISPUTE_OPERATOR');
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
    <div className="min-h-screen bg-gradient-to-br from-[#F5F3FF] via-[#EDE9FE] to-[#EEF2FF] dark:from-[#0D0B1A] dark:via-[#131026] dark:to-[#110E22] flex items-center justify-center p-4 sm:p-6 lg:p-10 relative">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggleButton />
      </div>

      {/* Framed Split Card — Pure Lavender & Purple Palette */}
      <div className="w-full max-w-5xl rounded-[24px] bg-white dark:bg-[#16132B] border border-[#E4DFFC] dark:border-[#2B244D] shadow-[0_24px_60px_rgba(124,58,237,0.12)] p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 animate-fade-in-up">
        {/* Left Lavender Panel */}
        <div className="lg:col-span-6 relative overflow-hidden rounded-[18px] bg-gradient-to-br from-[#DDD6FE] via-[#EDE9FE] to-[#E0E7FF] dark:from-[#221B42] dark:via-[#1B1638] dark:to-[#16132B] p-6 sm:p-9 flex flex-col justify-between min-h-[380px] lg:min-h-[530px]">
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 rounded-full bg-gradient-to-b from-white/75 via-[#A78BFA]/35 to-[#7C3AED]/30 dark:from-white/10 dark:via-[#8B5CF6]/25 dark:to-[#6D28D9]/25 blur-[1px] shadow-2xl border border-white/60 dark:border-white/10"
            aria-hidden="true"
          />

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#16132B] shadow-sm flex items-center justify-center border border-[#E4DFFC] dark:border-[#2B244D]">
              <Shield className="w-5 h-5 text-[#7C3AED] dark:text-[#C4B5FD]" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#1E1B3A] dark:text-[#F5F3FF]">
                Ridgeway Bank
              </div>
              <div className="text-[11px] font-medium text-[#4B4766] dark:text-[#C4B5FD]">
                Smart AI Dispute Command
              </div>
            </div>
          </div>

          <div className="relative z-10 space-y-4 my-auto py-5">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#6D28D9] dark:text-[#C4B5FD]">
              Intelligent AI Assistance
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#1E1B3A] dark:text-[#F5F3FF]">
              Resolve Card Disputes Faster with Critic-Verified AI.
            </h1>
            <p className="text-xs sm:text-sm text-[#4B4766] dark:text-[#D6D1EB] leading-relaxed max-w-md">
              Instant cardholder clarity, automated network cut-off protection, and compliant RBI
              resolution in one unified workspace.
            </p>

            {/* Interactive Pillar Pills */}
            <div className="flex flex-wrap gap-1.5 pt-1">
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
                        ? 'bg-[#7C3AED] text-white shadow-sm'
                        : 'bg-white/85 text-[#4B4766] hover:bg-white dark:bg-[#16132B]/80 dark:text-[#D6D1EB]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {pillar.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-white/90 dark:bg-[#16132B]/90 backdrop-blur-md border border-[#E4DFFC] dark:border-[#2B244D] p-3.5 space-y-1 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C3AED] dark:text-[#C4B5FD]">
                  {activePillar.badge}
                </span>
                <span className="text-[11px] font-semibold text-[#6D28D9] dark:text-[#DDD6FE] tabular-nums">
                  {activePillar.metric}
                </span>
              </div>
              <div className="text-xs font-bold text-[#1E1B3A] dark:text-[#F5F3FF]">
                {activePillar.title}
              </div>
              <p className="text-[11px] text-[#4B4766] dark:text-[#D6D1EB] leading-relaxed">
                {activePillar.detail}
              </p>
            </div>
          </div>

          <div className="relative z-10 text-[11px] font-medium text-[#4B4766] dark:text-[#A199C2]">
            Ridgeway Bank • Synthetic Prototype Environment
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="lg:col-span-6 flex flex-col justify-between p-5 sm:p-8 rounded-[18px] bg-[#FAF9FF] dark:bg-[#110E22]">
          <div className="space-y-5 my-auto">
            {!showCredentials ? (
              <>
                <div className="space-y-1">
                  <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#201B3D] border border-[#E4DFFC] dark:border-[#2B244D] shadow-xs flex items-center justify-center mb-3">
                    <Sparkles className="w-4 h-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
                  </div>
                  <h2 className="text-2xl font-bold text-[#1E1B3A] dark:text-[#F5F3FF] tracking-tight">
                    Welcome Back
                  </h2>
                  <p className="text-xs text-[#7A7596] dark:text-[#A199C2]">
                    Select your operational role to sign in to your unified workspace.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.role}
                      type="button"
                      onClick={() => handleSelectRole(acc.role)}
                      className={`text-left rounded-2xl border p-3.5 transition-all group ${
                        selectedRole === acc.role
                          ? 'border-[#7C3AED] bg-white dark:bg-[#201B3D] shadow-[0_6px_20px_rgba(124,58,237,0.12)]'
                          : 'border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] hover:border-[#7C3AED]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#7C3AED] dark:text-[#C4B5FD] uppercase tracking-wider">
                          {acc.role.replace(/_/g, ' ')}
                        </span>
                        <UserCheck className="w-3.5 h-3.5 text-[#7A7596] group-hover:text-[#7C3AED] transition-colors" />
                      </div>
                      <div className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF] mt-1">
                        {acc.name}
                      </div>
                      <div className="text-[11px] text-[#7A7596] dark:text-[#A199C2] mt-0.5">
                        {acc.title}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E4DFFC] dark:border-[#2B244D]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCredentials(false);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] dark:text-[#C4B5FD] hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change role
                  </button>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] border border-[#DDD6FE] dark:border-[#4C3B8F] text-[11px] font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
                    <Lock className="w-3 h-3" />
                    {selectedAccount.title}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-[#1E1B3A] dark:text-[#F5F3FF] tracking-tight">
                    Welcome Back, {selectedAccount.name}
                  </h2>
                  <p className="text-xs text-[#7A7596] dark:text-[#A199C2] mt-0.5">
                    Sign in to access your {selectedRole.replace(/_/g, ' ').toLowerCase()} workspace.
                  </p>
                </div>

                <label className="block text-xs font-semibold text-[#4B4766] dark:text-[#D6D1EB]">
                  Email
                  <div className="relative mt-1.5">
                    <Mail className="w-4 h-4 text-[#7A7596] absolute left-3.5 top-2.5" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="user@ridgewaybank.in"
                      className="w-full rounded-xl bg-white dark:bg-[#0F0C1F] border border-[#E4DFFC] dark:border-[#3C336B] pl-10 pr-3 py-2.5 text-sm text-[#1E1B3A] dark:text-[#F5F3FF] focus:outline-none focus:border-[#7C3AED] transition-colors"
                      required
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-[#4B4766] dark:text-[#D6D1EB]">
                  Password
                  <div className="relative mt-1.5">
                    <KeyRound className="w-4 h-4 text-[#7A7596] absolute left-3.5 top-2.5" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-xl bg-white dark:bg-[#0F0C1F] border border-[#E4DFFC] dark:border-[#3C336B] pl-10 pr-3 py-2.5 text-sm text-[#1E1B3A] dark:text-[#F5F3FF] focus:outline-none focus:border-[#7C3AED] transition-colors"
                      required
                    />
                  </div>
                </label>

                {error && (
                  <div className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{error}</div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] hover:from-[#6D28D9] hover:to-[#5B21B6] text-sm font-semibold text-white shadow-[0_8px_20px_rgba(124,58,237,0.28)] transition-all"
                >
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[#E4DFFC] dark:border-[#2B244D] flex items-center justify-between text-[11px] text-[#7A7596] dark:text-[#A199C2]">
            <span>4 Unified Roles • RBAC Enforced</span>
            <span className="font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
              RBI T+10 / T+90 Ready
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
