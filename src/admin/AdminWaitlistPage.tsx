import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, Download } from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type AppRecord,
  type WaitlistRecord,
} from './adminApi';

interface AdminWaitlistPageProps {
  currentUser: AdminUser;
}

export const AdminWaitlistPage: React.FC<AdminWaitlistPageProps> = ({ currentUser }) => {
  const canExport = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const [signups, setSignups] = useState<WaitlistRecord[]>([]);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [appFilter, setAppFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadWaitlist = useCallback(async (slug: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = slug ? `?appSlug=${encodeURIComponent(slug)}` : '';
      const res = await adminFetch<{ ok: true; signups: WaitlistRecord[] }>(
        `/api/admin/waitlist${qs}`
      );
      setSignups(res.signups || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load waitlist.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWaitlist(appFilter);
  }, [appFilter, loadWaitlist]);

  useEffect(() => {
    adminFetch<{ ok: true; apps: AppRecord[] }>('/api/admin/apps')
      .then((res) => setApps(res.apps || []))
      .catch(() => {});
  }, []);

  async function handleExportCsv() {
    if (!canExport) return;
    setExporting(true);
    setErrorMsg('');
    try {
      const qs = appFilter ? `?appSlug=${encodeURIComponent(appFilter)}` : '';
      const resp = await fetch(`/api/admin/waitlist/export${qs}`, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!resp.ok) {
        throw new Error(`Export failed (${resp.status}).`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sunmedx-waitlist${appFilter ? `-${appFilter}` : ''}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Waitlist</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Notify-me signups grouped by digital solution, with recorded consent flags.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={appFilter}
            onChange={(e) => setAppFilter(e.target.value)}
            aria-label="Filter by digital solution"
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#121629] dark:text-white"
          >
            <option value="">All digital solutions</option>
            {apps.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.name} ({a.status})
              </option>
            ))}
          </select>
          {canExport && (
            <button
              type="button"
              disabled={exporting || signups.length === 0}
              onClick={handleExportCsv}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1F1F6B] px-4 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : signups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#121629]">
          <Bell className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">No waitlist signups yet</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Visitors using the &ldquo;Notify me&rdquo; form on Coming Soon solutions will appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Hospital / Org</th>
                <th className="px-4 py-3">App Slug</th>
                <th className="px-4 py-3">Consent</th>
                <th className="px-4 py-3">Signed up (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {signups.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{s.email}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{s.hospital || '-'}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-[#1F1F6B] dark:bg-indigo-950 dark:text-indigo-200">
                      {s.app_slug || 'general'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {s.consent ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Yes
                      </span>
                    ) : (
                      <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        No
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {formatIstDateTimeShort(s.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
