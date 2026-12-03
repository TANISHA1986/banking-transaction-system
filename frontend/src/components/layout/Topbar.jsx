import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  ChevronDown,
  Clock,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  UserCircle2,
} from 'lucide-react';
import { ALL_NAV_ITEMS, getNavigationGroupsForRole } from './navigation';
import { API_BASE_URL } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

function computeInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Topbar({ onOpenMobileMenu, healthStatus, alertCount = 0 }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const isCustomer = user?.role === 'CUSTOMER';
  const roleNavItems = getNavigationGroupsForRole(user?.role).flatMap((group) => group.items);
  const searchCandidates = roleNavItems.length > 0 ? roleNavItems : ALL_NAV_ITEMS;
  const activeItem =
    searchCandidates.find((item) =>
      location.pathname === item.path ||
      (item.path !== '/' && location.pathname.startsWith(`${item.path}/`))
    ) ||
    searchCandidates[0] ||
    ALL_NAV_ITEMS[0];

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleGlobalSearch = (e) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    const basePath = isCustomer ? '/customer/transactions' : '/transactions';
    if (!trimmed) {
      navigate(basePath);
      return;
    }
    navigate(`${basePath}?search=${encodeURIComponent(trimmed)}`);
  };

  const handleSignOut = async () => {
    setProfileOpen(false);
    setSigningOut(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const displayName = user?.fullName || user?.username || 'Authenticated User';
  const displayRole = user?.role || 'USER';
  const initials = computeInitials(displayName);
  const backendUp = healthStatus?.status === 'UP';

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="hidden min-w-0 sm:block">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-slate-900">
              {activeItem.label}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                healthStatus?.checking
                  ? 'border-slate-200 bg-slate-50 text-slate-500'
                  : backendUp
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  healthStatus?.checking
                    ? 'bg-slate-400'
                    : backendUp
                      ? 'bg-emerald-500'
                      : 'bg-red-500'
                }`}
              />
              {healthStatus?.checking ? 'Checking API' : backendUp ? 'API Connected' : 'API Offline'}
            </span>
          </div>
          <p className="truncate text-xs text-slate-500">{activeItem.description}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <form onSubmit={handleGlobalSearch} className="relative hidden md:block">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Lookup TXN ID or account..."
            aria-label="Global transaction search"
            className="h-9 w-64 rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-400 transition-all focus:w-72 focus:border-[#0B1F3A] focus:bg-white focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
        </form>

        {/* Notifications dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Operational notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <Bell className="h-4 w-4" />
            {(alertCount > 0 || !backendUp) && !healthStatus?.checking && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C59B27] px-1 text-[10px] font-bold text-[#0B1F3A] tabular-nums">
                {!backendUp ? '!' : alertCount > 99 ? '99+' : alertCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="border-b border-slate-100 px-4 py-3">
                <p className="text-xs font-semibold text-slate-900">Operational Alerts</p>
                <p className="text-[11px] text-slate-500">Live telemetry & ledger exception status</p>
              </div>
              <div className="divide-y divide-slate-100 p-2">
                {!isCustomer && (
                  <Link
                    to="/system-monitoring"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-lg p-2.5 transition-colors hover:bg-slate-50"
                  >
                    <Activity
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        backendUp ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    />
                    <div className="text-xs">
                      <p className="font-medium text-slate-800">
                        Backend Service: {backendUp ? 'Healthy (UP)' : 'Unreachable'}
                      </p>
                      <p className="text-[11px] text-slate-500">Target: {API_BASE_URL}</p>
                    </div>
                  </Link>
                )}
                {isCustomer ? (
                  <Link
                    to="/customer/transactions"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-lg p-2.5 transition-colors hover:bg-slate-50"
                  >
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1F3A]" />
                    <div className="text-xs">
                      <p className="font-medium text-slate-800">Customer Ledger Status</p>
                      <p className="text-[11px] text-slate-500">
                        Backend Service: {backendUp ? 'Healthy (UP)' : 'Unreachable'}
                      </p>
                    </div>
                  </Link>
                ) : (
                  <Link
                    to="/failed-transactions"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-lg p-2.5 transition-colors hover:bg-slate-50"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="text-xs">
                      <p className="font-medium text-slate-800">
                        Failed & Rejected Ledger Events
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {alertCount > 0
                          ? `${alertCount} recorded exception(s) in current window`
                          : 'Inspect failed_transactions audit log'}
                      </p>
                    </div>
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Authenticated User Identity & Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-label="User profile menu"
            className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0B1F3A] text-[11px] font-semibold text-[#C59B27]">
              {initials}
            </div>
            <div className="hidden items-center gap-2 text-xs sm:flex">
              <span className="max-w-36 truncate font-medium text-slate-800">{displayName}</span>
              <span className="rounded-full border border-[#0B1F3A]/15 bg-[#0B1F3A]/5 px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
                {displayRole}
              </span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0 text-[#0B1F3A]" />
                    <p className="truncate text-xs font-semibold text-slate-900">{displayName}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#C59B27]/40 bg-[#C59B27]/15 px-2 py-0.5 text-[10px] font-semibold text-[#8B6B11]">
                    {displayRole}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {user?.email || user?.username || 'Authenticated BankCore Session'}
                </p>
              </div>
              <div className="p-1.5 text-xs">
                {isCustomer ? (
                  <>
                    <Link
                      to="/customer/dashboard"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-[#0B1F3A] transition-colors hover:bg-slate-50"
                    >
                      <Shield className="h-3.5 w-3.5 text-[#C59B27]" />
                      Customer Dashboard
                    </Link>
                    <Link
                      to="/customer/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <UserCircle2 className="h-3.5 w-3.5 text-slate-500" />
                      My Profile
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to="/admin"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-[#0B1F3A] transition-colors hover:bg-slate-50"
                    >
                      <Shield className="h-3.5 w-3.5 text-[#C59B27]" />
                      Admin Dashboard
                    </Link>
                    <Link
                      to="/system-monitoring"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Activity className="h-3.5 w-3.5 text-slate-500" />
                      System Monitoring
                    </Link>
                    <Link
                      to="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-500" />
                      Platform Settings
                    </Link>
                  </>
                )}
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-100 px-3 py-2 text-left font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          aria-label="Sign out"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden md:inline">{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </div>
    </header>
  );
}
