import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type AppRecord,
  type HealthCheckRecord,
} from './adminApi';

interface AdminHealthPageProps {
  currentUser: AdminUser;
}

export const AdminHealthPage: React.FC<AdminHealthPageProps> = ({ currentUser }) => {
  const canCheck = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [checks, setChecks] = useState<HealthCheckRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingAppId, setCheckingAppId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminFetch<{
        ok: true;
        apps: AppRecord[];
        recentChecks: HealthCheckRecord[];
      }>('/api/admin/health');
      setApps(res.apps || []);
      setChecks(res.recentChecks || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load health status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  async function runCheck(appId?: string) {
    if (!canCheck) return;
    setErrorMsg('');
    if (appId) {
      setCheckingAppId(appId);
    } else {
      setCheckingAll(true);
    }
    try {
      await adminFetch('/api/admin/health/check', {
        method: 'POST',
        body: JSON.stringify(appId ? { appId } : {}),
      });
      await loadHealth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Health check failed.');
    } finally {
      setCheckingAll(false);
      setCheckingAppId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Integration Health</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Scheduled <span className="font-mono text-xs">/health</span> pings run every 2 minutes. Owner receives an email alert when a registered app stays down for 10 minutes.
          </p>
        </div>
        {canCheck && (
          <button
            type="button"
            disabled={checkingAll}
            onClick={() => runCheck()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1F1F6B] px-4 text-sm font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checkingAll ? 'animate-spin' : ''}`} />
            <span>{checkingAll ? 'Checking...' : 'Check all now'}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#121629]">
          <Activity className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">No apps to monitor</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((app) => {
            const st = app.health_status || 'unknown';
            const isUp = st === 'up';
            const isDown = st === 'down';
            return (
              <div
                key={app.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">{app.name}</h2>
                      <div className="font-mono text-xs text-slate-500">{app.slug} · {app.status}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                        isUp
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : isDown
                          ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                          : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {isUp && <CheckCircle2 className="h-3 w-3" />}
                      {isDown && <AlertTriangle className="h-3 w-3" />}
                      {!isUp && !isDown && <Clock className="h-3 w-3" />}
                      {isUp ? 'Up' : isDown ? 'Down' : 'Pending'}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <div className="truncate font-mono text-[11px] text-slate-500">{app.url || 'No URL configured'}</div>
                    <div>
                      Last check: <span className="font-mono">{formatIstDateTimeShort(app.last_health_check_at || '')}</span>
                    </div>
                    <div>
                      Response time:{' '}
                      <span className="font-mono tabular-nums">
                        {typeof app.response_time_ms === 'number' && app.response_time_ms > 0
                          ? `${app.response_time_ms} ms`
                          : '-'}
                      </span>
                    </div>
                    {isDown && app.down_since && (
                      <div className="text-red-700 dark:text-red-300">
                        Down since: <span className="font-mono">{formatIstDateTimeShort(app.down_since)}</span>
                      </div>
                    )}
                  </div>
                </div>

                {canCheck && app.url && (
                  <button
                    type="button"
                    disabled={checkingAppId === app.id}
                    onClick={() => runCheck(app.id)}
                    className="mt-4 inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checkingAppId === app.id ? 'animate-spin' : ''}`} />
                    <span>{checkingAppId === app.id ? 'Checking...' : 'Check now'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Recent check history */}
      <div>
        <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">Recent Health Checks</h2>
        {checks.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No health checks recorded yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Checked (IST)</th>
                  <th className="px-4 py-2.5">App</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">HTTP</th>
                  <th className="px-4 py-2.5">Latency</th>
                  <th className="px-4 py-2.5">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-500">
                      {formatIstDateTimeShort(c.checked_at)}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {c.app_slug}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold uppercase ${
                          c.status === 'up'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      {(c.status_code ?? c.http_status) || '-'}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      {typeof c.response_time_ms === 'number' ? `${c.response_time_ms} ms` : '-'}
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-600 dark:text-slate-400">
                      {c.message || c.error_message || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
