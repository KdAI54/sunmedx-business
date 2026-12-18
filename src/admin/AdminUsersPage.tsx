import React, { useCallback, useEffect, useState } from 'react';
import { adminFetch, formatIstDateTimeShort, type AdminRole } from './adminApi';
import { PasswordInput } from './PasswordInput';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  must_change_password: number;
  is_active: number;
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

export const AdminUsersPage: React.FC<{ currentUserId: string }> = ({ currentUserId }) => {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Create user form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>('Team');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, lRes] = await Promise.all([
        adminFetch<{ ok: true; users: UserRow[] }>('/api/admin/users'),
        adminFetch<{ ok: true; logs: AuditLogRow[] }>('/api/admin/audit-logs'),
      ]);
      setUsers(uRes.users);
      setLogs(lRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError('');
    setStatusMsg('');
    try {
      await adminFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, role, password }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setStatusMsg('User created with forced password change on first login.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreating(false);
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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
          Users &amp; Audit Log
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Owner manages accounts, roles (Owner vs Team), and inspects security audit events in IST.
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

      {/* Create User Form */}
      <form
        onSubmit={handleCreateUser}
        className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
      >
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Add Team Member</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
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
            <option value="Team">Team (Leads &amp; Quotes only)</option>
            <option value="Owner">Owner (Full access)</option>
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
        <button
          type="submit"
          disabled={creating}
          className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25]"
        >
          {creating ? 'Creating...' : 'Create User'}
        </button>
      </form>

      {/* Users Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Created</th>
              <th className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-semibold">{u.name}</td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">
                  <select
                    value={u.role}
                    disabled={u.id === currentUserId}
                    onChange={(e) => changeRole(u, e.target.value as AdminRole)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Team">Team</option>
                  </select>
                </td>
                <td className="px-4 py-3 text-xs">
                  {u.is_active === 1 ? 'Active' : 'Inactive'}
                  {u.must_change_password === 1 && ' · Must change password'}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">
                  {formatIstDateTimeShort(u.created_at)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => unlockUser(u)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Unlock
                    </button>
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
