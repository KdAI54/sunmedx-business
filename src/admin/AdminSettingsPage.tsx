import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { adminFetch, type AdminUser, type BusinessSettings } from './adminApi';
import { PasswordInput } from './PasswordInput';

interface PortalConfigStatus {
  emailProvider: string;
  leadAlertConfigured: boolean;
  connectConfigured?: boolean;
  demoSeedingEnabled: boolean;
  sessionTimeoutHours: number;
  lockoutPolicy: string;
  envStatus?: Record<string, boolean>;
}

interface EnvVarSpec {
  key: string;
  category: 'Server Config' | 'Server Secret' | 'Build-Time (Client)';
  purpose: string;
  example: string;
}

const CLOUDFLARE_ENV_SPECS: EnvVarSpec[] = [
  {
    key: 'ADMIN_EMAIL',
    category: 'Server Config',
    purpose: 'Initial Owner email created automatically on first run when the database has no users.',
    example: 'krishnadigitalai@gmail.com',
  },
  {
    key: 'ADMIN_PASSWORD',
    category: 'Server Secret',
    purpose: 'Temporary initial Owner password (min 10 chars). Forced change on first sign in.',
    example: '<strong-temp-password>',
  },
  {
    key: 'SESSION_SECRET',
    category: 'Server Secret',
    purpose: 'Random 32+ character signing key for 8-hour HttpOnly admin session cookies.',
    example: '<random-32-plus-char-string>',
  },
  {
    key: 'CONNECT_API_URL',
    category: 'Server Config',
    purpose: 'Base URL for SunMedX Connect messaging gateway (email, WhatsApp, SMS).',
    example: 'https://connect.sunmedx.com/api',
  },
  {
    key: 'CONNECT_API_KEY',
    category: 'Server Secret',
    purpose: 'Server-side API key used to authenticate outbound messages to Connect.',
    example: '<connect-api-key>',
  },
  {
    key: 'LEAD_ALERT_TO_EMAIL',
    category: 'Server Config',
    purpose: 'Destination inbox for incoming quote, demo, and waitlist alert emails.',
    example: 'leads@sunmedx.com',
  },
  {
    key: 'LEAD_ALERT_FROM_EMAIL',
    category: 'Server Config',
    purpose: 'Verified sender address configured in Brevo or Resend.',
    example: 'portal@sunmedx.com',
  },
  {
    key: 'BREVO_API_KEY',
    category: 'Server Secret',
    purpose: 'API key for Brevo transactional emails (acknowledgements and alerts).',
    example: '<brevo-api-key>',
  },
  {
    key: 'RESEND_API_KEY',
    category: 'Server Secret',
    purpose: 'Optional alternative API key if using Resend instead of Brevo.',
    example: '<resend-api-key>',
  },
  {
    key: 'SEED_DEMO',
    category: 'Server Config',
    purpose: 'Set to false in production so sample records are not inserted.',
    example: 'false',
  },
  {
    key: 'VITE_FIREBASE_API_KEY',
    category: 'Build-Time (Client)',
    purpose: 'Firebase Web API key for client-side Firestore enquiry and waitlist mirroring.',
    example: '<firebase-web-api-key>',
  },
  {
    key: 'VITE_FIREBASE_AUTH_DOMAIN',
    category: 'Build-Time (Client)',
    purpose: 'Firebase auth domain for the project.',
    example: 'gen-lang-client-0652346751.firebaseapp.com',
  },
  {
    key: 'VITE_FIREBASE_PROJECT_ID',
    category: 'Build-Time (Client)',
    purpose: 'Firebase project ID.',
    example: 'gen-lang-client-0652346751',
  },
  {
    key: 'VITE_FIREBASE_STORAGE_BUCKET',
    category: 'Build-Time (Client)',
    purpose: 'Firebase storage bucket name.',
    example: 'gen-lang-client-0652346751.firebasestorage.app',
  },
  {
    key: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
    category: 'Build-Time (Client)',
    purpose: 'Firebase messaging sender ID.',
    example: '863819771392',
  },
  {
    key: 'VITE_FIREBASE_APP_ID',
    category: 'Build-Time (Client)',
    purpose: 'Firebase Web App ID.',
    example: '1:863819771392:web:9559bb9fb6a3314cc0b2e5',
  },
  {
    key: 'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
    category: 'Build-Time (Client)',
    purpose: 'Named Firestore database ID (do not rely on default).',
    example: 'ai-studio-1b54479d-0a4f-4883-ae55-c2efe61216fe',
  },
];

