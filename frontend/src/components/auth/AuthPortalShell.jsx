import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function BankCoreMark({ size = 'md' }) {
  const boxClass =
    size === 'lg'
      ? 'h-12 w-12 rounded-xl text-base'
      : 'h-9 w-9 rounded-lg text-sm';

  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-[#C59B27]/45 bg-[#132B4C] font-bold tracking-tight text-white shadow-xs ${boxClass}`}
    >
      B<span className="text-[#C59B27]">C</span>
    </div>
  );
}

export function AuthPortalShell({
  portalLabel,
  title,
  subtitle,
  children,
  footer = null,
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="border-b border-[#1E3A5F] bg-[#0B1F3A] text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <BankCoreMark />
            <div>
              <p className="text-sm font-semibold tracking-tight text-white">BankCore</p>
              <p className="text-[10px] font-medium tracking-wider text-[#C59B27] uppercase">
                Enterprise Banking Platform
              </p>
            </div>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132B4C] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#C59B27]/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#C59B27]" />
            Back to Portal Selection
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0B1F3A]/15 bg-[#0B1F3A]/5 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#0B1F3A] uppercase">
              <ShieldCheck className="h-3.5 w-3.5 text-[#A67F18]" />
              {portalLabel}
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
            {children}
          </div>

          {footer && <div className="mt-5 text-center text-xs text-slate-500">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
