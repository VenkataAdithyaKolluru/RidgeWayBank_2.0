import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppStore } from './state/useAppStore';
import { ThemeProvider } from './state/useTheme';
import { AppShell, defaultRouteForRole } from './components/AppShell';
import { RoleGuard } from './components/RoleGuard';
import { SignInPage } from './features/auth/SignInPage';
import { CustomerPortalPage } from './features/customer/CustomerPortalPage';
import { StaffIntakePage } from './features/intake/StaffIntakePage';
import { DisputesQueuePage } from './features/queue/DisputesQueuePage';
import { BatchExporterPage } from './features/batch/BatchExporterPage';
import { ComplianceTemplatesPage } from './features/compliance/ComplianceTemplatesPage';
import { FraudHandoffPage } from './features/fraud/FraudHandoffPage';
import { BacktestPage } from './features/backtest/BacktestPage';
import { AdminPanelPage } from './features/admin/AdminPanelPage';
import { BusinessDashboardPage } from './features/dashboard/BusinessDashboardPage';
import { ArchitectureLivePage } from './features/dashboard/ArchitectureLivePage';
import { OperationsHomePage } from './features/home/OperationsHomePage';
import { EmailQueuePage } from './features/intake/EmailQueuePage';
import { ClarityAgentDashboardPage } from './features/intake/ClarityAgentDashboardPage';
import { GovernanceDashboardPage } from './features/compliance/GovernanceDashboardPage';

export const App: React.FC = () => {
  const { currentUser } = useAppStore();

  return (
    <ThemeProvider>
      <BrowserRouter>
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
                  'DISPUTE_ANALYST',
                  'OPS_SUPERVISOR',
                  'FRAUD_RISK_ANALYST',
                  'ADMINISTRATOR',
                ]}
              >
                <OperationsHomePage />
              </RoleGuard>
            }
          />
          <Route
            path="/clarity-agent"
            element={
              <RoleGuard allowedRoles={['BRANCH_STAFF']}>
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
              <RoleGuard allowedRoles={['BRANCH_STAFF']}>
                <StaffIntakePage />
              </RoleGuard>
            }
          />
          <Route
            path="/email-queue"
            element={
              <RoleGuard allowedRoles={['BRANCH_STAFF']}>
                <EmailQueuePage />
              </RoleGuard>
            }
          />
          <Route
            path="/queue"
            element={
              <RoleGuard
                allowedRoles={[
                  'DISPUTE_ANALYST',
                  'OPS_SUPERVISOR',
                  'COMPLIANCE_REVIEWER',
                ]}
              >
                <DisputesQueuePage />
              </RoleGuard>
            }
          />
          <Route
            path="/batch"
            element={
              <RoleGuard allowedRoles={['OPS_SUPERVISOR']}>
                <BatchExporterPage />
              </RoleGuard>
            }
          />
          <Route
            path="/governance"
            element={
              <RoleGuard allowedRoles={['COMPLIANCE_REVIEWER']}>
                <GovernanceDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/compliance"
            element={
              <RoleGuard allowedRoles={['COMPLIANCE_REVIEWER']}>
                <ComplianceTemplatesPage />
              </RoleGuard>
            }
          />
          <Route
            path="/fraud"
            element={
              <RoleGuard allowedRoles={['FRAUD_RISK_ANALYST']}>
                <FraudHandoffPage />
              </RoleGuard>
            }
          />
          <Route
            path="/backtest"
            element={
              <RoleGuard allowedRoles={['ADMINISTRATOR']}>
                <BacktestPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard"
            element={
              <RoleGuard allowedRoles={['EXECUTIVE']}>
                <BusinessDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/architecture"
            element={
              <RoleGuard allowedRoles={['EXECUTIVE', 'ADMINISTRATOR']}>
                <ArchitectureLivePage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard allowedRoles={['ADMINISTRATOR']}>
                <AdminPanelPage />
              </RoleGuard>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    </ThemeProvider>
  );
};

export default App;