export const AdminSettingsPage: React.FC<{ currentUser: AdminUser }> = ({ currentUser }) => {
  const [config, setConfig] = useState<PortalConfigStatus | null>(null);
  const [biz, setBiz] = useState<BusinessSettings>({
    brand_name: 'SunMedX',
    legal_entity: 'R K Enterprises',
    gst_number: '',
    address: '',
    phone: '',
    email: '',
    billing_email: '',
    jurisdiction: '',
    support_hours: 'Mon–Sat 10:00 AM–6:00 PM IST',
  });
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizMsg, setBizMsg] = useState('');
  const [bizError, setBizError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    adminFetch<{ ok: true; config: PortalConfigStatus }>('/api/admin/settings')
      .then((res) => setConfig(res.config))
      .catch(() => {});
    adminFetch<{ ok: true; settings: BusinessSettings }>('/api/admin/business-settings')
      .then((res) => {
        if (res.settings) setBiz(res.settings);
      })
      .catch(() => {});
  }, []);

  async function handleSaveBusinessSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingBiz(true);
    setBizMsg('');
    setBizError('');
    try {
      const res = await adminFetch<{ ok: true; settings: BusinessSettings }>(
        '/api/admin/business-settings',
        {
          method: 'PUT',
          body: JSON.stringify(biz),
        }
      );
      if (res.settings) setBiz(res.settings);
      setBizMsg('Business settings saved. Footer, Contact, policies, quotes, and emails read from this single source of truth.');
    } catch (err) {
      setBizError(err instanceof Error ? err.message : 'Unable to save business settings.');
    } finally {
      setSavingBiz(false);
    }
  }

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

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  }

  const fullEnvTemplate = CLOUDFLARE_ENV_SPECS.map((spec) => `${spec.key}=${spec.example}`).join('\n');

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900';

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Business &amp; Hub Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Single source of truth for SunMedX legal identity, contact details, security, Connect messaging, and deployment variables.
        </p>
      </div>

      {/* Business Settings (Single Source of Truth) */}
      <form
        onSubmit={handleSaveBusinessSettings}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              Business Identity (Single Source of Truth)
            </h2>
            <p className="text-xs text-slate-500">
              Footer line renders as &ldquo;{biz.brand_name} is a brand of {biz.legal_entity}&rdquo;.
            </p>
          </div>
          {currentUser.role !== 'Owner' && (
            <span className="text-xs font-medium text-slate-500">Owner edit only</span>
          )}
        </div>

        {bizError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            {bizError}
          </div>
        )}
        {bizMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            {bizMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Brand Name
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.brand_name}
              onChange={(e) => setBiz({ ...biz, brand_name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Legal Entity
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.legal_entity}
              onChange={(e) => setBiz({ ...biz, legal_entity: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              GST Number
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.gst_number}
              onChange={(e) => setBiz({ ...biz, gst_number: e.target.value })}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Phone / WhatsApp
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.phone}
              onChange={(e) => setBiz({ ...biz, phone: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Contact Email
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.email}
              onChange={(e) => setBiz({ ...biz, email: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Billing Email
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.billing_email}
              onChange={(e) => setBiz({ ...biz, billing_email: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Registered Address
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.address}
              onChange={(e) => setBiz({ ...biz, address: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Jurisdiction
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.jurisdiction}
              onChange={(e) => setBiz({ ...biz, jurisdiction: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Support Hours (IST)
            </label>
            <input
              type="text"
              disabled={currentUser.role !== 'Owner'}
              value={biz.support_hours}
              onChange={(e) => setBiz({ ...biz, support_hours: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>

        {currentUser.role === 'Owner' && (
          <button
            type="submit"
            disabled={savingBiz}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
          >
            {savingBiz ? 'Saving...' : 'Save Business Settings'}
          </button>
        )}
      </form>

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
          <PasswordInput
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            New Password (min 10 characters)
          </label>
          <PasswordInput
            required
            minLength={10}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Confirm New Password
          </label>
          <PasswordInput
            required
            minLength={10}
            autoComplete="new-password"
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
              <dt className="text-slate-500">Connect Messaging Gateway</dt>
              <dd className="font-semibold">
                {config.connectConfigured ? 'Configured' : 'Not configured (set CONNECT_API_URL & CONNECT_API_KEY)'}
              </dd>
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

      {/* Cloudflare Environment Variables Checklist (Owner only) */}
      {currentUser.role === 'Owner' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                Cloudflare Environment Variables
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Add <span className="font-mono">VITE_*</span> keys in Cloudflare under Project → Settings → Builds → Variables and secrets (and redeploy), and add email secrets under Project → Settings → Variables and Secrets. Secret values are never stored or shown in this portal.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText('__all__', fullEnvTemplate)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === '__all__' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === '__all__' ? 'Copied Template' : 'Copy All Template'}</span>
              </button>
              <a
                href="https://dash.cloudflare.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1F1F6B] px-3 text-xs font-semibold text-white hover:bg-[#171754]"
              >
                <span>Open Cloudflare</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Variable Name</th>
                  <th className="px-3.5 py-2.5 font-semibold">Type</th>
                  <th className="px-3.5 py-2.5 font-semibold">Status</th>
                  <th className="px-3.5 py-2.5 font-semibold">Purpose</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {CLOUDFLARE_ENV_SPECS.map((spec) => {
                  const isSet = Boolean(config?.envStatus?.[spec.key]);
                  return (
                    <tr key={spec.key}>
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-[#1F1F6B] whitespace-nowrap dark:text-slate-100">
                        {spec.key}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                        {spec.category}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isSet
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isSet ? 'Set' : 'Not set'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                        {spec.purpose}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => copyText(spec.key, spec.key)}
                          aria-label={`Copy ${spec.key}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {copiedKey === spec.key ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedKey === spec.key ? 'Copied' : 'Copy'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Note: Variables starting with <span className="font-mono">VITE_</span> are read during the site build, so trigger a redeploy in Cloudflare after changing them.
          </p>
        </section>
      )}
    </div>
  );
};
