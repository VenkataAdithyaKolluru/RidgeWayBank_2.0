import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, UserCheck, ArrowRight, ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { DEMO_ACCOUNTS, useAppStore } from '../../state/useAppStore';
import { ThemeToggleButton } from '../../state/useTheme';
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
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col lg:flex-row">
      {/* Left Branding Panel — Minimal Logo + Single Sentence */}
      <div className="lg:w-5/12 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-8 lg:p-14 flex flex-col justify-center">
        <div className="max-w-md space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-950/60 ring-1 ring-white/15">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight">Ridgeway Bank</div>
              <div className="text-xs text-indigo-200/80 font-medium">
                Card Disputes Command Center
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Unified card disputes command center for instant customer clarity, statutory RBI SLA
            protection, and Critic-verified resolution.
          </p>
        </div>
      </div>

      {/* Right Login Interface */}
      <div className="flex-1 flex flex-col justify-center items-center p-6 lg:p-10 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggleButton />
        </div>
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 shadow-sm space-y-5 animate-fade-in-up">
          {!showCredentials ? (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">Sign In</h2>
                <p className="text-xs text-slate-500 mt-1">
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
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">
                        {acc.role.replace(/_/g, ' ')}
                      </span>
                      <UserCheck className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 transition-colors" />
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
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-700 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change role
                </button>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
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
                    className="w-full rounded-lg bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-indigo-600 focus:bg-white transition-colors"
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
                    className="w-full rounded-lg bg-slate-50 border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-indigo-600 focus:bg-white transition-colors"
                    required
                  />
                </div>
              </label>

              {error && <div className="text-xs text-red-600">{error}</div>}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-sm font-semibold text-white shadow-xs transition-colors"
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
