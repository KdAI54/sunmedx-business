import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  GraduationCap,
  Grid,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type AppRecord,
  type AppStatus,
} from './adminApi';

interface AdminAppsPageProps {
  currentUser: AdminUser;
}

const APP_STATUSES: AppStatus[] = ['Live', 'Beta', 'Coming Soon', 'Hidden'];
const ICON_OPTIONS = ['activity', 'graduation-cap', 'users', 'shield-check', 'book-open', 'grid'];

interface AppFormState {
  name: string;
  slug: string;
  tagline: string;
  short_description: string;
  url: string;
  icon: string;
  category: string;
  status: AppStatus;
  sort_order: number;
  launch_note: string;
}

const EMPTY_FORM: AppFormState = {
  name: '',
  slug: '',
  tagline: '',
  short_description: '',
  url: '',
  icon: 'activity',
  category: 'Operations',
  status: 'Coming Soon',
  sort_order: 10,
  launch_note: '',
};

function renderAppIcon(icon: string, className = 'h-5 w-5') {
  switch (icon) {
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'book-open':
      return <BookOpen className={className} />;
    case 'grid':
      return <Grid className={className} />;
    default:
      return <Activity className={className} />;
  }
}

function statusBadgeClass(status: AppStatus): string {
  switch (status) {
    case 'Live':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    case 'Beta':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
    case 'Coming Soon':
      return 'bg-indigo-50 text-[#1F1F6B] border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800';
    case 'Hidden':
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
  }
}

