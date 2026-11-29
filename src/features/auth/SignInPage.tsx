import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, UserCheck, ArrowRight, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { DEMO_ACCOUNTS, useAppStore } from '../../state/useAppStore';
import { defaultRouteForRole } from '../../components/AppShell';
import type { Role } from '../../domain/types';

export const SignInPage: React.FC = () => {
  const { signInAsRole } = useAppStore();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState<Role>('DISPUTE_ANALYST');
  const [showCredentials, setShowCredentials] = useState(false);

  const selectedAccount = DEMO_ACCOUNTS.find((a) => a.role === selectedRole) ?? DEMO_ACCOUNTS[0]!;
  const [username, setUsername] = useState(selectedAccount.email);
  const [password, setPassword] = useState('Ridgeway@2026');
  const [error, setError] = useState('');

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
    <div className="min-h-screen bg-[#f5f7fa] text-slate-900 flex flex-col lg:flex-row">
      {/* Left Branding Panel */}
      <div className="lg:w-5/12 bg-[#0b192c] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div className="space-y-8">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-900/50">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">Ridgeway Bank</div>
              <div className="text-xs text-blue-200/80 font-medium">
                Card Disputes Command Center
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4">
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight leading-snug">
              Enterprise Chargeback &amp; Statutory SLA Platform
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Unified workspace for cardholder clarity, network cut-off protection, RBI T+10 / T+90
              compliance, and Critic-verified AI recommendations.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {[
              '17:00 IST Network Cut-Offs & Automated Breach Watchlist',
              'PCI-DSS Vault Isolation & Guardrail Injection Blocking',
              'Critic Agent Groundedness & Maker-Checker Governance',
              'Deterministic Synthetic Sandbox (300+ Disputes Seeded)',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-xs text-slate-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-8 border-t border-white/10 text-[11px] text-slate-400">
          Ridgeway Bank Operations • Synthetic Prototype Environment • No Live PANs or Network APIs
        </div>
      </div>

      {/* Right Login Interface */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Sign In</h2>
            <p className="text-xs text-slate-500 mt-1">
              Select your operational role to open the login credentials.
            </p>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
              Select Role
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => handleSelectRole(acc.role)}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selectedRole === acc.role
                      ? 'border-blue-800 bg-blue-50/70 ring-1 ring-blue-800'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                      {acc.role.replace(/_/g, ' ')}
                    </span>
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">{acc.name}</div>
                  <div className="text-[11px] text-slate-500">{acc.title}</div>
                </button>
              ))}
            </div>
          </div>

          {showCredentials ? (
            <form onSubmit={handleLogin} className="space-y-4 pt-2 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-blue-800" />
                Credentials for {selectedRole.replace(/_/g, ' ')}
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
                    className="w-full rounded-md bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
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
                    className="w-full rounded-md bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
                    required
                  />
                </div>
              </label>

              {error && <div className="text-xs text-red-600">{error}</div>}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-sm font-semibold text-white transition-colors"
              >
                Login
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => handleSelectRole(selectedRole)}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-sm font-semibold text-white transition-colors"
            >
              Login as {selectedRole.replace(/_/g, ' ')}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
