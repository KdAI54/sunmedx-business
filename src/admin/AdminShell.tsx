import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  FileEdit,
  FileText,
  Grid,
  Inbox,
  KeyRound,
  LayoutList,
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
  isDark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: AdminRole[];
  badge?: number;
}

export const AdminShell: React.FC<AdminShellProps> = ({
  user,
  pendingFollowupsCount,
  isDark,
  onToggleTheme,
  onLogout,
  children,
}) => {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const allNavItems: NavItem[] = [
    { label: 'Dashboard', to: '/admin', icon: BarChart3, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
    { label: 'Leads', to: '/admin/leads', icon: LayoutList, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
    { label: 'Quotes', to: '/admin/quotes', icon: FileText, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
    {
      label: 'Follow-ups',
      to: '/admin/followups',
      icon: CalendarClock,
      roles: ['Owner', 'Manager', 'Team', 'Read-only'],
      badge: pendingFollowupsCount,
    },
    { label: 'Customers', to: '/admin/customers', icon: Building2, roles: ['Owner', 'Manager', 'Read-only'] },
    { label: 'Waitlist', to: '/admin/waitlist', icon: Bell, roles: ['Owner', 'Manager', 'Read-only'] },
    { label: 'App Registry', to: '/admin/apps', icon: Grid, roles: ['Owner', 'Manager', 'Read-only'] },
    { label: 'Health', to: '/admin/health', icon: Activity, roles: ['Owner', 'Manager', 'Read-only'] },
    { label: 'Integrations', to: '/admin/integrations', icon: KeyRound, roles: ['Owner', 'Manager'] },
    { label: 'Content', to: '/admin/content', icon: FileEdit, roles: ['Owner', 'Manager', 'Read-only'] },
    { label: 'Contact Messages', to: '/admin/contact', icon: Inbox, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
    { label: 'Templates', to: '/admin/templates', icon: Mail, roles: ['Owner', 'Manager'] },
    { label: 'Users & Audit', to: '/admin/users', icon: Users, roles: ['Owner'] },
    { label: 'Settings', to: '/admin/settings', icon: Settings, roles: ['Owner', 'Manager', 'Team', 'Read-only'] },
  ];
  const navItems = allNavItems.filter((item) => item.roles.includes(user.role));

  const navList = (
    <nav aria-label="Admin sidebar" className="flex-1 space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={`flex min-h-[42px] items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors ${
              active
                ? 'bg-[#1F1F6B] text-white dark:bg-[#D9232D]'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
            }`}
          >
            <span className="flex items-center gap-3 whitespace-nowrap">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[#D9232D] text-white'
                }`}
              >
                {item.badge}
              </span>
            )}
          </Link>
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
          <span className="font-mono text-[11px] font-semibold text-[#D9232D]">ADMIN</span>
        </div>

        {navList}

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
            {user.name}
          </div>
          <div className="truncate text-xs text-slate-500 dark:text-slate-400">
            {user.email} · {user.role}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#0E1222]">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <SunMedXLogo />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navList}
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {user.role}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"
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
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-[#0B0E1A]/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm font-semibold text-[#1F1F6B] dark:text-white">
              {navItems.find((n) => n.to === pathname)?.label || 'Admin Portal'}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden font-mono text-xs text-slate-500 sm:inline dark:text-slate-400">
              All times IST
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
