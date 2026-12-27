import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  isExpressBackendActive,
  type AdminUser,
} from './adminApi';
import { exportNotifyCsvFromFirestore } from './firebaseAdminAdapter';
import { isFirebaseConfigured } from '../lib/firebase';

interface NotifySignup {
  id: string;
  email: string;
  hospital: string;
  modules: string[];
  created_at: string;
}

export const AdminNotifyPage: React.FC<{ currentUser: AdminUser }> = ({ currentUser }) => {
  const [signups, setSignups] = useState<NotifySignup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    adminFetch<{ ok: true; signups: NotifySignup[] }>('/api/admin/notify')
      .then((res) => setSignups(res.signups))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load notify list.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Coming Soon Notify List
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Hospital teams who subscribed for launch updates on the Coming Soon page.
          </p>
        </div>

        {(currentUser.role === 'Owner' || currentUser.role === 'Manager') && (
          !isExpressBackendActive() && isFirebaseConfigured ? (
            <button
              type="button"
              onClick={() => {
                exportNotifyCsvFromFirestore().catch((err) =>
                  setError(err instanceof Error ? err.message : 'Unable to export CSV.')
                );
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          ) : (
            <a
              href="/api/admin/notify/export"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </a>
          )
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]" />
      ) : signups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121629]">
          <p className="text-base font-semibold text-[#1F1F6B] dark:text-white">
            No notification signups yet
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Hospital / Clinic</th>
                <th className="px-4 py-3 font-semibold">Modules Selected</th>
                <th className="px-4 py-3 font-semibold">Signed Up (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums dark:divide-slate-800">
              {signups.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium">{item.email}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {item.hospital || '-'}
                  </td>
                  <td className="px-4 py-3 text-xs">{item.modules.join(' · ')}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {formatIstDateTimeShort(item.created_at)}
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
