import React, { useEffect, useState } from 'react';
import { adminFetch, formatIstDateTimeShort } from './adminApi';

interface EmailTemplate {
  template_key: string;
  name: string;
  subject: string;
  body: string;
  updated_by: string;
  updated_at: string;
}

export const AdminTemplatesPage: React.FC = () => {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    adminFetch<{ ok: true; templates: EmailTemplate[] }>('/api/admin/templates')
      .then((res) => setTemplates(res.templates))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load templates.'))
      .finally(() => setLoading(false));
  }, []);

  async function saveTemplate(tpl: EmailTemplate) {
    setSavingKey(tpl.template_key);
    setStatusMsg('');
    setError('');
    try {
      await adminFetch(`/api/admin/templates/${encodeURIComponent(tpl.template_key)}`, {
        method: 'PUT',
        body: JSON.stringify({ subject: tpl.subject, body: tpl.body }),
      });
      setStatusMsg(`Saved "${tpl.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSavingKey('');
    }
  }

  function updateField(key: string, field: 'subject' | 'body', value: string) {
    setTemplates((prev) =>
      prev.map((t) => (t.template_key === key ? { ...t, [field]: value } : t))
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Email Templates</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Edit acknowledgement, quote follow-up, and won thank-you templates. Supported variables:{' '}
          <span className="font-mono text-xs">
            {'{{referenceId}}, {{hospital}}, {{contactName}}, {{enquiryType}}, {{modelAndQuantity}}'}
          </span>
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

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]" />
      ) : (
        <div className="space-y-6">
          {templates.map((tpl) => (
            <div
              key={tpl.template_key}
              className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">{tpl.name}</h2>
                <span className="font-mono text-xs text-slate-500">
                  Last updated: {formatIstDateTimeShort(tpl.updated_at)}
                </span>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={tpl.subject}
                    onChange={(e) => updateField(tpl.template_key, 'subject', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Message Body
                  </label>
                  <textarea
                    rows={6}
                    value={tpl.body}
                    onChange={(e) => updateField(tpl.template_key, 'body', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingKey === tpl.template_key}
                  onClick={() => saveTemplate(tpl)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1F1F6B] px-5 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                >
                  {savingKey === tpl.template_key ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
