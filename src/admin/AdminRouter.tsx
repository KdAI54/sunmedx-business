import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  adminFetch,
  isExpressBackendActive,
  setExpressBackendActive,
  type AdminUser,
} from './adminApi';
import { AdminAuthScreen } from './AdminAuthScreen';
import { AdminShell } from './AdminShell';
import { AdminDashboardPage, type DashboardShellMetrics } from './AdminDashboardPage';
import { AdminLeadsPage } from './AdminLeadsPage';
import { AdminPipelinePage } from './AdminPipelinePage';
import { AdminTemplatesPage } from './AdminTemplatesPage';
import { AdminUsersPage } from './AdminUsersPage';
import { AdminSettingsPage } from './AdminSettingsPage';
import { AdminAppsPage } from './AdminAppsPage';
import { AdminCustomersPage } from './AdminCustomersPage';
import { AdminWaitlistPage } from './AdminWaitlistPage';
import { AdminHealthPage } from './AdminHealthPage';
import { AdminIntegrationsPage } from './AdminIntegrationsPage';
import { AdminContentPage } from './AdminContentPage';
import { AdminDocsPage } from './AdminDocsPage';
import { LeadDetailDrawer } from './LeadDetailDrawer';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  ensureFirebaseInitialized,
  isFirebaseConfigured,
  missingFirebaseEnvVars,
} from '../lib/firebase';
import { resolveFirebaseAdminUser } from './firebaseAdminAdapter';

