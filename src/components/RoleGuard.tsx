import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import { useAppStore } from '../state/useAppStore';
import { defaultRouteForRole } from './AppShell';
import type { Role } from '../domain/types';

interface RoleGuardProps {
  allowedRoles: Role[];
  children: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ allowedRoles, children }) => {
  const { currentUser } = useAppStore();
  const navigate = useNavigate();

  if (!currentUser) return null;

  if (!allowedRoles.includes(currentUser.role)) {
    const home = defaultRouteForRole(currentUser.role);
    return (
      <div className="max-w-lg mx-auto mt-16 rounded-xl border border-red-200 bg-white p-8 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
          <ShieldOff className="w-6 h-6 text-red-600" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Your active role{' '}
          <span className="font-semibold text-blue-800">
            {currentUser.role.replace(/_/g, ' ')}
          </span>{' '}
          does not have permission to view this screen. Switch roles in the header or return to
          your workspace.
        </p>
        <button
          type="button"
          onClick={() => navigate(home, { replace: true })}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to My Workspace
        </button>
      </div>
    );
  }

  return <>{children}</>;
};
