import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { adminFetch, type AdminUser } from './adminApi';
import { AdminAuthScreen } from './AdminAuthScreen';
import { AdminShell } from './AdminShell';
import { AdminDashboardPage } from './AdminDashboardPage';
import { AdminLeadsPage } from './AdminLeadsPage';
import { AdminQuotesPage } from './AdminQuotesPage';
import { AdminFollowupsPage } from './AdminFollowupsPage';
import { AdminNotifyPage } from './AdminNotifyPage';
import { AdminTemplatesPage } from './AdminTemplatesPage';
import { AdminUsersPage } from './AdminUsersPage';
import { AdminSettingsPage } from './AdminSettingsPage';
import { LeadDetailDrawer } from './LeadDetailDrawer';

export const AdminRouter: React.FC = () => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [owners, setOwners] = useState<{ id: string; name: string; email: string; role: string }[]>([]);
  const [pendingFollowupsCount, setPendingFollowupsCount] = useState(0);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('sunmedx_theme') === 'dark';
  });

  // Sync dark mode class
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem('sunmedx_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('sunmedx_theme', 'light');
    }
  }, [isDark]);

  // Set robots noindex & private page title while on /admin
  useEffect(() => {
    document.title = 'SunMedX Admin Portal';
    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const existed = Boolean(robotsMeta);
    const previousContent = robotsMeta?.getAttribute('content') || '';
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, nofollow';

    return () => {
      if (robotsMeta) {
        if (existed) {
          robotsMeta.content = previousContent;
        } else {
          robotsMeta.remove();
        }
      }
    };
  }, []);

  const loadAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await adminFetch<{
        ok: true;
        initialized: boolean;
        envConfigured: boolean;
        authenticated: boolean;
        user: AdminUser | null;
      }>('/api/admin/status');
      setInitialized(res.initialized);
      setEnvConfigured(res.envConfigured);
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  // Load owners & pending follow-up badge once authenticated & password changed
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    adminFetch<{ ok: true; owners: { id: string; name: string; email: string; role: string }[] }>(
      '/api/admin/leads'
    )
      .then((res) => setOwners(res.owners))
      .catch(() => {});

    adminFetch<{ ok: true; pendingFollowupsCount: number }>('/api/admin/dashboard?range=30d')
      .then((res) => setPendingFollowupsCount(res.pendingFollowupsCount))
      .catch(() => {});
  }, [user, refreshToken]);

  async function handleLogout() {
    try {
      await adminFetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setUser(null);
    setActiveLeadId(null);
  }

  if (statusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B0E1A]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1F1F6B] border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    const mode = !initialized && !envConfigured ? 'bootstrap' : 'login';
    return (
      <AdminAuthScreen
        mode={mode}
        onAuthenticated={(authenticatedUser) => {
          setInitialized(true);
          setUser(authenticatedUser);
        }}
      />
    );
  }

  if (user.mustChangePassword) {
    return (
      <AdminAuthScreen
        mode="force_password_change"
        currentUser={user}
        onAuthenticated={(updatedUser) => setUser(updatedUser)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <AdminShell
      user={user}
      pendingFollowupsCount={pendingFollowupsCount}
      isDark={isDark}
      onToggleTheme={() => setIsDark((p) => !p)}
      onLogout={handleLogout}
    >
      <Routes>
        <Route
          path="/"
          element={
            <AdminDashboardPage
              onOpenLead={(id) => setActiveLeadId(id)}
              onPendingCountChange={setPendingFollowupsCount}
            />
          }
        />
        <Route
          path="/leads"
          element={
            <AdminLeadsPage
              currentUser={user}
              onOpenLead={(id) => setActiveLeadId(id)}
              refreshToken={refreshToken}
            />
          }
        />
        <Route
          path="/quotes"
          element={
            <AdminQuotesPage
              onOpenLead={(id) => setActiveLeadId(id)}
              refreshToken={refreshToken}
            />
          }
        />
        <Route
          path="/followups"
          element={
            <AdminFollowupsPage
              onOpenLead={(id) => setActiveLeadId(id)}
              onPendingCountChange={setPendingFollowupsCount}
              refreshToken={refreshToken}
            />
          }
        />
        <Route path="/notify" element={<AdminNotifyPage currentUser={user} />} />
        <Route
          path="/contact"
          element={
            <AdminLeadsPage
              currentUser={user}
              contactOnly
              onOpenLead={(id) => setActiveLeadId(id)}
              refreshToken={refreshToken}
            />
          }
        />
        <Route path="/templates" element={<AdminTemplatesPage />} />
        <Route
          path="/users"
          element={
            user.role === 'Owner' ? (
              <AdminUsersPage currentUserId={user.id} />
            ) : (
              <Navigate to="/admin" replace />
            )
          }
        />
        <Route path="/settings" element={<AdminSettingsPage currentUser={user} />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>

      {activeLeadId && (
        <LeadDetailDrawer
          leadId={activeLeadId}
          currentUser={user}
          owners={owners}
          onClose={() => setActiveLeadId(null)}
          onSelectLead={(id) => setActiveLeadId(id)}
          onChanged={() => setRefreshToken((n) => n + 1)}
        />
      )}
    </AdminShell>
  );
};