export const AdminAppsPage: React.FC<AdminAppsPageProps> = ({ currentUser }) => {
  const canEdit = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const isOwner = currentUser.role === 'Owner';

  const [apps, setApps] = useState<AppRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppRecord | null>(null);
  const [form, setForm] = useState<AppFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadApps = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminFetch<{ ok: true; apps: AppRecord[] }>('/api/admin/apps');
      setApps(res.apps || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load app registry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  function openCreate() {
    setEditingApp(null);
    setForm({ ...EMPTY_FORM, sort_order: (apps.length + 1) * 1 });
    setErrorMsg('');
    setSuccessMsg('');
    setModalOpen(true);
  }

  function openEdit(app: AppRecord) {
    setEditingApp(app);
    setForm({
      name: app.name,
      slug: app.slug,
      tagline: app.tagline || '',
      short_description: app.short_description || '',
      url: app.url || '',
      icon: app.icon || 'activity',
      category: app.category || 'Operations',
      status: app.status,
      sort_order: Number(app.sort_order ?? 10),
      launch_note: app.launch_note || '',
    });
    setErrorMsg('');
    setSuccessMsg('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (editingApp) {
        await adminFetch(`/api/admin/apps/${encodeURIComponent(editingApp.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        setSuccessMsg(`Updated ${form.name}. Status changes are recorded in the audit log.`);
      } else {
        await adminFetch('/api/admin/apps', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setSuccessMsg(`Created ${form.name} in the App Registry.`);
      }
      setModalOpen(false);
      await loadApps();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save app.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!isOwner) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await adminFetch(`/api/admin/apps/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setSuccessMsg(`Deleted ${name} from the registry.`);
      await loadApps();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete app.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">App Registry</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage SunMedX digital solutions displayed on the public portal. Hidden entries stay out of <span className="font-mono text-xs">/api/public/apps</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/admin/docs?section=register"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-[#1F1F6B] hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-100"
          >
            <BookOpen className="h-4 w-4" />
            <span>How to register an app</span>
          </Link>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#D9232D] px-4 text-sm font-semibold text-white hover:bg-[#B81C25]"
            >
              <Plus className="h-4 w-4" />
              <span>Add digital solution</span>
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

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#121629]">
          <Grid className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">No digital solutions registered</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add your first portal entry to publish it to the landing page.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Solution</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Updated (IST)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {apps.map((app) => (
                <tr key={app.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-500">
                    {app.sort_order}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1F1F6B] dark:bg-slate-800 dark:text-indigo-200">
                        {renderAppIcon(app.icon, 'h-4 w-4')}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white">{app.name}</div>
                        <div className="font-mono text-xs text-slate-500">{app.slug}</div>
                        {app.tagline && (
                          <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                            {app.tagline}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                    {app.category || '-'}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(app.status)}`}>
                      {app.status === 'Hidden' && <EyeOff className="h-3 w-3" />}
                      {app.status}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    {app.url ? (
                      <a
                        href={app.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#1F1F6B] hover:text-[#D9232D] dark:text-indigo-300"
                      >
                        <span className="max-w-[180px] truncate">{app.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {formatIstDateTimeShort(app.updated_at || '')}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEdit(app)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {isOwner && (
                        confirmDeleteId === app.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(app.id, app.name)}
                              className="inline-flex h-8 items-center rounded-lg bg-[#D9232D] px-2.5 text-xs font-semibold text-white hover:bg-[#B81C25]"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(app.id)}
                            aria-label={`Delete ${app.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Modal with Live Card Preview */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                {editingApp ? `Edit ${editingApp.name}` : 'Add digital solution'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-5">
              <form onSubmit={handleSave} className="space-y-4 lg:col-span-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Name *</label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          name: nextName,
                          slug: editingApp
                            ? prev.slug
                            : nextName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                        }));
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Slug *</label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingApp)}
                      value={form.slug}
                      onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Tagline</label>
                  <input
                    type="text"
                    value={form.tagline}
                    onChange={(e) => setForm((prev) => ({ ...prev, tagline: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Short description</label>
                  <textarea
                    rows={3}
                    value={form.short_description}
                    onChange={(e) => setForm((prev) => ({ ...prev, short_description: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Destination URL (https://)</label>
                  <input
                    type="url"
                    placeholder="https://cmms.sunmedx.com"
                    value={form.url}
                    onChange={(e) => setForm((prev) => ({ ...prev, url: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Status</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as AppStatus }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {APP_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Icon</label>
                    <select
                      value={form.icon}
                      onChange={(e) => setForm((prev) => ({ ...prev, icon: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {ICON_OPTIONS.map((ic) => (
                        <option key={ic} value={ic}>{ic}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Sort order</label>
                    <input
                      type="number"
                      min={0}
                      value={form.sort_order}
                      onChange={(e) => setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 0 }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Category</label>
                    <input
                      type="text"
                      value={form.category}
                      onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Launch note</label>
                    <input
                      type="text"
                      placeholder="Optional note (avoid metrics for Coming Soon)"
                      value={form.launch_note}
                      onChange={(e) => setForm((prev) => ({ ...prev, launch_note: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex min-h-[40px] items-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : editingApp ? 'Save changes' : 'Create entry'}
                  </button>
                </div>
              </form>

              {/* Live Preview Panel */}
              <div className="lg:col-span-2">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Landing Card Preview
                  </div>
                  {form.status === 'Hidden' ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-400">
                      <EyeOff className="mx-auto h-5 w-5 text-slate-400" />
                      <p className="mt-2 font-semibold">Hidden from public portal</p>
                      <p className="mt-1">Not returned by GET /api/public/apps.</p>
                    </div>
                  ) : (
                    <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#121629]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F1F6B]/10 text-[#1F1F6B] dark:bg-indigo-950 dark:text-indigo-200">
                          {renderAppIcon(form.icon, 'h-5 w-5')}
                        </div>
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(form.status)}`}>
                          {form.status}
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-bold text-[#1F1F6B] dark:text-white">
                        {form.name || 'Portal Name'}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {form.category || 'Category'}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {form.short_description || form.tagline || 'Short description will appear here.'}
                      </p>
                      {form.status !== 'Coming Soon' && form.launch_note && (
                        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{form.launch_note}</p>
                      )}
                      <div className="mt-4">
                        {form.status === 'Live' && (
                          <div className="flex flex-wrap gap-2">
                            <span className="inline-flex rounded-lg bg-[#D9232D] px-3 py-1.5 text-xs font-semibold text-white">
                              Open
                            </span>
                            <span className="inline-flex rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#1F1F6B] dark:border-slate-700 dark:text-slate-200">
                              Book a demo
                            </span>
                          </div>
                        )}
                        {form.status === 'Beta' && (
                          <span className="inline-flex rounded-lg bg-[#1F1F6B] px-3 py-1.5 text-xs font-semibold text-white">
                            Request access
                          </span>
                        )}
                        {form.status === 'Coming Soon' && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            Inline &ldquo;Notify me&rdquo; waitlist form with consent checkbox
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
