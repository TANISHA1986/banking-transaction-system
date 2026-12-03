import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ToastNotification } from '../ui/ToastNotification';
import { systemApi } from '../../api/systemApi';

export function AppShell() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [healthStatus, setHealthStatus] = useState({ checking: true, status: 'UNKNOWN' });
  const [alertCount, setAlertCount] = useState(0);

  const checkHealth = useCallback(async () => {
    try {
      const data = await systemApi.getHealth();
      setHealthStatus({
        checking: false,
        status: data?.status || 'UP',
        application: data?.application || 'BankCore',
      });
    } catch {
      setHealthStatus({ checking: false, status: 'DOWN' });
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const timer = setInterval(checkHealth, 30000);
    return () => clearInterval(timer);
  }, [checkHealth]);

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          healthStatus={healthStatus}
          alertCount={alertCount}
        />

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={{ healthStatus, refreshHealth: checkHealth, setAlertCount }} />
        </main>
      </div>

      <ToastNotification />
    </div>
  );
}
