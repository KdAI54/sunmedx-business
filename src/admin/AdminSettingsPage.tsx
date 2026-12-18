import React, { useEffect, useState } from 'react';
import { adminFetch, type AdminUser } from './adminApi';

interface PortalConfigStatus {
  emailProvider: string;
  leadAlertConfigured: boolean;
  demoSeedingEnabled: boolean;
  sessionTimeoutHours: number;
  lockoutPolicy: string;
}

export const AdminSettingsPage: React.FC<{ currentUser: AdminUser }> = ({ currentUser }) => {
  const [config, setConfig] = useState<PortalConfigStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    adminFetch<{ ok: true; config: PortalConfigStatus }>('/api/admin/settings')
      .then((res) => setConfig(res.config))
      .catch(() => {});
  }, []);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await adminFetch('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatusMsg('Password updated cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900';

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage your account security and review portal notification settings.
        </p>
      </div>

      {/* Password Update */}
      <form
        onSubmit={handleChangePassword}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
      >
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Change Password</h2>
        <p className="text-xs text-slate-500">
          Account: {currentUser.email} ({currentUser.role})
        </p>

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

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Current Password
          </label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            New Password (min 10 characters)
          </label>
          <input
            type="password"
            required
            minLength={10}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Confirm New Password
          </label>
          <input
            type="password"
            required
            minLength={10}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1F1F6B] px-5 text-xs font-semibold text-white hover:bg-[#171754]"
        >
          {saving ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      {/* Security & Integration Overview */}
      {config && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
          <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
            Portal Configuration Overview
          </h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500">Email Provider</dt>
              <dd className="font-semibold">{config.emailProvider}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500">Lead Alert Recipient Configured</dt>
              <dd className="font-semibold">{config.leadAlertConfigured ? 'Yes' : 'No'}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500">Session Timeout</dt>
              <dd className="font-mono font-semibold">{config.sessionTimeoutHours} hours</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500">Login Lockout Policy</dt>
              <dd className="font-semibold">{config.lockoutPolicy}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">SEED_DEMO Flag</dt>
              <dd className="font-mono font-semibold">{config.demoSeedingEnabled ? 'true' : 'false'}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
};