export const AdminRouter: React.FC = () => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [firebaseReady, setFirebaseReady] = useState(isFirebaseConfigured);
  const [backendError, setBackendError] = useState('');
  const [initialized, setInitialized] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [accessDeniedInfo, setAccessDeniedInfo] = useState<{
    email: string;
    emailVerified: boolean;
    pendingRequested: boolean;
  } | null>(null);
  const [owners, setOwners] = useState<{ id: string; name: string; email: string; role: string }[]>([]);
  const [pendingFollowupsCount, setPendingFollowupsCount] = useState(0);
  const [uncontactedCount, setUncontactedCount] = useState(0);
  const [overdueFollowupsCount, setOverdueFollowupsCount] = useState(0);
  const [appsLive, setAppsLive] = useState(0);
  const [appsDown, setAppsDown] = useState(0);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const handleMetricsChange = useCallback((m: DashboardShellMetrics) => {
    setPendingFollowupsCount(m.pendingFollowupsCount);
    setUncontactedCount(m.uncontactedCount);
    setOverdueFollowupsCount(m.overdueFollowupsCount);
    setAppsLive(m.appsLive);
    setAppsDown(m.appsDown);
  }, []);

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

  const probeExpressStatus = useCallback(async (): Promise<{
    ok: true;
    initialized: boolean;
    envConfigured: boolean;
    authenticated: boolean;
    user: AdminUser | null;
  } | null> => {
    try {
      const resp = await fetch('/api/admin/status', {
        credentials: 'include',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const ct = resp.headers.get('content-type') || '';
      if (!resp.ok || !ct.includes('application/json')) return null;
      const data = await resp.json().catch(() => null);
      if (data && data.ok === true) {
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const loadAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setBackendError('');
    try {
      const expressStatus = await probeExpressStatus();
      if (expressStatus) {
        setExpressBackendActive(true);
        setInitialized(Boolean(expressStatus.initialized));
        setEnvConfigured(Boolean(expressStatus.envConfigured));
        setUser(expressStatus.user);
        setAccessDeniedInfo(null);
        return;
      }

      setExpressBackendActive(false);
      const ready = await ensureFirebaseInitialized();
      setFirebaseReady(ready);
      if (ready && auth) {
        const resolved = await resolveFirebaseAdminUser(auth.currentUser);
        setInitialized(true);
        setEnvConfigured(true);
        setUser(resolved.user);
        setAccessDeniedInfo(
          resolved.accessDenied
            ? {
                email: auth.currentUser?.email || '',
                emailVerified: resolved.emailVerified,
                pendingRequested: resolved.pendingRequested,
              }
            : null
        );
        return;
      }

      throw new Error(
        'Admin API endpoint returned HTML instead of JSON. Make sure the Node.js server (server.ts) is running for this domain.'
      );
    } catch (err) {
      setUser(null);
      setBackendError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the admin backend server.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, [probeExpressStatus]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const expressStatus = await probeExpressStatus();
      if (!active) return;

      if (expressStatus) {
        setExpressBackendActive(true);
        setInitialized(Boolean(expressStatus.initialized));
        setEnvConfigured(Boolean(expressStatus.envConfigured));
        setUser(expressStatus.user);
        setAccessDeniedInfo(null);
        setBackendError('');
        setStatusLoading(false);
        return;
      }

      setExpressBackendActive(false);
      const ready = await ensureFirebaseInitialized();
      if (!active) return;
      setFirebaseReady(ready);
      if (ready && auth) {
        unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
          setStatusLoading(true);
          setBackendError('');
          try {
            const resolved = await resolveFirebaseAdminUser(fbUser);
            setInitialized(true);
            setEnvConfigured(true);
            setUser(resolved.user);
            setAccessDeniedInfo(
              resolved.accessDenied
                ? {
                    email: fbUser?.email || '',
                    emailVerified: resolved.emailVerified,
                    pendingRequested: resolved.pendingRequested,
                  }
                : null
            );
          } catch (err) {
            setUser(null);
            setBackendError(err instanceof Error ? err.message : 'Unable to verify admin access.');
          } finally {
            setStatusLoading(false);
          }
        });
        return;
      }
      loadAuthStatus();
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadAuthStatus, probeExpressStatus]);

  // Load owners & pending follow-up badge once authenticated, password changed & Owner 2FA enabled
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    if (isExpressBackendActive() && user.role === 'Owner' && !user.totpEnabled) return;

    adminFetch<{ ok: true; owners: { id: string; name: string; email: string; role: string }[] }>(
      '/api/admin/leads'
    )
      .then((res) => setOwners(res.owners))
      .catch(() => {});

    adminFetch<{
      ok: true;
      pendingFollowupsCount: number;
      overdueFollowupsCount?: number;
      kpis?: {
        uncontactedOver24h?: number;
        appsLive?: number;
        appsDown?: number;
        overdueFollowupsCount?: number;
      };
    }>('/api/admin/dashboard?range=30d')
      .then((res) => {
        setPendingFollowupsCount(res.pendingFollowupsCount || 0);
        setUncontactedCount(res.kpis?.uncontactedOver24h || 0);
        setOverdueFollowupsCount(res.overdueFollowupsCount ?? res.kpis?.overdueFollowupsCount ?? 0);
        setAppsLive(res.kpis?.appsLive ?? 0);
        setAppsDown(res.kpis?.appsDown ?? 0);
      })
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

  if (backendError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-[#0B0E1A]">
        <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm sm:p-8 dark:border-red-900/60 dark:bg-[#121629]">
          <h1 className="text-xl font-bold text-[#1F1F6B] dark:text-white">
            {!firebaseReady ? 'Firebase Config Missing in This Deployment' : 'Admin Server Unavailable'}
          </h1>
          {!firebaseReady ? (
            <>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                This deployment could not find Firebase Web configuration (because <span className="font-mono">firebase-applet-config.json</span> is gitignored). Add these variables in <strong>Cloudflare → Workers &amp; Pages → your project → Settings → Builds → Variables and secrets</strong> (and redeploy), or add them under <strong>Settings → Variables and Secrets</strong> (Worker runtime):
              </p>
              <ul className="mt-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                {(missingFirebaseEnvVars.length > 0
                  ? missingFirebaseEnvVars
                  : [
                      'VITE_FIREBASE_API_KEY',
                      'VITE_FIREBASE_AUTH_DOMAIN',
                      'VITE_FIREBASE_PROJECT_ID',
                      'VITE_FIREBASE_APP_ID',
                      'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
                    ]
                ).map((key) => (
                  <li key={key} className="flex items-center justify-between gap-2">
                    <span>{key}</span>
                    <span className="text-[11px] font-sans font-semibold text-[#D9232D]">Missing</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Note: After saving build variables, trigger a fresh deployment. Also make sure your Cloudflare domain is added under Firebase Console → Authentication → Settings → Authorized domains.
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {backendError}
              </p>
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Make sure your Cloudflare domain is added under Firebase Console → Authentication → Settings → Authorized domains, and that you have pushed and redeployed the latest build.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={loadAuthStatus}
            className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25]"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!user && accessDeniedInfo) {
    return (
      <AdminAuthScreen
        mode="access_denied"
        signedInEmail={accessDeniedInfo.email}
        emailVerified={accessDeniedInfo.emailVerified}
        pendingRequested={accessDeniedInfo.pendingRequested}
        onAuthenticated={(authenticatedUser) => {
          setAccessDeniedInfo(null);
          setUser(authenticatedUser);
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (!user) {
    const mode = !initialized && !envConfigured ? 'bootstrap' : 'login';
    return (
      <AdminAuthScreen
        mode={mode}
        onAuthenticated={(authenticatedUser) => {
          setInitialized(true);
          setAccessDeniedInfo(null);
          setUser(authenticatedUser);
        }}
        onAccessDenied={(info) => setAccessDeniedInfo(info)}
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

  if (isExpressBackendActive() && user.role === 'Owner' && !user.totpEnabled) {
    return (
      <AdminAuthScreen
        mode="totp_setup"
        currentUser={user}
        onAuthenticated={(updatedUser) => setUser(updatedUser)}
        onLogout={handleLogout}
      />
    );
  }

  const canManageOps = user.role === 'Owner' || user.role === 'Manager';
  const canViewOps = canManageOps || user.role === 'Read-only';

  return (
    <AdminShell
      user={user}
      pendingFollowupsCount={pendingFollowupsCount}
      uncontactedCount={uncontactedCount}
      overdueFollowupsCount={overdueFollowupsCount}
      appsLive={appsLive}
      appsDown={appsDown}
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
              onMetricsChange={handleMetricsChange}
            />
          }
        />
        <Route
          path="/pipeline"
          element={
            <AdminPipelinePage
              currentUser={user}
              onOpenLead={(id) => setActiveLeadId(id)}
              onPendingCountChange={setPendingFollowupsCount}
              onChanged={() => setRefreshToken((n) => n + 1)}
              refreshToken={refreshToken}
            />
          }
        />
        <Route path="/leads" element={<Navigate to="/admin/pipeline?tab=leads" replace />} />
        <Route path="/quotes" element={<Navigate to="/admin/pipeline?tab=quotes" replace />} />
        <Route path="/followups" element={<Navigate to="/admin/pipeline?tab=followups" replace />} />
        <Route
          path="/customers"
          element={canViewOps ? <AdminCustomersPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
        <Route
          path="/waitlist"
          element={canViewOps ? <AdminWaitlistPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
        <Route path="/notify" element={<Navigate to="/admin/waitlist" replace />} />
        <Route
          path="/apps"
          element={canViewOps ? <AdminAppsPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
        <Route
          path="/health"
          element={canViewOps ? <AdminHealthPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
        <Route
          path="/integrations"
          element={canManageOps ? <AdminIntegrationsPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
        <Route
          path="/content"
          element={canViewOps ? <AdminContentPage currentUser={user} /> : <Navigate to="/admin" replace />}
        />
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
        <Route
          path="/templates"
          element={canManageOps ? <AdminTemplatesPage /> : <Navigate to="/admin" replace />}
        />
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
        <Route path="/docs" element={<AdminDocsPage currentRole={user.role} />} />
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
