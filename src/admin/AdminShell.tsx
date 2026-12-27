import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  FileEdit,
  Grid,
  Inbox,
  Kanban,
  KeyRound,
  LogOut,
  Mail,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { SunMedXLogo } from '../components/SunMedXLogo';
import type { AdminRole, AdminUser } from './adminApi';

interface AdminShellProps {
  user: AdminUser;
  pendingFollowupsCount: number;
  uncontactedCount: number;
  overdueFollowupsCount: number;
  appsLive: number;
  appsDown: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  to: string;
  matchPaths?: string[];
  icon: React.ComponentType<{ className?: string }>;
  roles: AdminRole[];
  uncontactedBadge?: number;
  overdueBadge?: number;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const AdminShell: React.FC<AdminShellProps> = ({
  user,
  uncontactedCount,
  overdueFollowupsCount,
  appsLive,
  appsDown,
  isDark,
  onToggleTheme,
  onLogout,
  children,
}) => {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = window.localStorage.getItem('sunmedx_sidebar_collapsed');
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('sunmedx_sidebar_collapsed', JSON.stringify(collapsed));
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  const rawGroups: NavGroup[] = [
    {
      id: 'sales',
      label: 'Sales',
      items: [
        { label: 'Dashboard', to: '/admin', icon: BarChart3, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
        {
          label: 'Pipeline',
          to: '/admin/pipeline',
          matchPaths: ['/admin/pipeline', '/admin/leads', '/admin/quotes', '/admin/followups'],
          icon: Kanban,
          roles: ['Owner', 'Manager', 'Team', 'Read-only'],
          uncontactedBadge: uncontactedCount,
          overdueBadge: overdueFollowupsCount,
        },
        { label: 'Customers', to: '/admin/customers', icon: Building2, roles: ['Owner', 'Manager', 'Read-only'] },
      ],
    },
    {
      id: 'audience',
      label: 'Audience',
      items: [
        {
          label: 'Waitlist',
          to: '/admin/waitlist',
          matchPaths: ['/admin/waitlist', '/admin/notify'],
          icon: Bell,
          roles: ['Owner', 'Manager', 'Read-only'],
        },
        {
          label: 'Contact Messages',
          to: '/admin/contact',
          icon: Inbox,
          roles: ['Owner', 'Manager', 'Team', 'Read-only'],
        },
      ],
    },
    {
      id: 'hub',
      label: 'Hub',
      items: [
        { label: 'App Registry', to: '/admin/apps', icon: Grid, roles: ['Owner', 'Manager', 'Read-only'] },
        { label: 'Health', to: '/admin/health', icon: Activity, roles: ['Owner', 'Manager', 'Read-only'] },
        { label: 'Integrations', to: '/admin/integrations', icon: KeyRound, roles: ['Owner', 'Manager'] },
      ],
    },
    {
      id: 'content',
      label: 'Content',
      items: [
        { label: 'Content', to: '/admin/content', icon: FileEdit, roles: ['Owner', 'Manager', 'Read-only'] },
        { label: 'Templates', to: '/admin/templates', icon: Mail, roles: ['Owner', 'Manager'] },
      ],
    },
    {
      id: 'admin',
      label: 'Admin',
      items: [
        { label: 'Users & Audit', to: '/admin/users', icon: Users, roles: ['Owner'] },
        { label: 'Settings', to: '/admin/settings', icon: Settings, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
        { label: 'Docs & Scope', to: '/admin/docs', icon: BookOpen, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
      ],
    },
  ];

  const groups = rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.roles.includes(user.role)),
    }))
    .filter((group) => group.items.length > 0);

  const flatItems = groups.flatMap((g) => g.items);

  function isItemActive(item: NavItem): boolean {
    if (item.matchPaths) {
      return item.matchPaths.includes(pathname);
    }
    return pathname === item.to;
  }

  function toggleGroup(id: string) {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const currentPageLabel =
    pathname === '/admin'
      ? 'Today'
      : flatItems.find((item) => isItemActive(item))?.label || 'Admin Portal';

  const canViewHealth = user.role === 'Owner' || user.role === 'Manager' || user.role === 'Read-only';

  const navList = (
    <nav aria-label="Admin sidebar" className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.id]);
        const groupAttention = group.items.reduce(
          (sum, it) => sum + (it.uncontactedBadge || 0) + (it.overdueBadge || 0),
          0
        );
        return (
          <div key={group.id}>
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={!isCollapsed}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-100 hover:text-[#1F1F6B] dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white"
            >
              <span className="flex items-center gap-1.5">
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{group.label}</span>
              </span>
              {isCollapsed && groupAttention > 0 && (
                <span className="rounded bg-[#D9232D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                  {groupAttention}
                </span>
              )}
            </button>

            {!isCollapsed && (
              <div className="mt-1 space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item);
                  const hasUncontacted = typeof item.uncontactedBadge === 'number' && item.uncontactedBadge > 0;
                  const hasOverdue = typeof item.overdueBadge === 'number' && item.overdueBadge > 0;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex min-h-[40px] items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#1F1F6B] text-white dark:bg-[#D9232D]'
                          : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 whitespace-nowrap">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>

                      {(hasUncontacted || hasOverdue) && (
                        <span className="flex items-center gap-1 shrink-0">
                          {hasUncontacted && (
                            <span
                              title={`${item.uncontactedBadge} uncontacted >24h`}
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                active
                                  ? 'bg-white/25 text-white'
                                  : 'bg-[#1F1F6B]/10 text-[#1F1F6B] dark:bg-indigo-950 dark:text-indigo-200'
                              }`}
                            >
                              {item.uncontactedBadge}
                            </span>
                          )}
                          {hasOverdue && (
                            <span
                              title={`${item.overdueBadge} overdue follow-ups`}
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                active
                                  ? 'bg-white text-[#D9232D]'
                                  : 'bg-[#D9232D] text-white'
                              }`}
                            >
                              {item.overdueBadge}
                            </span>
                          )}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0E1A] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-[#0E1222]">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <Link to="/admin" aria-label="SunMedX Admin Dashboard">
            <SunMedXLogo />
          </Link>
          <span className="font-mono text-[11px] font-bold text-[#D9232D]">HUB</span>
        </div>

        {navList}

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
            {user.name}
          </div>
          <div className="truncate text-xs text-slate-600 dark:text-slate-400">
            {user.email} · {user.role}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#0E1222]">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <SunMedXLogo />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 dark:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navList}
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-slate-600 dark:text-slate-400">
                {user.role}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-[#0B0E1A]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 text-slate-800 lg:hidden dark:border-slate-700 dark:text-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm font-bold text-[#1F1F6B] dark:text-white">
              {currentPageLabel}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {canViewHealth && (
              <Link
                to="/admin/health"
                title="View integration health"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                  appsDown > 0
                    ? 'border-[#D9232D]/40 bg-red-50 text-[#D9232D] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    appsDown > 0 ? 'bg-[#D9232D]' : 'bg-[#1F1F6B] dark:bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{appsLive} live</span>
                <span className="text-slate-400">·</span>
                <span className={appsDown > 0 ? 'text-[#D9232D]' : 'text-slate-600 dark:text-slate-400'}>
                  {appsDown} down
                </span>
              </Link>
            )}

            <span className="hidden font-mono text-xs text-slate-600 md:inline dark:text-slate-400">
              IST
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
