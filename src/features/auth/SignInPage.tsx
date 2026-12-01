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
    <div className="min-h-screen bg-gradient-to-br from-[#d9d4f7] via-[#ebd7f4] to-[#dce7fb] dark:from-[#0d0a17] dark:via-[#161028] dark:to-[#0f1324] flex items-center justify-center p-4 sm:p-6 lg:p-10 relative">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggleButton />
      </div>

      {/* Framed Split Container (Image 1 Palette + Image 2 Proportions) */}
      <div className="w-full max-w-5xl rounded-[26px] bg-white/95 dark:bg-[#171326] border border-white/80 dark:border-[#2b2342] shadow-[0_24px_60px_rgba(109,40,217,0.14)] p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 animate-fade-in-up">
        {/* Left Aura Visual Panel */}
        <div className="lg:col-span-6 relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#c9b8fb] via-[#f0bce8] to-[#b8d8fc] dark:from-[#261a45] dark:via-[#3b1c4a] dark:to-[#1a2749] p-7 sm:p-9 flex flex-col justify-between min-h-[420px] lg:min-h-[540px]">
          {/* Soft Glass Sphere Inspiration (Image 1) */}
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 rounded-full bg-gradient-to-b from-white/75 via-[#f472b6]/40 to-[#38bdf8]/35 dark:from-white/15 dark:via-[#d946b8]/30 dark:to-[#7c3aed]/30 blur-[1px] shadow-2xl border border-white/50 dark:border-white/10"
            aria-hidden="true"
          />

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/90 dark:bg-[#171326]/90 shadow-sm flex items-center justify-center border border-white">
              <Shield className="w-5 h-5 text-[#9333ea] dark:text-[#e879f9]" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#181424] dark:text-white">
                Ridgeway Bank
              </div>
              <div className="text-[11px] font-medium text-[#4c3a6e] dark:text-[#d8b4fe]">
                Smart AI Dispute Command
              </div>
            </div>
          </div>

          <div className="relative z-10 space-y-4 my-auto py-6">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5b21b6] dark:text-[#e879f9]">
              Intelligent AI Assistance
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#181424] dark:text-white">
              Resolve Card Disputes Faster with Critic-Verified AI.
            </h1>
            <p className="text-xs sm:text-sm text-[#3c3354] dark:text-[#d8d0eb] leading-relaxed max-w-md">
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
                        ? 'bg-[#181424] text-white shadow-sm dark:bg-white dark:text-[#181424]'
                        : 'bg-white/70 text-[#3c3354] hover:bg-white dark:bg-white/10 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {pillar.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-white/80 dark:bg-[#171326]/85 backdrop-blur-md border border-white/80 dark:border-white/10 p-3.5 space-y-1 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#9333ea] dark:text-[#e879f9]">
                  {activePillar.badge}
                </span>
                <span className="text-[11px] font-semibold text-[#5b21b6] dark:text-[#c4b5fd] tabular-nums">
                  {activePillar.metric}
                </span>
              </div>
              <div className="text-xs font-bold text-[#181424] dark:text-white">
                {activePillar.title}
              </div>
              <p className="text-[11px] text-[#4e4568] dark:text-[#cfc8e2] leading-relaxed">
                {activePillar.detail}
              </p>
            </div>
          </div>

          <div className="relative z-10 text-[11px] font-medium text-[#4c3a6e]/80 dark:text-[#c4b5fd]/80">
            Ridgeway Bank • Synthetic Prototype Environment
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="lg:col-span-6 flex flex-col justify-between p-5 sm:p-8 rounded-[20px] bg-[#faf8fd] dark:bg-[#141022]">
          <div className="space-y-5 my-auto">
            {!showCredentials ? (
              <>
                <div className="space-y-1">
                  <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#211b36] border border-[#e8e2f4] dark:border-[#332a4f] shadow-xs flex items-center justify-center mb-3">
                    <Sparkles className="w-4 h-4 text-[#c940a8]" />
                  </div>
                  <h2 className="text-2xl font-bold text-[#181424] dark:text-white tracking-tight">
                    Welcome Back
                  </h2>
                  <p className="text-xs text-[#6b6480] dark:text-[#9f96b8]">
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
                          ? 'border-[#c940a8] bg-white dark:bg-[#211b36] shadow-[0_6px_20px_rgba(201,64,168,0.12)]'
                          : 'border-[#e8e2f4] dark:border-[#2b2342] bg-white/80 dark:bg-[#171326] hover:border-[#a855f7] hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#9333ea] dark:text-[#e879f9] uppercase tracking-wider">
                          {acc.role.replace(/_/g, ' ')}
                        </span>
                        <UserCheck className="w-3.5 h-3.5 text-[#9f96b8] group-hover:text-[#c940a8] transition-colors" />
                      </div>
                      <div className="text-sm font-bold text-[#181424] dark:text-white mt-1">
                        {acc.name}
                      </div>
                      <div className="text-[11px] text-[#6b6480] dark:text-[#9f96b8] mt-0.5">
                        {acc.title}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#e8e2f4] dark:border-[#2b2342]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCredentials(false);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7c3aed] dark:text-[#d8b4fe] hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change role
                  </button>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f3ecfe] dark:bg-[#221738] border border-[#ddd0fb] dark:border-[#4c3380] text-[11px] font-semibold text-[#6d28d9] dark:text-[#d8b4fe]">
                    <Lock className="w-3 h-3" />
                    {selectedAccount.title}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-[#181424] dark:text-white tracking-tight">
                    Welcome Back, {selectedAccount.name}
                  </h2>
                  <p className="text-xs text-[#6b6480] dark:text-[#9f96b8] mt-0.5">
                    Sign in to access your {selectedRole.replace(/_/g, ' ').toLowerCase()} workspace.
                  </p>
                </div>

                <label className="block text-xs font-semibold text-[#3c3354] dark:text-[#cfc8e2]">
                  Email
                  <div className="relative mt-1.5">
                    <Mail className="w-4 h-4 text-[#9f96b8] absolute left-3.5 top-2.5" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="user@ridgewaybank.in"
                      className="w-full rounded-xl bg-white dark:bg-[#100c1c] border border-[#e8e2f4] dark:border-[#332a4f] pl-10 pr-3 py-2.5 text-sm text-[#181424] dark:text-white focus:outline-none focus:border-[#c940a8] transition-colors"
                      required
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-[#3c3354] dark:text-[#cfc8e2]">
                  Password
                  <div className="relative mt-1.5">
                    <KeyRound className="w-4 h-4 text-[#9f96b8] absolute left-3.5 top-2.5" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-xl bg-white dark:bg-[#100c1c] border border-[#e8e2f4] dark:border-[#332a4f] pl-10 pr-3 py-2.5 text-sm text-[#181424] dark:text-white focus:outline-none focus:border-[#c940a8] transition-colors"
                      required
                    />
                  </div>
                </label>

                {error && (
                  <div className="text-xs text-[#be185d] dark:text-[#fda4af]">{error}</div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#d946b8] hover:from-[#7c3aed] hover:to-[#c026d3] text-sm font-semibold text-white shadow-[0_10px_24px_rgba(201,64,168,0.28)] transition-all"
                >
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[#e8e2f4] dark:border-[#2b2342] flex items-center justify-between text-[11px] text-[#6b6480] dark:text-[#9f96b8]">
            <span>4 Unified Roles • RBAC Enforced</span>
            <span className="font-semibold text-[#7c3aed] dark:text-[#d8b4fe]">
              RBI T+10 / T+90 Ready
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
