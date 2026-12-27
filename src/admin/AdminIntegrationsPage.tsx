import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type ApiKeyRecord,
  type WebhookLogRecord,
  type WebhookRecord,
} from './adminApi';

interface AdminIntegrationsPageProps {
  currentUser: AdminUser;
}

const WEBHOOK_EVENTS = ['lead.created', 'customer.created', 'app.status_changed'] as const;

export const AdminIntegrationsPage: React.FC<AdminIntegrationsPageProps> = ({ currentUser }) => {
  const isOwner = currentUser.role === 'Owner';

  const [apps, setApps] = useState<{ id: string; name: string; slug: string; status: string }[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // One-time secret banner
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; value: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // New API Key form
  const [keyAppSlug, setKeyAppSlug] = useState('');
  const [keyLabel, setKeyLabel] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);

  // New Webhook form
  const [whAppSlug, setWhAppSlug] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['lead.created']);
  const [creatingWh, setCreatingWh] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminFetch<{
        ok: true;
        apps: { id: string; name: string; slug: string; status: string }[];
        apiKeys: ApiKeyRecord[];
        webhooks: WebhookRecord[];
        webhookLogs: WebhookLogRecord[];
      }>('/api/admin/integrations');
      setApps(res.apps || []);
      setApiKeys(res.apiKeys || []);
      setWebhooks(res.webhooks || []);
      setWebhookLogs(res.webhookLogs || []);
      if (res.apps?.length > 0) {
        setKeyAppSlug((prev) => prev || res.apps[0].slug);
        setWhAppSlug((prev) => prev || res.apps[0].slug);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load integrations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function copySecret(val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API fallback ignored
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setCreatingKey(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminFetch<{ ok: true; rawKey: string; keyPrefix: string }>(
        '/api/admin/api-keys',
        {
          method: 'POST',
          body: JSON.stringify({ app_slug: keyAppSlug, label: keyLabel || 'Production key' }),
        }
      );
      setRevealedSecret({ label: `API Key (${keyAppSlug})`, value: res.rawKey });
      setKeyLabel('');
      setSuccessMsg('API key created. Copy it now—it will not be shown again.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create API key.');
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRotateKey(id: string, slug: string) {
    if (!isOwner) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminFetch<{ ok: true; rawKey: string }>(`/api/admin/api-keys/${encodeURIComponent(id)}/rotate`, {
        method: 'POST',
      });
      setRevealedSecret({ label: `Rotated API Key (${slug})`, value: res.rawKey });
      setSuccessMsg('API key rotated. Copy the new key immediately.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to rotate API key.');
    }
  }

  async function handleRevokeKey(id: string) {
    if (!isOwner) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await adminFetch(`/api/admin/api-keys/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
      setSuccessMsg('API key revoked.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke API key.');
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setCreatingWh(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminFetch<{ ok: true; secret: string }>('/api/admin/webhooks', {
        method: 'POST',
        body: JSON.stringify({ app_slug: whAppSlug, url: whUrl, events: whEvents }),
      });
      setRevealedSecret({ label: `Webhook HMAC Secret (${whAppSlug})`, value: res.secret });
      setWhUrl('');
      setSuccessMsg('Webhook created. Save the HMAC secret securely—it is shown only once.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create webhook.');
    } finally {
      setCreatingWh(false);
    }
  }

  async function handleDeleteWebhook(id: string) {
    if (!isOwner) return;
    setErrorMsg('');
    try {
      await adminFetch(`/api/admin/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setSuccessMsg('Webhook removed.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete webhook.');
    }
  }

  function toggleEvent(ev: string) {
    setWhEvents((prev) => (prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]));
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Inter-App API &amp; Webhooks</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Per-app API keys (hashed at rest) for <span className="font-mono text-xs">/api/v1/*</span> and HMAC SHA-256 signed webhooks with timestamp verification. No shared database access between apps.
        </p>
      </div>

      {!isOwner && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Read-only view for Managers. Only the Owner can create, rotate, or revoke API keys and webhooks.</span>
        </div>
      )}

      {revealedSecret && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-900 dark:text-amber-200">
            Copy now — {revealedSecret.label} (shown once)
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="flex-1 break-all rounded-xl border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-100">
              {revealedSecret.value}
            </code>
            <button
              type="button"
              onClick={() => copySecret(revealedSecret.value)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1F1F6B] px-3 text-xs font-semibold text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="inline-flex min-h-[38px] items-center rounded-xl border border-amber-300 px-3 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:text-amber-200"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : (
        <>
          {/* API KEYS */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#1F1F6B] dark:text-indigo-300" />
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Per-App API Keys</h2>
            </div>

            {isOwner && (
              <form onSubmit={handleCreateKey} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#121629]">
                <div className="min-w-[160px]">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">App</label>
                  <select
                    value={keyAppSlug}
                    onChange={(e) => setKeyAppSlug(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {apps.map((a) => (
                      <option key={a.slug} value={a.slug}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Label</label>
                  <input
                    type="text"
                    placeholder="e.g. CMMS production read key"
                    value={keyLabel}
                    onChange={(e) => setKeyLabel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingKey || !keyAppSlug}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D9232D] px-4 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{creatingKey ? 'Generating...' : 'Generate key'}</span>
                </button>
              </form>
            )}

            {apiKeys.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-[#121629]">
                No API keys created yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                  <thead className="bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">App</th>
                      <th className="px-4 py-3">Label</th>
                      <th className="px-4 py-3">Prefix</th>
                      <th className="px-4 py-3">Last used (IST)</th>
                      <th className="px-4 py-3">Status</th>
                      {isOwner && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {apiKeys.map((k) => {
                      const revoked = Boolean(k.revoked_at);
                      return (
                        <tr key={k.id}>
                          <td className="px-4 py-3 font-mono font-semibold">{k.app_slug}</td>
                          <td className="px-4 py-3">{k.label}</td>
                          <td className="px-4 py-3 font-mono text-slate-500">{k.key_prefix}…</td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-500">
                            {formatIstDateTimeShort(k.last_used_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-md px-2 py-0.5 font-semibold ${revoked ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'}`}>
                              {revoked ? 'Revoked' : 'Active'}
                            </span>
                          </td>
                          {isOwner && (
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleRotateKey(k.id, k.app_slug)}
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Rotate
                                </button>
                                {!revoked && (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeKey(k.id)}
                                    className="inline-flex h-7 items-center rounded-lg border border-red-200 px-2 font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
                                  >
                                    Revoke
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* WEBHOOKS */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Webhook className="h-5 w-5 text-[#1F1F6B] dark:text-indigo-300" />
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Signed Webhooks (HMAC SHA-256)</h2>
            </div>

            {isOwner && (
              <form onSubmit={handleCreateWebhook} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#121629]">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">App</label>
                    <select
                      value={whAppSlug}
                      onChange={(e) => setWhAppSlug(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {apps.map((a) => (
                        <option key={a.slug} value={a.slug}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Target URL (https://)</label>
                    <input
                      type="url"
                      required
                      placeholder="https://cmms.sunmedx.com/api/webhooks/hub"
                      value={whUrl}
                      onChange={(e) => setWhUrl(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-3 text-xs">
                    {WEBHOOK_EVENTS.map((ev) => (
                      <label key={ev} className="inline-flex items-center gap-1.5 font-mono">
                        <input
                          type="checkbox"
                          checked={whEvents.includes(ev)}
                          onChange={() => toggleEvent(ev)}
                        />
                        <span>{ev}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingWh || whEvents.length === 0}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1F1F6B] px-4 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{creatingWh ? 'Adding...' : 'Add webhook'}</span>
                  </button>
                </div>
              </form>
            )}

            {webhooks.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-[#121629]">
                No webhooks configured yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                  <thead className="bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">App</th>
                      <th className="px-4 py-3">URL</th>
                      <th className="px-4 py-3">Events</th>
                      <th className="px-4 py-3">Created (IST)</th>
                      {isOwner && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {webhooks.map((w) => (
                      <tr key={w.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{w.app_slug}</td>
                        <td className="max-w-xs truncate px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{w.url}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(w.events || []).map((ev) => (
                              <span key={ev} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                                {ev}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-500">
                          {formatIstDateTimeShort(w.created_at)}
                        </td>
                        {isOwner && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteWebhook(w.id)}
                              aria-label={`Delete webhook ${w.id}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* WEBHOOK LOGS */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">Webhook Delivery Log</h2>
            {webhookLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No webhook calls recorded yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                  <thead className="bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Time (IST)</th>
                      <th className="px-4 py-2.5">App</th>
                      <th className="px-4 py-2.5">Event</th>
                      <th className="px-4 py-2.5">HTTP</th>
                      <th className="px-4 py-2.5">Result</th>
                      <th className="px-4 py-2.5">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {webhookLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-500">
                          {formatIstDateTimeShort(l.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono">{l.app_slug}</td>
                        <td className="px-4 py-2.5 font-mono">{l.event || l.event_type || '-'}</td>
                        <td className="px-4 py-2.5 font-mono">{l.status_code || '-'}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              (l.ok ?? l.success)
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            }`}
                          >
                            {(l.ok ?? l.success) ? 'OK' : l.response_summary || l.error_message || 'Failed'}
                          </span>
                        </td>
                        <td className="max-w-xs truncate px-4 py-2.5 font-mono text-slate-500">{l.target_url}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
