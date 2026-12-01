import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Shield,
  Clock,
  Activity,
  LogOut,
  Zap,
  AlertTriangle,
  LayoutDashboard,
  Inbox,
  FileSpreadsheet,
  Sliders,
  FileCheck,
  ShieldAlert,
  Smartphone,
  FlaskConical,
  Menu,
  X,
  Home,
} from 'lucide-react';
import { DEMO_ACCOUNTS, useAppStore } from '../state/useAppStore';
import { ThemeToggleButton } from '../state/useTheme';
import { cardPlatformRateLimiter } from '../services/rateLimiter';
import { cardPlatformService } from '../services/cardPlatform';
import { StaffHelpChatbot } from './StaffHelpChatbot';
import type { Role } from '../domain/types';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles: Role[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/customer', label: 'Customer Portal', icon: <Smartphone className="w-4 h-4" />, roles: ['CUSTOMER'] },
  { to: '/home', label: 'Operations Home', icon: <Home className="w-4 h-4" />, roles: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER', 'PLATFORM_OWNER'] },
  { to: '/clarity-agent', label: 'Clarity Agent Hub', icon: <Shield className="w-4 h-4" />, roles: ['DISPUTE_OPERATOR'] },
  { to: '/intake', label: 'Manual Entry', icon: <Inbox className="w-4 h-4" />, roles: ['DISPUTE_OPERATOR'] },
  { to: '/email-queue', label: 'Auto-Intake', icon: <FileCheck className="w-4 h-4" />, roles: ['DISPUTE_OPERATOR'] },
  { to: '/queue', label: 'Disputes Queue', icon: <Inbox className="w-4 h-4" />, roles: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'] },
  { to: '/batch', label: 'Daily Batch Exporter', icon: <FileSpreadsheet className="w-4 h-4" />, roles: ['OPS_GOVERNANCE_APPROVER'] },
  { to: '/governance', label: 'Governance Dashboard', icon: <Shield className="w-4 h-4" />, roles: ['OPS_GOVERNANCE_APPROVER'] },
  { to: '/compliance', label: 'Locked Templates', icon: <FileCheck className="w-4 h-4" />, roles: ['OPS_GOVERNANCE_APPROVER'] },
  { to: '/fraud', label: 'Fraud Handoff', icon: <ShieldAlert className="w-4 h-4" />, roles: ['OPS_GOVERNANCE_APPROVER'] },
  { to: '/dashboard', label: 'Business Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['PLATFORM_OWNER'] },
  { to: '/architecture', label: 'Live Architecture', icon: <Activity className="w-4 h-4" />, roles: ['PLATFORM_OWNER'] },
  { to: '/backtest', label: 'Backtest (60 Cases)', icon: <FlaskConical className="w-4 h-4" />, roles: ['PLATFORM_OWNER'] },
  { to: '/admin', label: 'Admin Command', icon: <Sliders className="w-4 h-4" />, roles: ['PLATFORM_OWNER'] },
];

export const defaultRouteForRole = (role: Role): string => {
  switch (role) {
    case 'CUSTOMER':
      return '/customer';
    case 'DISPUTE_OPERATOR':
      return '/home';
    case 'OPS_GOVERNANCE_APPROVER':
      return '/home';
    case 'PLATFORM_OWNER':
      return '/dashboard';
  }
};

export const AppShell: React.FC = () => {
  const {
    currentUser,
    signInAsRole,
    signOut,
    settings,
    advanceClockHours,
    resetClock,
    agentRuns,
    transactions,
  } = useAppStore();
  const navigate = useNavigate();
  const [telemetry, setTelemetry] = useState(() => cardPlatformRateLimiter.getTelemetry());
  const [burstNote, setBurstNote] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!currentUser) return null;

  const visibleNav = NAV_ITEMS.filter((n) => n.roles.includes(currentUser.role));
  const fallbackActive = settings.simulatePrimaryFailure || agentRuns.some((r) => r.usedFallback);

  const handleSimulateBurst = async () => {
    const res = await cardPlatformService.simulateBurst(25, transactions);
    setTelemetry(cardPlatformRateLimiter.getTelemetry());
    setBurstNote(`25 req/s burst: ${res.liveCount} live, ${res.cacheFallbackCount} warehouse cache`);
    setTimeout(() => setBurstNote(null), 5000);
  };

  const handleRoleSwitch = (role: Role) => {
    signInAsRole(role);
    navigate(defaultRouteForRole(role));
    setMobileMenuOpen(false);
  };

  const isCustomer = currentUser.role === 'CUSTOMER';
  const showClockControls = ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER', 'PLATFORM_OWNER'].includes(currentUser.role);
  const showInfraTelemetry = ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER', 'PLATFORM_OWNER'].includes(currentUser.role);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-gradient-to-br from-[#F5F3FF] to-[#EEF2FF] dark:from-[#0D0B1A] dark:to-[#131026] text-[#1E1B3A] dark:text-[#F5F3FF] flex flex-col lg:flex-row lg:p-2.5 lg:gap-2.5">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Floating Sidebar — Pure Purple Active Pill */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'
        } lg:flex lg:w-60 lg:h-full lg:flex-col lg:shrink-0 lg:rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] shadow-[0_8px_28px_rgba(124,58,237,0.06)]`}
      >
        <div className="w-60 flex flex-col h-full">
          <div className="px-4 py-3.5 border-b border-[#E4DFFC] dark:border-[#2B244D] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#6D28D9] flex items-center justify-center shadow-sm shadow-[#7C3AED]/25">
                <Shield className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-[#1E1B3A] dark:text-[#F5F3FF]">
                  Ridgeway Bank
                </div>
                <div className="text-[11px] font-medium text-[#7C3AED] dark:text-[#C4B5FD]">
                  Disputes Command
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-[#7A7596] hover:text-[#1E1B3A] dark:text-[#A199C2] dark:hover:text-white"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 min-h-0 p-2.5 space-y-1 overflow-y-auto" aria-label="Role Navigation">
            {visibleNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-full text-[13px] transition-all ${
                    isActive
                      ? 'bg-[#7C3AED] text-white font-semibold shadow-sm shadow-[#7C3AED]/20'
                      : 'text-[#4B4766] dark:text-[#D6D1EB] font-medium hover:text-[#1E1B3A] dark:hover:text-white hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D]'
                  }`
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="p-3 border-t border-[#E4DFFC] dark:border-[#2B244D] space-y-2 shrink-0">
            <div className="text-xs text-[#7A7596] dark:text-[#A199C2] px-1 truncate">
              Signed in as{' '}
              <span className="text-[#1E1B3A] dark:text-[#F5F3FF] font-semibold">
                {currentUser.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate('/');
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-[#FAF9FF] dark:bg-[#201B3D] hover:bg-[#FEF2F2] dark:hover:bg-[#291519] text-xs font-semibold text-[#4B4766] dark:text-[#D6D1EB] hover:text-[#DC2626] dark:hover:text-[#FCA5A5] border border-[#E4DFFC] dark:border-[#2B244D] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:rounded-2xl lg:border lg:border-[#E4DFFC] dark:lg:border-[#2B244D] bg-white/95 dark:bg-[#131026] shadow-[0_8px_28px_rgba(124,58,237,0.06)] overflow-hidden">
        {/* Top Header */}
        <header className="sticky top-0 z-30 shrink-0 border-b border-[#E4DFFC] dark:border-[#2B244D] bg-white/95 dark:bg-[#16132B]/95 backdrop-blur-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <label className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium hidden sm:inline">Role:</span>
              <select
                aria-label="Switch Active Role"
                value={currentUser.role}
                onChange={(e) => handleRoleSwitch(e.target.value as Role)}
                className="rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              >
                {DEMO_ACCOUNTS.map((acc) => (
                  <option key={acc.role} value={acc.role}>
                    {acc.role.replace(/_/g, ' ')} — {acc.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Telemetry & Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {showClockControls && (
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs">
                <Clock className="w-3.5 h-3.5 text-blue-800" />
                <span className="font-mono text-slate-700 tabular-nums">
                  {new Date(settings.simulatedNowIso).toLocaleString('en-IN', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => advanceClockHours(24)}
                  className="ml-1 px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700"
                  title="Advance simulated clock by 24 hours"
                >
                  +24h
                </button>
                <button
                  type="button"
                  onClick={() => advanceClockHours(72)}
                  className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700"
                  title="Advance simulated clock by 72 hours"
                >
                  +72h
                </button>
                <button
                  type="button"
                  onClick={resetClock}
                  className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[11px] text-slate-500"
                >
                  Reset
                </button>
              </div>
            )}

            {showInfraTelemetry && (
              <>
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs">
                  <Activity className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-slate-600 tabular-nums">
                    10 req/s ({telemetry.acceptedLive} live / {telemetry.fellBackToCache} cache)
                  </span>
                  <button
                    type="button"
                    onClick={handleSimulateBurst}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-medium border border-blue-200"
                  >
                    <Zap className="w-3 h-3" /> 25 req/s Burst
                  </button>
                </div>

                {fallbackActive && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Fallback active
                  </span>
                )}
              </>
            )}

            <ThemeToggleButton />

            <button
              type="button"
              onClick={() => {
                signOut();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-red-700 dark:hover:text-red-300 border border-slate-200 dark:border-slate-700 hover:border-red-200 transition-colors"
              title="Log out and return to Sign In"
            >
              <LogOut className="w-3.5 h-3.5" /> Log Out
            </button>
          </div>
        </header>

        {burstNote && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-1.5 text-xs text-blue-900 shrink-0">
            Rate Limiter Telemetry: {burstNote} — excess traffic routed to CloudWarehouseService cache without errors.
          </div>
        )}

        <main className={`flex-1 ${isCustomer ? 'px-4 py-3' : 'px-5 py-4'} overflow-y-auto overflow-x-hidden`}>
          <Outlet />
        </main>
        <StaffHelpChatbot />
      </div>
    </div>
  );
};
