import React, { useCallback, useEffect, useState } from 'react';
import {
  adminFetch,
  formatIstDateTimeShort,
  isExpressBackendActive,
  type AdminRole,
  type AppRecord,
} from './adminApi';
import { PasswordInput } from './PasswordInput';
import { isFirebaseConfigured } from '../lib/firebase';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  must_change_password: number;
  is_active: number;
  totp_enabled?: boolean;
  app_access_grants?: string[];
  sso_provider?: string;
  sso_subject?: string;
  created_at: string;
}

interface PendingRow {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  ist_time: string;
}

const ALL_ROLES: AdminRole[] = ['Owner', 'Manager', 'Team', 'Read-only'];

export const AdminUsersPage: React.FC<{ currentUserId: string }> = ({ currentUserId }) => {
  const useFirebaseMode = !isExpressBackendActive() && isFirebaseConfigured;
  const [users, setUsers] = useState<UserRow[]>([]);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [pending, setPending] = useState<PendingRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Create user form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>('Team');
  const [password, setPassword] = useState('');
  const [grants, setGrants] = useState<string[]>([]);
  const [ssoProvider, setSsoProvider] = useState('');
  const [ssoSubject, setSsoSubject] = useState('');
  const [creating, setCreating] = useState(false);

  // GDPR Person Data Erasure
  const [eraseEmail, setEraseEmail] = useState('');
  const [erasePhone, setErasePhone] = useState('');
  const [erasing, setErasing] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const promises: Promise<unknown>[] = [
        adminFetch<{ ok: true; users: UserRow[] }>('/api/admin/users'),
        adminFetch<{ ok: true; logs: AuditLogRow[] }>('/api/admin/audit-logs'),
      ];
      if (!useFirebaseMode) {
        promises.push(adminFetch<{ ok: true; apps: AppRecord[] }>('/api/admin/apps'));
      } else {
        promises.push(adminFetch<{ ok: true; pending: PendingRow[] }>('/api/admin/pending-access'));
      }
      const results = (await Promise.all(promises)) as [
        { ok: true; users: UserRow[] },
        { ok: true; logs: AuditLogRow[] },
        { ok: true; apps?: AppRecord[]; pending?: PendingRow[] },
      ];
      setUsers(results[0].users);
      setLogs(results[1].logs);
      if (!useFirebaseMode) {
        setApps(results[2]?.apps || []);
      } else {
        setPending(results[2]?.pending || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [useFirebaseMode]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function toggleNewGrant(slug: string) {
    setGrants((prev) => (prev.includes(slug) ? prev.filter((g) => g !== slug) : [...prev, slug]));
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError('');
    setStatusMsg('');
    try {
      await adminFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          role,
          password,
          appAccessGrants: grants,
          ssoProvider: ssoProvider.trim(),
          ssoSubject: ssoSubject.trim(),
        }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setGrants([]);
      setSsoProvider('');
      setSsoSubject('');
      setStatusMsg('User created with forced password change on first login.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  }

  async function approvePending(p: PendingRow, grantRole: AdminRole) {
    setError('');
    setStatusMsg('');
    try {
      await adminFetch(`/api/admin/pending-access/${encodeURIComponent(p.id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({ role: grantRole }),
      });
      setStatusMsg(`Approved ${p.email} as ${grantRole}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve user.');
    }
  }

  async function dismissPending(p: PendingRow) {
    setError('');
    try {
      await adminFetch(`/api/admin/pending-access/${encodeURIComponent(p.id)}`, {
        method: 'DELETE',
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dismiss request.');
    }
  }

  async function toggleActive(u: UserRow) {
    try {
      await adminFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: u.is_active !== 1 }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  }

  async function changeRole(u: UserRow, nextRole: AdminRole) {
    try {
      await adminFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  }

  async function toggleUserAppGrant(u: UserRow, appSlug: string) {
    const current = Array.isArray(u.app_access_grants) ? u.app_access_grants : [];
    const next = current.includes(appSlug)
      ? current.filter((s) => s !== appSlug)
      : [...current, appSlug];
    try {
      await adminFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ appAccessGrants: next }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update app access grant.');
    }
  }

  async function unlockUser(u: UserRow) {
    setError('');
    setStatusMsg('');
    try {
      await adminFetch(`/api/admin/users/${encodeURIComponent(u.id)}/unlock`, {
        method: 'POST',
      });
      setStatusMsg(`Unlocked login attempts for ${u.email}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock account.');
    }
  }

  async function resetTotp(u: UserRow) {
    setError('');
    setStatusMsg('');
    try {
      await adminFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ resetTotp: true }),
      });
      setStatusMsg(`Reset 2FA for ${u.email}. They will be prompted to set up 2FA on next login.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset 2FA.');
    }
  }

  async function handleErasePersonData(e: React.FormEvent) {
    e.preventDefault();
    setErasing(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await adminFetch<{
        ok: true;
        deleted: { leads: number; customers: number; waitlist: number };
      }>('/api/admin/privacy/erase', {
        method: 'POST',
        body: JSON.stringify({ email: eraseEmail.trim(), phone: erasePhone.trim() }),
      });
      setEraseEmail('');
      setErasePhone('');
      setStatusMsg(
        `Erased ${res.deleted.leads} lead(s), ${res.deleted.customers} customer(s), and ${res.deleted.waitlist} waitlist entry(s). Audit entry recorded.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to erase person data.');
    } finally {
      setErasing(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
          Users, Privacy &amp; Audit Log
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Owner manages accounts, roles (Owner, Manager, Team, Read-only), per-app access grants, future single sign-on metadata, data erasure requests, and security audit events in IST.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}

      {useFirebaseMode ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
          <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
            Adding Team Members (Firebase Sign-In)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Have a team member open <span className="font-mono">/admin</span>, sign in with Google, and click <strong>Request Team Access</strong>.
          </p>
          {pending.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Name</th>
                    <th className="px-4 py-2.5 font-semibold">Email</th>
                    <th className="px-4 py-2.5 font-semibold">Requested (IST)</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pending.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                      <td className="px-4 py-2.5">{p.email}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">
                        {formatIstDateTimeShort(p.created_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => approvePending(p, 'Team')}
                            className="rounded-lg bg-[#1F1F6B] px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Approve Team
                          </button>
                          <button
                            type="button"
                            onClick={() => approvePending(p, 'Owner')}
                            className="rounded-lg bg-[#D9232D] px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Approve Owner
                          </button>
                          <button
                            type="button"
                            onClick={() => dismissPending(p)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                          >
                            Dismiss
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <form
          onSubmit={handleCreateUser}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
        >
          <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Add Team Member</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="Owner">Owner (Full access + 2FA)</option>
              <option value="Manager">Manager (Hub ops &amp; exports)</option>
              <option value="Team">Team (Leads &amp; Quotes only)</option>
              <option value="Read-only">Read-only (View only)</option>
            </select>
            <PasswordInput
              required
              minLength={10}
              placeholder="Temp password (min 10 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Future SSO Provider (metadata only, e.g. google)"
              value={ssoProvider}
              onChange={(e) => setSsoProvider(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="text"
              placeholder="Future SSO Subject ID (metadata only)"
              value={ssoSubject}
              onChange={(e) => setSsoSubject(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          {apps.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Per-app access grants:
              </span>
              {apps.map((app) => (
                <label key={app.slug} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={grants.includes(app.slug)}
                    onChange={() => toggleNewGrant(app.slug)}
                  />
                  <span>{app.name}</span>
                </label>
              ))}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25]"
          >
            {creating ? 'Creating...' : 'Create User'}
          </button>
        </form>
      )}

      {/* Users Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <tr>
              <th className="px-4 py-3 font-semibold">Name &amp; Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">2FA / Status</th>
              <th className="px-4 py-3 font-semibold">App Access Grants</th>
              <th className="px-4 py-3 font-semibold">SSO Meta</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-4 py-3">
                  <select
                    value={u.role}
                    disabled={u.id === currentUserId}
                    onChange={(e) => changeRole(u, e.target.value as AdminRole)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-xs">
                  <div>{u.is_active === 1 ? 'Active' : 'Inactive'}</div>
                  <div className="text-[11px] text-slate-500">
                    {u.totp_enabled ? '2FA Enabled' : u.role === 'Owner' ? '2FA Pending' : '2FA Optional'}
                    {u.must_change_password === 1 ? ' · Change password' : ''}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs">
                  {apps.length === 0 ? (
                    <span className="text-slate-400">
                      {(u.app_access_grants || []).join(', ') || '-'}
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {apps.map((app) => (
                        <label key={app.slug} className="inline-flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={(u.app_access_grants || []).includes(app.slug)}
                            onChange={() => toggleUserAppGrant(u, app.slug)}
                          />
                          <span>{app.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                  {u.sso_provider || u.sso_subject
                    ? `${u.sso_provider || '-'}:${u.sso_subject || '-'}`
                    : '-'}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    {!useFirebaseMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => unlockUser(u)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          Unlock
                        </button>
                        {u.totp_enabled && (
                          <button
                            type="button"
                            onClick={() => resetTotp(u)}
                            className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                          >
                            Reset 2FA
                          </button>
                        )}
                      </>
                    )}
                    {u.id !== currentUserId && (
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        {u.is_active === 1 ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* GDPR Person Data Erasure (Owner only) */}
      {!useFirebaseMode && (
        <form
          onSubmit={handleErasePersonData}
          className="space-y-4 rounded-2xl border border-red-200 bg-red-50/40 p-6 dark:border-red-900/50 dark:bg-red-950/20"
        >
          <div>
            <h2 className="text-lg font-bold text-[#D9232D]">
              Delete Person&apos;s Data (Privacy / GDPR Request)
            </h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              Permanently deletes matching leads, customer entries, waitlist signups, and message logs by email or phone number. Every deletion writes an immutable audit log entry.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="email"
              placeholder="Email address"
              value={eraseEmail}
              onChange={(e) => setEraseEmail(e.target.value)}
              className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-900/60 dark:bg-slate-900"
            />
            <input
              type="text"
              placeholder="Phone number (optional)"
              value={erasePhone}
              onChange={(e) => setErasePhone(e.target.value)}
              className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-900/60 dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={erasing || (!eraseEmail.trim() && !erasePhone.trim())}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
            >
              {erasing ? 'Erasing...' : 'Erase Matching Data'}
            </button>
          </div>
        </form>
      )}

      {/* Audit Logs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
          Audit Log (Latest 200 events)
        </h2>
        {loading ? (
          <div className="mt-4 h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-semibold">IST Time</th>
                  <th className="py-2 pr-3 font-semibold">User</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 pr-3 font-semibold">Target</th>
                  <th className="py-2 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{log.ist_time}</td>
                    <td className="py-2 pr-3 font-sans font-medium">{log.actor_email}</td>
                    <td className="py-2 pr-3 font-semibold text-[#1F1F6B] dark:text-slate-200">
                      {log.action}
                    </td>
                    <td className="py-2 pr-3">{log.target_id || '-'}</td>
                    <td className="py-2 font-sans text-slate-600 dark:text-slate-300">
                      {log.details || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

