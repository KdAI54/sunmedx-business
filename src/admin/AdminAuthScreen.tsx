import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { SunMedXLogo } from '../components/SunMedXLogo';
import { adminFetch, isExpressBackendActive, type AdminUser } from './adminApi';
import { PasswordInput } from './PasswordInput';
import {
  resolveFirebaseAdminUser,
  signInAdminWithEmail,
  signInAdminWithGoogle,
  submitAccessRequest,
} from './firebaseAdminAdapter';
import { isFirebaseConfigured } from '../lib/firebase';

interface AdminAuthScreenProps {
  mode: 'bootstrap' | 'login' | 'force_password_change' | 'totp_setup' | 'access_denied';
  currentUser?: AdminUser | null;
  signedInEmail?: string;
  emailVerified?: boolean;
  pendingRequested?: boolean;
  onAuthenticated: (user: AdminUser) => void;
  onAccessDenied?: (info: { email: string; emailVerified: boolean; pendingRequested: boolean }) => void;
  onLogout?: () => void;
}

export const AdminAuthScreen: React.FC<AdminAuthScreenProps> = ({
  mode,
  currentUser,
  signedInEmail = '',
  emailVerified = true,
  pendingRequested = false,
  onAuthenticated,
  onAccessDenied,
  onLogout,
}) => {
  const useFirebaseAuth = !isExpressBackendActive() && isFirebaseConfigured;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpChallengeToken, setTotpChallengeToken] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [requestSent, setRequestSent] = useState(pendingRequested);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (mode !== 'totp_setup') return;
    setErrorMsg('');
    adminFetch<{ ok: true; secret: string; otpauthUri: string }>('/api/admin/2fa/setup', {
      method: 'POST',
    })
      .then((res) => {
        setTotpSecret(res.secret);
        setTotpUri(res.otpauthUri);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start 2FA setup.');
      });
  }, [mode]);

  async function handleGoogleSignIn() {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      const fbUser = await signInAdminWithGoogle();
      const resolved = await resolveFirebaseAdminUser(fbUser);
      if (resolved.user) {
        onAuthenticated(resolved.user);
      } else {
        onAccessDenied?.({
          email: fbUser.email || '',
          emailVerified: fbUser.emailVerified,
          pendingRequested: resolved.pendingRequested,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!message.includes('popup-closed-by-user')) {
        setErrorMsg(message);
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleRequestAccess() {
    setErrorMsg('');
    setSubmitting(true);
    try {
      await submitAccessRequest();
      setRequestSent(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send access request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopySecret() {
    if (!totpSecret) return;
    try {
      await navigator.clipboard.writeText(totpSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      if (mode === 'totp_setup') {
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/2fa/enable', {
          method: 'POST',
          body: JSON.stringify({ code: totpCode.trim() }),
        });
        onAuthenticated(res.user);
        return;
      }

      if (totpChallengeToken) {
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/login/verify-2fa', {
          method: 'POST',
          body: JSON.stringify({ challengeToken: totpChallengeToken, code: totpCode.trim() }),
        });
        setTotpChallengeToken('');
        setTotpCode('');
        onAuthenticated(res.user);
        return;
      }

      if (useFirebaseAuth && mode === 'login') {
        const fbUser = await signInAdminWithEmail(email, password);
        const resolved = await resolveFirebaseAdminUser(fbUser);
        if (resolved.user) {
          onAuthenticated(resolved.user);
        } else {
          onAccessDenied?.({
            email: fbUser.email || '',
            emailVerified: fbUser.emailVerified,
            pendingRequested: resolved.pendingRequested,
          });
        }
        return;
      }

      if (mode === 'bootstrap') {
        const res = await adminFetch<{ ok: true; user: AdminUser }>('/api/admin/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        onAuthenticated(res.user);
      } else if (mode === 'login') {
        const res = await adminFetch<{
          ok: true;
          requiresTotp?: boolean;
          challengeToken?: string;
          user?: AdminUser;
        }>('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.requiresTotp && res.challengeToken) {
          setTotpChallengeToken(res.challengeToken);
          setTotpCode('');
          return;
        }
        if (res.user) {
          onAuthenticated(res.user);
        }
      } else if (mode === 'force_password_change') {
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
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-in is not enabled in Firebase Authentication yet. Use "Sign in with Google" above, or enable Email/Password under Firebase Console → Authentication → Sign-in method.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setErrorMsg('Invalid email or password.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none focus:ring-2 focus:ring-[#1F1F6B]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  if (mode === 'access_denied') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-[#0B0E1A]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
          <div className="flex items-center justify-between">
            <SunMedXLogo />
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Lock className="h-3.5 w-3.5 text-[#D9232D]" />
              <span>Access Pending</span>
            </span>
          </div>

          <h1 className="mt-6 text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Team Access Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Signed in as <span className="font-semibold text-slate-900 dark:text-white">{signedInEmail || 'your account'}</span>.
            {!emailVerified
              ? ' Please verify your email address before requesting access.'
              : ' This account is not authorized for the SunMedX admin portal yet.'}
          </p>

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {emailVerified && (
            <div className="mt-5">
              {requestSent ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Access request sent. An Owner can approve you from Users &amp; Audit Log.</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRequestAccess}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1F1F6B] px-5 text-sm font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                >
                  {submitting ? 'Sending request...' : 'Request Team Access'}
                </button>
              )}
            </div>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out / Switch Account</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const isTotpVerify = Boolean(totpChallengeToken);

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
            : mode === 'totp_setup'
            ? 'Set Up Two-Factor Auth (2FA)'
            : isTotpVerify
            ? 'Verify Authenticator Code'
            : 'Admin Sign In'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          {mode === 'bootstrap'
            ? 'Create the initial Owner account for the SunMedX Hub dashboard. This setup locks permanently once created.'
            : mode === 'force_password_change'
            ? `Signed in as ${currentUser?.email}. Set a new personal password (minimum 10 characters) before continuing.`
            : mode === 'totp_setup'
            ? 'Two-factor authentication (TOTP) is required for Owner accounts. Add the key below to Google Authenticator, Authy, or 1Password, then enter the 6-digit code.'
            : isTotpVerify
            ? 'Enter the 6-digit code from your authenticator app to complete sign in.'
            : useFirebaseAuth
            ? 'Sign in with your authorized SunMedX Google account (or Email & Password if enabled in Firebase).'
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

        {useFirebaseAuth && mode === 'login' && !isTotpVerify && (
          <div className="mt-6 space-y-4">
            <button
              type="button"
              disabled={googleLoading || submitting}
              onClick={handleGoogleSignIn}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{googleLoading ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                or email &amp; password
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className={`${useFirebaseAuth && mode === 'login' && !isTotpVerify ? 'mt-2' : 'mt-6'} space-y-4`}>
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

          {(mode === 'bootstrap' || (mode === 'login' && !isTotpVerify)) && (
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
                <PasswordInput
                  id="admin-password"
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

          {mode === 'totp_setup' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Setup Key (Base32)
                </span>
                <button
                  type="button"
                  onClick={handleCopySecret}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copiedSecret ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="break-all font-mono text-sm font-bold tracking-wider text-[#1F1F6B] dark:text-white">
                {totpSecret || 'Generating secret...'}
              </p>
              {totpUri && (
                <p className="break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {totpUri}
                </p>
              )}
            </div>
          )}

          {(mode === 'totp_setup' || isTotpVerify) && (
            <div>
              <label htmlFor="totp-code" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                6-Digit Authenticator Code
              </label>
              <input
                id="totp-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className={`${inputClass} font-mono text-lg tracking-widest`}
              />
            </div>
          )}

          {mode === 'force_password_change' && (
            <>
              <div>
                <label htmlFor="curr-pw" className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Current Password
                </label>
                <PasswordInput
                  id="curr-pw"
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
                <PasswordInput
                  id="new-pw"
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
                <PasswordInput
                  id="confirm-pw"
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
            disabled={submitting || googleLoading}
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
                : mode === 'totp_setup'
                ? 'Enable 2FA & Enter Hub'
                : isTotpVerify
                ? 'Verify Code & Sign In'
                : 'Sign In to Dashboard'}
            </span>
          </button>

          {isTotpVerify && (
            <button
              type="button"
              onClick={() => {
                setTotpChallengeToken('');
                setTotpCode('');
                setErrorMsg('');
              }}
              className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Back to password sign in
            </button>
          )}

          {(mode === 'force_password_change' || mode === 'totp_setup') && onLogout && (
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
