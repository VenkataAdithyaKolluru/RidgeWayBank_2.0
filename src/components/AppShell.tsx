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
  { to: '/home', label: 'Operations Home', icon: <Home className="w-4 h-4" />, roles: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'FRAUD_RISK_ANALYST', 'ADMINISTRATOR'] },
  { to: '/clarity-agent', label: 'Clarity Agent Hub', icon: <Shield className="w-4 h-4" />, roles: ['BRANCH_STAFF'] },
  { to: '/intake', label: 'Manual Entry', icon: <Inbox className="w-4 h-4" />, roles: ['BRANCH_STAFF'] },
  { to: '/email-queue', label: 'Auto-Intake', icon: <FileCheck className="w-4 h-4" />, roles: ['BRANCH_STAFF'] },
  { to: '/queue', label: 'Disputes Queue', icon: <Inbox className="w-4 h-4" />, roles: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'COMPLIANCE_REVIEWER'] },
  { to: '/batch', label: 'Daily Batch Exporter', icon: <FileSpreadsheet className="w-4 h-4" />, roles: ['OPS_SUPERVISOR'] },
  { to: '/governance', label: 'Governance Dashboard', icon: <Shield className="w-4 h-4" />, roles: ['COMPLIANCE_REVIEWER'] },
  { to: '/compliance', label: 'Locked Templates', icon: <FileCheck className="w-4 h-4" />, roles: ['COMPLIANCE_REVIEWER'] },
  { to: '/fraud', label: 'Fraud Handoff', icon: <ShieldAlert className="w-4 h-4" />, roles: ['FRAUD_RISK_ANALYST'] },
  { to: '/backtest', label: 'Backtest (60 Cases)', icon: <FlaskConical className="w-4 h-4" />, roles: ['ADMINISTRATOR'] },
  { to: '/dashboard', label: 'Business Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['EXECUTIVE'] },
  { to: '/architecture', label: 'Live Architecture', icon: <Activity className="w-4 h-4" />, roles: ['EXECUTIVE', 'ADMINISTRATOR'] },
  { to: '/admin', label: 'Admin Command', icon: <Sliders className="w-4 h-4" />, roles: ['ADMINISTRATOR'] },
];

export const defaultRouteForRole = (role: Role): string => {
  switch (role) {
    case 'CUSTOMER':
      return '/customer';
    case 'BRANCH_STAFF':
      return '/clarity-agent';
    case 'DISPUTE_ANALYST':
    case 'OPS_SUPERVISOR':
      return '/home';
    case 'COMPLIANCE_REVIEWER':
      return '/governance';
    case 'FRAUD_RISK_ANALYST':
      return '/fraud';
    case 'EXECUTIVE':
      return '/dashboard';
    case 'ADMINISTRATOR':
      return '/admin';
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
  const showClockControls = ['DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'COMPLIANCE_REVIEWER', 'FRAUD_RISK_ANALYST', 'ADMINISTRATOR'].includes(currentUser.role);
  const showInfraTelemetry = ['DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'ADMINISTRATOR'].includes(currentUser.role);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex flex-col lg:flex-row">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* GitHub Primer Fixed-Viewport Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'
        } lg:flex lg:w-60 lg:h-screen lg:sticky lg:top-0 lg:flex-col lg:shrink-0 border-r border-[#d1d9e0] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#010409]`}
      >
        <div className="w-60 flex flex-col h-full">
          <div className="px-4 py-3 border-b border-[#d1d9e0] dark:border-[#30363d] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#1f2328] dark:bg-[#f0f6fc] flex items-center justify-center">
                <Shield className="w-4 h-4 text-white dark:text-[#0d1117]" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-[#1f2328] dark:text-[#f0f6fc]">
                  Ridgeway Bank
                </div>
                <div className="text-[11px] font-medium text-[#59636e] dark:text-[#8b949e]">
                  Disputes Command
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-[#59636e] hover:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#f0f6fc]"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 min-h-0 p-2 space-y-0.5 overflow-y-auto" aria-label="Role Navigation">
            {visibleNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `relative flex items-center gap-2.5 px-3 py-1.5 rounded-md text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#eaeef2] dark:bg-[#21262d] text-[#1f2328] dark:text-[#f0f6fc] font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-[#0969da] dark:before:bg-[#58a6ff]'
                      : 'text-[#59636e] dark:text-[#8b949e] font-medium hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-[#eaeef2]/60 dark:hover:bg-[#161b22]'
                  }`
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="p-3 border-t border-[#d1d9e0] dark:border-[#30363d] space-y-2 bg-[#f6f8fa] dark:bg-[#010409] shrink-0">
            <div className="text-xs text-[#59636e] dark:text-[#8b949e] px-1 truncate">
              Signed in as{' '}
              <span className="text-[#1f2328] dark:text-[#f0f6fc] font-semibold">
                {currentUser.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate('/');
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md bg-[#ffffff] dark:bg-[#21262d] hover:bg-[#f3f4f6] dark:hover:bg-[#30363d] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-[#cf222e] dark:hover:text-[#f85149] border border-[#d1d9e0] dark:border-[#30363d] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full">
        {/* GitHub Primer Top Header */}
        <header className="sticky top-0 z-30 shrink-0 border-b border-[#d1d9e0] dark:border-[#30363d] bg-[#f6f8fa]/95 dark:bg-[#010409]/95 backdrop-blur-md px-4 py-2 flex flex-wrap items-center justify-between gap-2">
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
