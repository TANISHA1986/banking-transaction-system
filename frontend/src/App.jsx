import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { WelcomePage } from './pages/WelcomePage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { CustomerAuthPage } from './pages/CustomerAuthPage';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage';
import { CustomerAccountsPage } from './pages/CustomerAccountsPage';
import { CustomerPaymentsPage } from './pages/CustomerPaymentsPage';
import { CustomerTransactionsPage } from './pages/CustomerTransactionsPage';
import { CustomerProfilePage } from './pages/CustomerProfilePage';
import { DashboardPage } from './pages/DashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { AccountsPage } from './pages/AccountsPage';
import { DepositsPage } from './pages/DepositsPage';
import { WithdrawalsPage } from './pages/WithdrawalsPage';
import { TransfersPage } from './pages/TransfersPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { TransactionHistoryPage } from './pages/TransactionHistoryPage';
import { FailedTransactionsPage } from './pages/FailedTransactionsPage';
import { ReportsAnalyticsPage } from './pages/ReportsAnalyticsPage';
import { SystemMonitoringPage } from './pages/SystemMonitoringPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Welcome & Authentication Entry Points */}
            <Route path="/" element={<WelcomePage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/customer/login" element={<CustomerAuthPage initialMode="login" />} />
            <Route path="/customer/signup" element={<CustomerAuthPage initialMode="signup" />} />

            {/* Protected Admin & Operations Console */}
            <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'OPERATOR']} redirectTo="/admin/login" />}>
              <Route element={<AppShell />}>
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/accounts" element={<AccountsPage />} />
                <Route path="/deposits" element={<DepositsPage />} />
                <Route path="/withdrawals" element={<WithdrawalsPage />} />
                <Route path="/transfers" element={<TransfersPage />} />
                <Route path="/transactions" element={<TransactionsPage />} />
                <Route path="/transaction-history" element={<TransactionHistoryPage />} />
                <Route path="/failed-transactions" element={<FailedTransactionsPage />} />
                <Route path="/reports" element={<ReportsAnalyticsPage />} />
                <Route path="/system-monitoring" element={<SystemMonitoringPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
            </Route>

            {/* Protected Customer Self-Service Portal */}
            <Route element={<ProtectedRoute allowedRoles={['CUSTOMER']} redirectTo="/customer/login" />}>
              <Route element={<AppShell />}>
                <Route path="/customer/dashboard" element={<CustomerDashboardPage />} />
                <Route path="/customer/accounts" element={<CustomerAccountsPage />} />
                <Route path="/customer/payments" element={<CustomerPaymentsPage />} />
                <Route path="/customer/transactions" element={<CustomerTransactionsPage />} />
                <Route path="/customer/profile" element={<CustomerProfilePage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
