import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getDefaultDashboardPath } from '../../utils/authSession';

export function ProtectedRoute({ allowedRoles, redirectTo = '/', children }) {
  const { isAuthenticated, user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[240px] items-center justify-center p-6 text-sm text-slate-600"
      >
        Verifying secure BankCore session...
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    if (location.pathname !== redirectTo) {
      return <Navigate to={redirectTo} replace state={{ from: location.pathname }} />;
    }
    return (
      <div role="alert" className="p-6 text-sm text-red-700">
        Authentication is required to access this workspace.
      </div>
    );
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    const roleHome = getDefaultDashboardPath(user.role);
    if (location.pathname !== roleHome) {
      return <Navigate to={roleHome} replace />;
    }
    return (
      <div role="alert" className="p-6 text-sm text-red-700">
        You do not have permission to access this workspace.
      </div>
    );
  }

  return children ?? <Outlet />;
}
