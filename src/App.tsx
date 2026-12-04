import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppStore } from './state/useAppStore';
import { ThemeProvider } from './state/useTheme';
import { AppShell, defaultRouteForRole } from './components/AppShell';
import { RoleGuard } from './components/RoleGuard';
import { SignInPage } from './features/auth/SignInPage';

const CustomerPortalPage = lazy(() =>
  import('./features/customer/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage }))
);
const StaffIntakePage = lazy(() =>
  import('./features/intake/StaffIntakePage').then((m) => ({ default: m.StaffIntakePage }))
);
const DisputesQueuePage = lazy(() =>
  import('./features/queue/DisputesQueuePage').then((m) => ({ default: m.DisputesQueuePage }))
);
const BatchExporterPage = lazy(() =>
  import('./features/batch/BatchExporterPage').then((m) => ({ default: m.BatchExporterPage }))
);
const ComplianceTemplatesPage = lazy(() =>
  import('./features/compliance/ComplianceTemplatesPage').then((m) => ({
    default: m.ComplianceTemplatesPage,
  }))
);
const FraudHandoffPage = lazy(() =>
  import('./features/fraud/FraudHandoffPage').then((m) => ({ default: m.FraudHandoffPage }))
);
const BacktestPage = lazy(() =>
  import('./features/backtest/BacktestPage').then((m) => ({ default: m.BacktestPage }))
);
const AdminPanelPage = lazy(() =>
  import('./features/admin/AdminPanelPage').then((m) => ({ default: m.AdminPanelPage }))
);
const BusinessDashboardPage = lazy(() =>
  import('./features/dashboard/BusinessDashboardPage').then((m) => ({
    default: m.BusinessDashboardPage,
  }))
);
const ArchitectureLivePage = lazy(() =>
  import('./features/dashboard/ArchitectureLivePage').then((m) => ({
    default: m.ArchitectureLivePage,
  }))
);
const OperationsHomePage = lazy(() =>
  import('./features/home/OperationsHomePage').then((m) => ({ default: m.OperationsHomePage }))
);
const EmailQueuePage = lazy(() =>
  import('./features/intake/EmailQueuePage').then((m) => ({ default: m.EmailQueuePage }))
);
const ClarityAgentDashboardPage = lazy(() =>
  import('./features/intake/ClarityAgentDashboardPage').then((m) => ({
    default: m.ClarityAgentDashboardPage,
  }))
);
const GovernanceDashboardPage = lazy(() =>
  import('./features/compliance/GovernanceDashboardPage').then((m) => ({
    default: m.GovernanceDashboardPage,
  }))
);

export const App: React.FC = () => {
  const { currentUser } = useAppStore();

  return (
    <ThemeProvider>
      <BrowserRouter>
      <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading workspace…</div>}>
      <Routes>
        <Route
          path="/"
          element={
            currentUser ? (
              <Navigate to={defaultRouteForRole(currentUser.role)} replace />
            ) : (
              <SignInPage />
            )
          }
        />

        <Route element={currentUser ? <AppShell /> : <Navigate to="/" replace />}>
          <Route
            path="/home"
            element={
              <RoleGuard
                allowedRoles={[
                  'DISPUTE_OPERATOR',
                  'OPS_GOVERNANCE_APPROVER',
                  'PLATFORM_OWNER',
                ]}
              >
                <OperationsHomePage />
              </RoleGuard>
            }
          />
          <Route
            path="/clarity-agent"
            element={
              <RoleGuard allowedRoles={['DISPUTE_OPERATOR']}>
                <ClarityAgentDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/customer"
            element={
              <RoleGuard allowedRoles={['CUSTOMER']}>
                <CustomerPortalPage />
              </RoleGuard>
            }
          />
          <Route
            path="/intake"
            element={
              <RoleGuard allowedRoles={['DISPUTE_OPERATOR']}>
                <StaffIntakePage />
              </RoleGuard>
            }
          />
          <Route
            path="/email-queue"
            element={
              <RoleGuard allowedRoles={['DISPUTE_OPERATOR']}>
                <EmailQueuePage />
              </RoleGuard>
            }
          />
          <Route
            path="/queue"
            element={
              <RoleGuard
                allowedRoles={[
                  'DISPUTE_OPERATOR',
                  'OPS_GOVERNANCE_APPROVER',
                ]}
              >
                <DisputesQueuePage />
              </RoleGuard>
            }
          />
          <Route
            path="/batch"
            element={
              <RoleGuard allowedRoles={['OPS_GOVERNANCE_APPROVER']}>
                <BatchExporterPage />
              </RoleGuard>
            }
          />
          <Route
            path="/governance"
            element={
              <RoleGuard allowedRoles={['OPS_GOVERNANCE_APPROVER']}>
                <GovernanceDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/compliance"
            element={
              <RoleGuard allowedRoles={['OPS_GOVERNANCE_APPROVER']}>
                <ComplianceTemplatesPage />
              </RoleGuard>
            }
          />
          <Route
            path="/fraud"
            element={
              <RoleGuard allowedRoles={['OPS_GOVERNANCE_APPROVER']}>
                <FraudHandoffPage />
              </RoleGuard>
            }
          />
          <Route
            path="/backtest"
            element={
              <RoleGuard allowedRoles={['PLATFORM_OWNER']}>
                <BacktestPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard"
            element={
              <RoleGuard allowedRoles={['PLATFORM_OWNER']}>
                <BusinessDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/architecture"
            element={
              <RoleGuard allowedRoles={['PLATFORM_OWNER']}>
                <ArchitectureLivePage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard allowedRoles={['PLATFORM_OWNER']}>
                <AdminPanelPage />
              </RoleGuard>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
    </ThemeProvider>
  );
};

export default App;
