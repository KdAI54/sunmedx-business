import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type AppRecord,
  type CustomerRecord,
  type MessageLog,
} from './adminApi';

interface AdminCustomersPageProps {
  currentUser: AdminUser;
}

interface TemplateOption {
  template_key: string;
  name: string;
  channel?: string;
  subject: string;
  body: string;
}

export const AdminCustomersPage: React.FC<AdminCustomersPageProps> = ({ currentUser }) => {
  const canEdit = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const isOwner = currentUser.role === 'Owner';

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newOrg, setNewOrg] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newSource, setNewSource] = useState('Direct');
  const [newNotes, setNewNotes] = useState('');
  const [newApps, setNewApps] = useState<string[]>([]);
  const [newConsentEmail, setNewConsentEmail] = useState(true);
  const [newConsentWa, setNewConsentWa] = useState(false);
  const [newConsentSms, setNewConsentSms] = useState(false);
  const [creating, setCreating] = useState(false);

  // Detail drawer
  const [selected, setSelected] = useState<CustomerRecord | null>(null);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [editNotes, setEditNotes] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editApps, setEditApps] = useState<string[]>([]);
  const [editConsentEmail, setEditConsentEmail] = useState(true);
  const [editConsentWa, setEditConsentWa] = useState(false);
  const [editConsentSms, setEditConsentSms] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);

  // Connect message composer
  const [msgChannel, setMsgChannel] = useState<'email' | 'whatsapp' | 'sms'>('email');
  const [msgTemplateKey, setMsgTemplateKey] = useState('');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadList = useCallback(async (q: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const res = await adminFetch<{ ok: true; customers: CustomerRecord[] }>(
        `/api/admin/customers${qs}`
      );
      setCustomers(res.customers || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList('');
    adminFetch<{ ok: true; apps: AppRecord[] }>('/api/admin/apps')
      .then((res) => setApps(res.apps || []))
      .catch(() => {});
    adminFetch<{ ok: true; templates: TemplateOption[] }>('/api/admin/templates')
      .then((res) => setTemplates(res.templates || []))
      .catch(() => {});
  }, [loadList]);

  async function openDetail(id: string) {
    setErrorMsg('');
    setSuccessMsg('');
    setConfirmDelete(false);
    try {
      const res = await adminFetch<{ ok: true; customer: CustomerRecord; messages: MessageLog[] }>(
        `/api/admin/customers/${encodeURIComponent(id)}`
      );
      setSelected(res.customer);
      setMessages(res.messages || []);
      setEditNotes(res.customer.notes || '');
      setEditCity(res.customer.city || '');
      setEditApps(res.customer.apps_enabled || []);
      setEditConsentEmail(Boolean(res.customer.consent_email));
      setEditConsentWa(Boolean(res.customer.consent_whatsapp));
      setEditConsentSms(Boolean(res.customer.consent_sms));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load customer details.');
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await adminFetch('/api/admin/customers', {
        method: 'POST',
        body: JSON.stringify({
          organisation: newOrg,
          primary_email: newEmail,
          primary_phone: newPhone,
          city: newCity,
          source: newSource,
          notes: newNotes,
          apps_enabled: newApps,
          contacts: newContactName ? [{ name: newContactName, email: newEmail, phone: newPhone }] : [],
          consent_email: newConsentEmail,
          consent_whatsapp: newConsentWa,
          consent_sms: newConsentSms,
        }),
      });
      setCreateOpen(false);
      setNewOrg('');
      setNewContactName('');
      setNewEmail('');
      setNewPhone('');
      setNewCity('');
      setNewSource('Direct');
      setNewNotes('');
      setNewApps([]);
      setNewConsentEmail(true);
      setNewConsentWa(false);
      setNewConsentSms(false);
      setSuccessMsg('Customer added.');
      await loadList(search);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create customer.');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveDetail() {
    if (!selected || !canEdit) return;
    setSavingDetail(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await adminFetch(`/api/admin/customers/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          organisation: selected.organisation,
          city: editCity,
          apps_enabled: editApps,
          notes: editNotes,
          consent_email: editConsentEmail,
          consent_whatsapp: editConsentWa,
          consent_sms: editConsentSms,
        }),
      });
      setSuccessMsg('Customer record updated.');
      await openDetail(selected.id);
      await loadList(search);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update customer.');
    } finally {
      setSavingDetail(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !canEdit) return;
    setSendingMsg(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminFetch<{
        ok: true;
        sent: boolean;
        provider: string;
        warning?: string;
      }>('/api/admin/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          entityType: 'customer',
          entityId: selected.id,
          channel: msgChannel,
          templateKey: msgTemplateKey,
          subject: msgSubject,
          body: msgBody,
        }),
      });
      if (res.sent) {
        setSuccessMsg(`Message sent via ${res.provider}.`);
      } else {
        setErrorMsg(res.warning || `Channel (${msgChannel}) is not configured yet. Delivery attempt logged.`);
      }
      setMsgSubject('');
      setMsgBody('');
      await openDetail(selected.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Message send failed.');
    } finally {
      setSendingMsg(false);
    }
  }

  async function handleDelete() {
    if (!selected || !isOwner) return;
    try {
      await adminFetch(`/api/admin/customers/${encodeURIComponent(selected.id)}`, {
        method: 'DELETE',
      });
      setSelected(null);
      setSuccessMsg('Customer deleted.');
      await loadList(search);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  function toggleSlug(list: string[], slug: string): string[] {
    return list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Customers</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Unified hospital customer directory with duplicate email/phone detection, linked leads, and enabled digital solutions.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setCreateOpen(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#D9232D] px-4 text-sm font-semibold text-white hover:bg-[#B81C25]"
          >
            <Plus className="h-4 w-4" />
            <span>Add customer</span>
          </button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadList(search);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organisation, email, phone, or city"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-[#121629] dark:text-white"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-200"
        >
          Search
        </button>
      </form>

      {errorMsg && !selected && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && !selected && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : customers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#121629]">
          <Building2 className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">No customers yet</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Convert a Won lead from the Leads pipeline or add a customer directly.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Organisation</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Apps enabled</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Linked leads</th>
                <th className="px-4 py-3">Created (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {customers.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => openDetail(c.id)}
                  className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-[#1F1F6B] dark:text-white">{c.organisation}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {c.city || '-'} · <span className="font-mono">{c.id}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300">
                    <div>{c.primary_email || '-'}</div>
                    <div className="font-mono text-slate-500">{c.primary_phone || '-'}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {(c.apps_enabled || []).length > 0 ? (
                        c.apps_enabled.map((slug) => (
                          <span
                            key={slug}
                            className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1F1F6B] dark:bg-indigo-950 dark:text-indigo-200"
                          >
                            {slug}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">{c.source || '-'}</td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {(c.linked_lead_ids || []).length > 0 ? c.linked_lead_ids.join(', ') : '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {formatIstDateTimeShort(c.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Customer Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">Add customer</h2>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close" className="p-1 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Organisation *</label>
                <input
                  type="text"
                  required
                  value={newOrg}
                  onChange={(e) => setNewOrg(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Primary contact</label>
                  <input
                    type="text"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">City</label>
                  <input
                    type="text"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Email</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Phone</label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Source</label>
                <input
                  type="text"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              {apps.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Apps enabled</div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {apps.map((a) => (
                      <label key={a.slug} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                        <input
                          type="checkbox"
                          checked={newApps.includes(a.slug)}
                          onChange={() => setNewApps((prev) => toggleSlug(prev, a.slug))}
                        />
                        <span>{a.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Recorded consent</div>
                <div className="mt-1.5 flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={newConsentEmail} onChange={(e) => setNewConsentEmail(e.target.checked)} />
                    <span>Email</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={newConsentWa} onChange={(e) => setNewConsentWa(e.target.checked)} />
                    <span>WhatsApp</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={newConsentSms} onChange={(e) => setNewConsentSms(e.target.checked)} />
                    <span>SMS</span>
                  </label>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Notes</label>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex min-h-[38px] items-center rounded-xl bg-[#D9232D] px-5 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                >
                  {creating ? 'Saving...' : 'Create customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
          <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white p-6 shadow-2xl dark:bg-[#121629]">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <div className="font-mono text-xs text-slate-500">{selected.id}</div>
                <h2 className="text-xl font-bold text-[#1F1F6B] dark:text-white">{selected.organisation}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selected.primary_email || 'No email'} · {selected.primary_phone || 'No phone'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close drawer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="mt-5 space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer Profile</div>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">City</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Apps enabled</div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {apps.map((a) => (
                        <label key={a.slug} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={editApps.includes(a.slug)}
                            onChange={() => setEditApps((prev) => toggleSlug(prev, a.slug))}
                          />
                          <span>{a.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Communication consent</div>
                    <div className="mt-1.5 flex flex-wrap gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" disabled={!canEdit} checked={editConsentEmail} onChange={(e) => setEditConsentEmail(e.target.checked)} />
                        <span>Email</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" disabled={!canEdit} checked={editConsentWa} onChange={(e) => setEditConsentWa(e.target.checked)} />
                        <span>WhatsApp</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" disabled={!canEdit} checked={editConsentSms} onChange={(e) => setEditConsentSms(e.target.checked)} />
                        <span>SMS</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Notes</label>
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={savingDetail}
                      onClick={handleSaveDetail}
                      className="inline-flex min-h-[38px] items-center rounded-xl bg-[#1F1F6B] px-4 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                    >
                      {savingDetail ? 'Saving...' : 'Save changes'}
                    </button>
                  )}
                </div>
              </div>

              {selected.linked_lead_ids?.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Linked Leads</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selected.linked_lead_ids.map((lid) => (
                      <span key={lid} className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {lid}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Connect Messaging Composer */}
              {canEdit && (
                <form onSubmit={handleSendMessage} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Send message via Connect</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={msgChannel}
                      onChange={(e) => setMsgChannel(e.target.value as 'email' | 'whatsapp' | 'sms')}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="email">Email {editConsentEmail ? '(consent)' : '(no consent)'}</option>
                      <option value="whatsapp">WhatsApp {editConsentWa ? '(consent)' : '(no consent)'}</option>
                      <option value="sms">SMS {editConsentSms ? '(consent)' : '(no consent)'}</option>
                    </select>
                    <select
                      value={msgTemplateKey}
                      onChange={(e) => {
                        const key = e.target.value;
                        setMsgTemplateKey(key);
                        const tpl = templates.find((t) => t.template_key === key);
                        if (tpl) {
                          setMsgSubject(tpl.subject);
                          setMsgBody(tpl.body);
                        }
                      }}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="">Custom message</option>
                      {templates.map((t) => (
                        <option key={t.template_key} value={t.template_key}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {msgChannel === 'email' && (
                    <input
                      type="text"
                      placeholder="Subject"
                      value={msgSubject}
                      onChange={(e) => setMsgSubject(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  )}
                  <textarea
                    rows={3}
                    required
                    placeholder="Message body (uses template variables if present)"
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-[#D9232D] px-4 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sendingMsg ? 'Sending...' : `Send ${msgChannel}`}</span>
                  </button>
                </form>
              )}

              {/* Message Timeline */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Message Timeline</div>
                {messages.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No messages logged yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {messages.map((m) => (
                      <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold uppercase text-[#1F1F6B] dark:text-indigo-300">
                            {m.channel} · {m.status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">{formatIstDateTimeShort(m.created_at)}</span>
                        </div>
                        <div className="mt-1 text-slate-600 dark:text-slate-300">{m.body_preview}</div>
                        {m.error_message && <div className="mt-1 text-amber-700 dark:text-amber-300">{m.error_message}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {isOwner && (
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  {confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDelete}
                        className="inline-flex min-h-[38px] items-center rounded-xl bg-[#D9232D] px-4 text-xs font-semibold text-white"
                      >
                        Confirm delete customer
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 px-3 text-xs dark:border-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete customer</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
