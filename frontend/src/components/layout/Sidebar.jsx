import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getNavigationGroupsForRole } from './navigation';

function SidebarBrand({ collapsed, role }) {
  return (
    <div className="flex h-16 items-center gap-3 border-b border-[#1E3A5F] px-4">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#C59B27]/40 bg-[#132B4C] shadow-xs">
        <span className="text-sm font-bold tracking-tight text-white">
          B<span className="text-[#C59B27]">C</span>
        </span>
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">
            BankCore
          </p>
          <p className="truncate text-[10px] font-medium tracking-wider text-[#C59B27] uppercase">
            {role === 'CUSTOMER' ? 'Customer Portal' : 'Enterprise Banking'}
          </p>
        </div>
      )}
    </div>
  );
}

function SidebarLinks({ collapsed, groups, onNavigate }) {
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
      {groups.map((group) => (
        <div key={group.groupLabel}>
          {!collapsed && (
            <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-widest text-slate-400 uppercase">
              {group.groupLabel}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/admin' || item.path === '/customer/dashboard'}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                      collapsed ? 'justify-center px-2' : ''
                    } ${
                      isActive
                        ? 'bg-[#132B4C] text-white shadow-xs'
                        : 'text-slate-300 hover:bg-[#132B4C]/60 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r bg-[#C59B27]"
                        />
                      )}
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive ? 'text-[#C59B27]' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { user } = useAuth();
  const navigationGroups = getNavigationGroupsForRole(user?.role);

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={`no-print hidden shrink-0 flex-col border-r border-[#1E3A5F] bg-[#0B1F3A] text-white transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <SidebarBrand collapsed={collapsed} role={user?.role} />
        <SidebarLinks collapsed={collapsed} groups={navigationGroups} />
        <div className="border-t border-[#1E3A5F] p-3">
          {!collapsed && (
            <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-[#132B4C]/80 px-3 py-2 text-[11px] text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#C59B27]" />
              <div className="min-w-0">
                <p className="truncate font-medium text-white">PostgreSQL Acid Core</p>
                <p className="truncate text-[10px] text-slate-400">Spring Boot 4.2 REST</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#1E3A5F] bg-[#071529]/50 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#132B4C] hover:text-white"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-[#0B1F3A] text-white shadow-2xl">
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-300 hover:bg-[#132B4C] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarBrand collapsed={false} role={user?.role} />
            <SidebarLinks collapsed={false} groups={navigationGroups} onNavigate={onCloseMobile} />
          </aside>
        </div>
      )}
    </>
  );
}
