import React, { useState } from 'react';
import { AlertCircle, Lock, ShieldCheck } from 'lucide-react';
import { SunMedXLogo } from '../components/SunMedXLogo';
import { adminFetch, type AdminUser } from './adminApi';

interface AdminAuthScreenProps {
  mode: 'bootstrap' | 'login' | 'force_password_change';
  currentUser?: AdminUser | null;
  onAuthenticated: (user: AdminUser) => void;
  onLogout?: () => void;
}

export const AdminAuthScreen: React.FC<AdminAuthScreenProps> = ({
  mode,
  currentUser,
  onAuthenticated,
  onLogout,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      if (mode === 'bootstrap') {
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        onAuthenticated(res.user);
      } else if (mode === 'login') {
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.user);
      } else {
        if (newPassword !== confirmPassword) {
          throw new Error('New passwords do not match.');
        }
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none focus:ring-2 focus:ring-[#1F1F6B]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-[#0B0E1A]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
        <div className="flex items-center justify-between">
          <SunMedXLogo />
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5 text-[#D9232D]" />
            <span>Private Portal</span>
          </span>
        </div>

        <h1 className="mt-6 text-2xl font-bold text-[#1F1F6B] dark:text-white">
          {mode === 'bootstrap'
            ? 'First-Run Owner Setup'
            : mode === 'force_password_change'
            ? 'Change Initial Password'
            : 'Admin Sign In'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          {mode === 'bootstrap'
            ? 'Create the initial Owner account for the SunMedX admin dashboard. This setup locks permanently once created.'
            : mode === 'force_password_change'
            ? `Signed in as ${currentUser?.email}. Set a new personal password (minimum 10 characters) before continuing.`
            : 'Sign in with your SunMedX team email and password. Sessions expire after 8 hours.'}
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'bootstrap' && (
            <div>
              <label htmlFor="admin-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Owner Full Name
              </label>
              <input
                id="admin-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
                className={inputClass}
              />
            </div>
          )}

          {(mode === 'bootstrap' || mode === 'login') && (
            <>
              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Email Address
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@sunmedx.com"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  minLength={mode === 'bootstrap' ? 10 : 1}
                  autoComplete={mode === 'bootstrap' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'bootstrap' ? 'Minimum 10 characters' : 'Enter your password'}
                  className={inputClass}
                />
              </div>
            </>
          )}

          {mode === 'force_password_change' && (
            <>
              <div>
                <label htmlFor="curr-pw" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Current Password
                </label>
                <input
                  id="curr-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="new-pw" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  New Password (min 10 characters)
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="confirm-pw" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Confirm New Password
                </label>
                <input
                  id="confirm-pw"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#D9232D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#B81C25] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              {submitting
                ? 'Verifying...'
                : mode === 'bootstrap'
                ? 'Create Owner Account'
                : mode === 'force_password_change'
                ? 'Update Password & Continue'
                : 'Sign In to Dashboard'}
            </span>
          </button>

          {mode === 'force_password_change' && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Sign out
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
