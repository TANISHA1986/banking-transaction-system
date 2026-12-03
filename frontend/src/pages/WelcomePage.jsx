import {
  ArrowRight,
  Building2,
  CreditCard,
  Database,
  Lock,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BankCoreMark } from '../components/auth/AuthPortalShell';
import { useAuth } from '../context/AuthContext';
import { getDefaultDashboardPath } from '../utils/authSession';

const SECURITY_HIGHLIGHTS = [
  {
    icon: Lock,
    title: 'Pessimistic Row Locking',
    description: 'Serialized SELECT FOR UPDATE balances & ascending transfer locks.',
  },
  {
    icon: Database,
    title: 'PostgreSQL ACID & Audits',
    description: 'Idempotent transaction keys & durable REQUIRES_NEW failure trails.',
  },
  {
    icon: ShieldCheck,
    title: 'JWT & Role Isolation',
    description: 'BCrypt credentials, server-side revocation & customer ownership checks.',
  },
];

export function WelcomePage() {
  const { isAuthenticated, user, logout } = useAuth();
  const dashboardPath = user ? getDefaultDashboardPath(user.role) : '/';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Institutional Header */}
      <header className="border-b border-[#1E3A5F] bg-[#0B1F3A] text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <BankCoreMark />
            <div>
              <p className="text-sm font-semibold tracking-tight text-white">BankCore</p>
              <p className="text-[10px] font-medium tracking-wider text-[#C59B27] uppercase">
                Enterprise Banking &amp; Transaction Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isAuthenticated && user ? (
              <>
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C59B27] px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-[#D6B24A]"
                >
                  Open {user.role === 'CUSTOMER' ? 'Customer Portal' : 'Admin Console'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="rounded-lg border border-[#1E3A5F] bg-[#132B4C] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:text-white"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <span className="hidden rounded-full border border-[#C59B27]/40 bg-[#C59B27]/15 px-3 py-1 text-[11px] font-medium text-[#E9C968] sm:inline-flex">
                Spring Security + PostgreSQL 17
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Hero + Portal Selector */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0B1F3A]/15 bg-[#0B1F3A]/5 px-3 py-1 text-xs font-semibold text-[#0B1F3A]">
            <Building2 className="h-3.5 w-3.5 text-[#A67F18]" />
            BankCore Access Gateway
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Enterprise Banking Operations &amp; Customer Self-Service
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            Select your access portal to manage concurrent banking transactions, customer accounts,
            and PostgreSQL ledger analytics with strict server-side role enforcement.
          </p>
        </div>

        {isAuthenticated && user && (
          <div className="mx-auto mt-6 flex w-full max-w-4xl flex-col items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-5 py-3.5 text-xs text-emerald-900 sm:flex-row">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-700" />
              <span>
                Active session: <strong>{user.fullName || user.username}</strong> ({user.role})
              </span>
            </div>
            <Link
              to={dashboardPath}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:underline"
            >
              Return to your dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Two Portal Cards */}
        <div className="mx-auto mt-8 grid w-full max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
          {/* Continue as Admin */}
          <section
            aria-label="Admin Portal"
            className="flex flex-col justify-between rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-7 text-white shadow-md"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#C59B27]/45 bg-[#132B4C]">
                  <ShieldCheck className="h-6 w-6 text-[#C59B27]" />
                </div>
                <span className="rounded-full border border-[#C59B27]/40 bg-[#C59B27]/15 px-2.5 py-1 text-[11px] font-semibold text-[#E9C968]">
                  Authorized Staff Only
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold tracking-tight text-white">
                Continue as Admin
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Full banking control plane for customer administration, account status controls,
                concurrent transaction monitoring, failure forensics, SQL reports, and HikariCP
                telemetry.
              </p>

              <ul className="mt-5 space-y-2 text-xs text-slate-300">
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#C59B27]" />
                  Executive KPIs, all 5 analytical SQL reports &amp; worker pool metrics
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#C59B27]" />
                  Secure login only — public admin signup is disabled
                </li>
              </ul>
            </div>

            <div className="mt-7 pt-4 border-t border-[#1E3A5F]">
              <Link
                to="/admin/login"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C59B27] px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] transition-colors hover:bg-[#D6B24A]"
              >
                Continue as Admin
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>

          {/* Continue as Customer */}
          <section
            aria-label="Customer Portal"
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 text-slate-900 shadow-sm"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                  <Users className="h-6 w-6 text-[#0B1F3A]" />
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  Self-Service Portal
                </span>
              </div>

              <h2 className="mt-5 text-xl font-bold tracking-tight text-slate-900">
                Continue as Customer
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Personal digital banking workspace to manage your profile, view account balances,
                open savings or current accounts, execute transfers, and track your transaction
                history.
              </p>

              <ul className="mt-5 space-y-2 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <CreditCard className="h-3.5 w-3.5 text-[#A67F18]" />
                  Strictly isolated to your own profile, accounts, and ledger history
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#A67F18]" />
                  Sign in with existing credentials or register a new customer profile
                </li>
              </ul>
            </div>

            <div className="mt-7 space-y-2.5 border-t border-slate-100 pt-4">
              <Link
                to="/customer/login"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#132B4C]"
              >
                Continue as Customer
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/customer/signup"
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                New to BankCore? Create Customer Account
              </Link>
            </div>
          </section>
        </div>

        {/* Bottom Core Architecture Guarantees */}
        <div className="mx-auto mt-10 grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3">
          {SECURITY_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white/90 p-4 shadow-2xs"
              >
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-[#A67F18]" />
                  <h3 className="text-xs font-semibold text-slate-900">{item.title}</h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{item.description}</p>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
