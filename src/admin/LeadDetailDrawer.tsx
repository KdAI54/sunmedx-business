import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  adminFetch,
  buildWhatsAppUrl,
  formatInr,
  formatIstDateTimeShort,
  getTodayIstDdMmYyyy,
  LEAD_STAGES,
  LOST_REASONS,
  type AdminUser,
  type FollowupRecord,
  type LeadRecord,
  type LeadStage,
  type MessageLog,
  type QuoteItem,
  type QuoteRecord,
} from './adminApi';
import { QuotePrintModal } from './QuotePrintModal';

interface LeadNote {
  id: string;
  author_name: string;
  body: string;
  created_at: string;
}

interface EmailLog {
  id: string;
  to_email: string;
  template_key: string;
  subject: string;
  body_preview: string;
  provider: string;
  sent_by: string;
  created_at: string;
}

interface RelatedDup {
  id: string;
  hospital: string;
  contact_name: string;
  stage: string;
  created_at: string;
}

interface LeadDetailDrawerProps {
  leadId: string;
  currentUser: AdminUser;
  owners: { id: string; name: string; email: string; role: string }[];
  onClose: () => void;
  onSelectLead: (id: string) => void;
  onChanged: () => void;
}

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({
  leadId,
  currentUser,
  owners,
  onClose,
  onSelectLead,
  onChanged,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [lead, setLead] = useState<LeadRecord | null>(null);
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [followups, setFollowups] = useState<FollowupRecord[]>([]);
  const [emails, setEmails] = useState<EmailLog[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [relatedDups, setRelatedDups] = useState<RelatedDup[]>([]);
  const [convertingCustomer, setConvertingCustomer] = useState(false);

  // Editable lead fields
  const [stage, setStage] = useState<LeadStage>('New');
  const [lostReason, setLostReason] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [quoteAmountStr, setQuoteAmountStr] = useState('0');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [nextFollowupTime, setNextFollowupTime] = useState('11:00');
  const [savingLead, setSavingLead] = useState(false);

  // New note
  const [noteBody, setNoteBody] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  // Connect Messaging composer
  const [msgChannel, setMsgChannel] = useState<'email' | 'whatsapp' | 'sms'>('email');
  const [templateKey, setTemplateKey] = useState<string>('quote_followup');
  const [msgCustomBody, setMsgCustomBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  // Quick Quote Creator
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [quoteValidity, setQuoteValidity] = useState(getTodayIstDdMmYyyy());
  const [quoteStatus, setQuoteStatus] = useState<'Draft' | 'Sent'>('Sent');
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([
    { description: '', quantity: 1, unitPrice: 0 },
  ]);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [printQuote, setPrintQuote] = useState<QuoteRecord | null>(null);

  // Followup task quick creator
  const [fuTitle, setFuTitle] = useState('');
  const [fuDate, setFuDate] = useState(getTodayIstDdMmYyyy());
  const [fuTime, setFuTime] = useState('11:00');
  const [creatingFu, setCreatingFu] = useState(false);

  // Owner Delete Confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch<{
        ok: true;
        lead: LeadRecord;
        notes: LeadNote[];
        quotes: QuoteRecord[];
        followups: FollowupRecord[];
        emails: EmailLog[];
        messages?: MessageLog[];
        relatedDuplicates: RelatedDup[];
      }>(`/api/admin/leads/${encodeURIComponent(leadId)}`);
      setLead(res.lead);
      setNotes(res.notes);
      setQuotes(res.quotes);
      setFollowups(res.followups);
      setEmails(res.emails);
      setMessages(res.messages || []);
      setRelatedDups(res.relatedDuplicates);

      setStage(res.lead.stage);
      setLostReason(res.lead.lost_reason || '');
      setOwnerId(res.lead.owner_id || '');
      setQuoteAmountStr(String(res.lead.quote_amount || 0));
      const existingFu = res.lead.next_followup_at || '';
      if (existingFu.includes(' ')) {
        const parts = existingFu.split(' ');
        setNextFollowupDate(parts[0] || '');
        setNextFollowupTime(parts[1] || '11:00');
      } else {
        setNextFollowupDate(existingFu);
      }
      setQuoteItems([
        {
          description: res.lead.model_and_quantity || res.lead.enquiry_type,
          quantity: 1,
          unitPrice: Number(res.lead.quote_amount || 0),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lead details.');
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleSaveLead(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setStatusBanner('');
    if (stage === 'Lost' && !lostReason) {
      setError('Select a Lost reason before saving.');
      return;
    }
    setSavingLead(true);
    try {
      const nextFollowupAt = nextFollowupDate.trim()
        ? `${nextFollowupDate.trim()} ${nextFollowupTime.trim() || '11:00'} IST`
        : '';
      await adminFetch(`/api/admin/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage,
          lostReason,
          ownerId,
          quoteAmount: Math.max(0, Number(quoteAmountStr) || 0),
          nextFollowupAt,
        }),
      });
      setStatusBanner('Lead updated.');
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update lead.');
    } finally {
      setSavingLead(false);
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setAddingNote(true);
    setError('');
    try {
      await adminFetch(`/api/admin/leads/${encodeURIComponent(leadId)}/notes`, {
        method: 'POST',
        body: JSON.stringify({ body: noteBody.trim() }),
      });
      setNoteBody('');
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setAddingNote(false);
    }
  }

  async function handleToggleConsent(field: 'consent_email' | 'consent_whatsapp' | 'consent_sms', value: boolean) {
    setError('');
    try {
      await adminFetch(`/api/admin/leads/${encodeURIComponent(leadId)}/consent`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update consent.');
    }
  }

  async function handleConvertToCustomer() {
    setConvertingCustomer(true);
    setError('');
    setStatusBanner('');
    try {
      const res = await adminFetch<{ ok: true; customerId: string; mergedExisting?: boolean }>(
        `/api/admin/leads/${encodeURIComponent(leadId)}/convert`,
        { method: 'POST' }
      );
      setStatusBanner(
        res.mergedExisting
          ? `Linked to existing customer ${res.customerId}.`
          : `Converted to new customer ${res.customerId}.`
      );
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to convert lead to customer.');
    } finally {
      setConvertingCustomer(false);
    }
  }

  async function handleSendTemplateEmail() {
    setSendingEmail(true);
    setError('');
    setStatusBanner('');
    try {
      const res = await adminFetch<{ ok: true; sent: boolean; provider?: string; warning?: string }>(
        '/api/admin/messages/send',
        {
          method: 'POST',
          body: JSON.stringify({
            entityType: 'lead',
            entityId: leadId,
            channel: msgChannel,
            templateKey,
            body: msgCustomBody.trim() || undefined,
          }),
        }
      );
      setMsgCustomBody('');
      setStatusBanner(
        res.warning ||
          (res.sent
            ? `${msgChannel.toUpperCase()} sent via ${res.provider || 'Connect'} and logged.`
            : `${msgChannel.toUpperCase()} logged (${res.provider || 'unconfigured'}).`)
      );
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingEmail(false);
    }
  }

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    setCreatingQuote(true);
    setError('');
    try {
      await adminFetch('/api/admin/quotes', {
        method: 'POST',
        body: JSON.stringify({
          leadId,
          validityDate: quoteValidity,
          status: quoteStatus,
          items: quoteItems,
          notes: quoteNotes,
        }),
      });
      setShowQuoteForm(false);
      setStatusBanner('Quote created.');
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create quote.');
    } finally {
      setCreatingQuote(false);
    }
  }

  async function handleCreateFollowup(e: React.FormEvent) {
    e.preventDefault();
    if (!fuTitle.trim()) return;
    setCreatingFu(true);
    setError('');
    try {
      await adminFetch('/api/admin/followups', {
        method: 'POST',
        body: JSON.stringify({
          leadId,
          title: fuTitle.trim(),
          dueDate: fuDate.trim(),
          dueTime: fuTime.trim() || '11:00',
        }),
      });
      setFuTitle('');
      setStatusBanner('Follow-up task added.');
      await loadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule follow-up.');
    } finally {
      setCreatingFu(false);
    }
  }

  async function handlePermanentDelete() {
    setDeleting(true);
    setError('');
    try {
      await adminFetch(`/api/admin/leads/${encodeURIComponent(leadId)}`, {
        method: 'DELETE',
      });
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete lead.');
      setDeleting(false);
    }
  }

  const baseQuoteNum = Math.max(0, Number(quoteAmountStr) || 0);
  const gst18 = Math.round(baseQuoteNum * 0.18 * 100) / 100;
  const totalWithGst = baseQuoteNum + gst18;

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#0E1222]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <p className="font-mono text-xs font-semibold text-[#D9232D]">{leadId}</p>
            <h2 className="truncate text-lg font-bold text-[#1F1F6B] dark:text-white">
              {lead?.hospital || 'Loading lead...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}
          {statusBanner && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              {statusBanner}
            </div>
          )}

          {loading || !lead ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : (
            <>
              {/* Duplicate Detection Banner */}
              {(lead.duplicate_of_id || relatedDups.length > 0) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <span>Duplicate contact detected (same email or phone)</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {relatedDups.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onSelectLead(d.id)}
                        className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-mono text-xs font-medium hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900"
                      >
                        {d.id} ({d.stage})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={buildWhatsAppUrl(lead.phone, lead.hospital, lead.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>WhatsApp ({lead.phone})</span>
                  <ExternalLink className="h-3 w-3" />
                </a>

                {lead.stage === 'Won' && currentUser.role !== 'Read-only' && (
                  <button
                    type="button"
                    disabled={convertingCustomer}
                    onClick={handleConvertToCustomer}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1F1F6B] px-4 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                  >
                    <span>
                      {lead.customer_id
                        ? `Linked: ${lead.customer_id}`
                        : convertingCustomer
                        ? 'Converting...'
                        : 'Convert to customer'}
                    </span>
                  </button>
                )}

                {lead.attachment_name && (
                  <span
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    title="Attached filename recorded on enquiry"
                  >
                    <Download className="h-4 w-4 text-slate-400" />
                    <span className="max-w-[180px] truncate">{lead.attachment_name}</span>
                  </span>
                )}
              </div>

              {/* Submitted Enquiry Fields */}
              <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Submitted Enquiry Details
                </h3>
                <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Contact Name</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">{lead.contact_name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Role</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">{lead.role || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-mono text-slate-900 dark:text-slate-100">{lead.phone}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Email</dt>
                    <dd className="break-all text-slate-900 dark:text-slate-100">{lead.email}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Enquiry Type</dt>
                    <dd className="font-medium text-[#D9232D]">{lead.enquiry_type}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Source Page</dt>
                    <dd className="text-slate-900 dark:text-slate-100">{lead.source_page}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Device Make</dt>
                    <dd className="text-slate-900 dark:text-slate-100">{lead.device_make || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Model &amp; Quantity</dt>
                    <dd className="text-slate-900 dark:text-slate-100">{lead.model_and_quantity || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Required By</dt>
                    <dd className="font-mono text-slate-900 dark:text-slate-100">{lead.required_by_date || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Delivery City</dt>
                    <dd className="text-slate-900 dark:text-slate-100">{lead.delivery_city || '-'}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Received (IST)</dt>
                    <dd className="font-mono text-slate-900 dark:text-slate-100">
                      {formatIstDateTimeShort(lead.created_at)}
                    </dd>
                  </div>
                  {lead.message && (
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Message</dt>
                      <dd className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        {lead.message}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* Pipeline Controls Form */}
              <form
                onSubmit={handleSaveLead}
                className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Pipeline, Owner &amp; Quote Value
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="drawer-stage" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Stage
                    </label>
                    <select
                      id="drawer-stage"
                      value={stage}
                      onChange={(e) => setStage(e.target.value as LeadStage)}
                      className={inputClass}
                    >
                      {LEAD_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  {stage === 'Lost' && (
                    <div>
                      <label htmlFor="drawer-lost" className="block text-xs font-medium text-[#D9232D]">
                        Lost Reason *
                      </label>
                      <select
                        id="drawer-lost"
                        value={lostReason}
                        onChange={(e) => setLostReason(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Select reason...</option>
                        {LOST_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="drawer-owner" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Owner
                    </label>
                    <select
                      id="drawer-owner"
                      value={ownerId}
                      onChange={(e) => setOwnerId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Unassigned</option>
                      {owners.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="drawer-quote-amt" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Quote Amount (INR, excl. GST)
                    </label>
                    <input
                      id="drawer-quote-amt"
                      type="number"
                      min="0"
                      step="1"
                      value={quoteAmountStr}
                      onChange={(e) => setQuoteAmountStr(e.target.value)}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                    <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      GST 18%: {formatInr(gst18)} · Total: {formatInr(totalWithGst)}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="drawer-fu-date" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Next Follow-up Date (DD-MM-YYYY)
                    </label>
                    <input
                      id="drawer-fu-date"
                      type="text"
                      placeholder="DD-MM-YYYY"
                      value={nextFollowupDate}
                      onChange={(e) => setNextFollowupDate(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label htmlFor="drawer-fu-time" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Time (IST)
                    </label>
                    <input
                      id="drawer-fu-time"
                      type="text"
                      placeholder="11:00"
                      value={nextFollowupTime}
                      onChange={(e) => setNextFollowupTime(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingLead}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1F1F6B] px-5 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                >
                  {savingLead ? 'Saving...' : 'Save Changes'}
                </button>
              </form>

              {/* Quotes Section */}
              <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                    Quotes ({quotes.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowQuoteForm((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#D9232D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B81C25]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Quote</span>
                  </button>
                </div>

                {showQuoteForm && (
                  <form onSubmit={handleCreateQuote} className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    {quoteItems.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          type="text"
                          required
                          placeholder="Line item description"
                          value={item.description}
                          onChange={(e) => {
                            const copy = [...quoteItems];
                            copy[idx].description = e.target.value;
                            setQuoteItems(copy);
                          }}
                          className="col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => {
                            const copy = [...quoteItems];
                            copy[idx].quantity = Math.max(1, Number(e.target.value) || 1);
                            setQuoteItems(copy);
                          }}
                          className="col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min="0"
                          placeholder="Unit Rs"
                          value={item.unitPrice}
                          onChange={(e) => {
                            const copy = [...quoteItems];
                            copy[idx].unitPrice = Math.max(0, Number(e.target.value) || 0);
                            setQuoteItems(copy);
                          }}
                          className="col-span-4 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setQuoteItems((prev) => [...prev, { description: '', quantity: 1, unitPrice: 0 }])
                      }
                      className="text-xs font-semibold text-[#1F1F6B] hover:underline dark:text-slate-300"
                    >
                      + Add line item
                    </button>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500">Valid Until (DD-MM-YYYY)</label>
                        <input
                          type="text"
                          value={quoteValidity}
                          onChange={(e) => setQuoteValidity(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500">Status</label>
                        <select
                          value={quoteStatus}
                          onChange={(e) => setQuoteStatus(e.target.value as 'Draft' | 'Sent')}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Sent">Sent</option>
                        </select>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      placeholder="Terms or delivery notes..."
                      value={quoteNotes}
                      onChange={(e) => setQuoteNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />

                    <button
                      type="submit"
                      disabled={creatingQuote}
                      className="rounded-xl bg-[#1F1F6B] px-4 py-2 text-xs font-semibold text-white"
                    >
                      {creatingQuote ? 'Saving quote...' : 'Save Quote'}
                    </button>
                  </form>
                )}

                {quotes.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {quotes.map((q) => (
                      <li
                        key={q.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div>
                          <span className="font-mono font-semibold">{q.id}</span> ·{' '}
                          <span className="font-semibold">{q.status}</span> ·{' '}
                          <span className="font-mono tabular-nums">{formatInr(q.total_amount)}</span>{' '}
                          <span className="text-slate-500">(incl. GST)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPrintQuote(q)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>PDF / Print</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Quick Follow-up Task */}
              <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Follow-up Tasks ({followups.length})
                </h3>
                <form onSubmit={handleCreateFollowup} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    placeholder="Task e.g. Call BME head for PO"
                    value={fuTitle}
                    onChange={(e) => setFuTitle(e.target.value)}
                    className="sm:col-span-6 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="DD-MM-YYYY"
                    value={fuDate}
                    onChange={(e) => setFuDate(e.target.value)}
                    className="sm:col-span-3 rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="11:00"
                    value={fuTime}
                    onChange={(e) => setFuTime(e.target.value)}
                    className="sm:col-span-1 rounded-xl border border-slate-300 px-2 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={creatingFu}
                    className="sm:col-span-2 rounded-xl bg-[#1F1F6B] px-3 py-2 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </form>

                {followups.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs">
                    {followups.map((f) => (
                      <li
                        key={f.id}
                        className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900"
                      >
                        <span className={f.is_done ? 'line-through text-slate-400' : ''}>
                          {f.title}
                        </span>
                        <span className="font-mono text-slate-500">
                          {f.due_date} {f.due_time} IST
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Consent & Connect Messaging */}
              <section className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                    Messaging via Connect ({messages.length + emails.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        disabled={currentUser.role === 'Read-only'}
                        checked={lead.consent_email !== false}
                        onChange={(e) => handleToggleConsent('consent_email', e.target.checked)}
                      />
                      <span>Email consent</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        disabled={currentUser.role === 'Read-only'}
                        checked={Boolean(lead.consent_whatsapp)}
                        onChange={(e) => handleToggleConsent('consent_whatsapp', e.target.checked)}
                      />
                      <span>WhatsApp consent</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        disabled={currentUser.role === 'Read-only'}
                        checked={Boolean(lead.consent_sms)}
                        onChange={(e) => handleToggleConsent('consent_sms', e.target.checked)}
                      />
                      <span>SMS consent</span>
                    </label>
                  </div>
                </div>

                {currentUser.role !== 'Read-only' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={msgChannel}
                        onChange={(e) => setMsgChannel(e.target.value as 'email' | 'whatsapp' | 'sms')}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="email">Email</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">SMS</option>
                      </select>
                      <select
                        value={templateKey}
                        onChange={(e) => setTemplateKey(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="acknowledgement">Template: Acknowledgement</option>
                        <option value="quote_followup">Template: Quote Follow-up</option>
                        <option value="thank_you_won">Template: Thank You After Won</option>
                        <option value="whatsapp_intro">Template: WhatsApp Intro</option>
                        <option value="sms_reminder">Template: SMS Reminder</option>
                      </select>
                      <button
                        type="button"
                        disabled={sendingEmail}
                        onClick={handleSendTemplateEmail}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#D9232D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>{sendingEmail ? 'Sending...' : `Send ${msgChannel.toUpperCase()}`}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={msgCustomBody}
                      onChange={(e) => setMsgCustomBody(e.target.value)}
                      placeholder="Optional custom message override (leave blank to use template)..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                )}

                {(messages.length > 0 || emails.length > 0) && (
                  <ul className="mt-3 space-y-2 text-xs">
                    {messages.map((m) => (
                      <li
                        key={m.id}
                        className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap justify-between gap-1 font-semibold">
                          <span>
                            [{m.channel.toUpperCase()}] {m.subject || m.template_key || 'Message'}
                          </span>
                          <span className="font-mono text-slate-500">
                            {formatIstDateTimeShort(m.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{m.body_preview}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          To {m.recipient} · Status: {m.status} · By {m.sent_by} · {m.provider}
                          {m.error_message ? ` — ${m.error_message}` : ''}
                        </p>
                      </li>
                    ))}
                    {emails.map((em) => (
                      <li
                        key={em.id}
                        className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap justify-between gap-1 font-semibold">
                          <span>[EMAIL] {em.subject}</span>
                          <span className="font-mono text-slate-500">
                            {formatIstDateTimeShort(em.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-500">
                          By {em.sent_by} · {em.provider}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Notes Timeline */}
              <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                  Notes Timeline ({notes.length})
                </h3>
                <form onSubmit={handleAddNote} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    placeholder="Add internal call or status note..."
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={addingNote}
                    className="rounded-xl bg-[#1F1F6B] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Add Note
                  </button>
                </form>

                {notes.length > 0 && (
                  <ul className="mt-4 space-y-2.5 text-xs">
                    {notes.map((n) => (
                      <li
                        key={n.id}
                        className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900"
                      >
                        <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-300">
                          <span>{n.author_name}</span>
                          <span className="font-mono text-slate-500">
                            {formatIstDateTimeShort(n.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-800 dark:text-slate-200">{n.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Owner-Only Permanent Delete */}
              {currentUser.role === 'Owner' && (
                <section className="rounded-2xl border border-red-200 bg-red-50/40 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-2 text-xs font-semibold text-[#D9232D] hover:underline"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete lead permanently (Owner only)</span>
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                        This permanently deletes the lead, notes, quotes, follow-ups, and email history, and writes to the audit log. Continue?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={handlePermanentDelete}
                          className="rounded-xl bg-[#D9232D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B81C25]"
                        >
                          {deleting ? 'Deleting...' : 'Confirm Permanent Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {printQuote && (
        <QuotePrintModal quote={printQuote} onClose={() => setPrintQuote(null)} />
      )}
    </div>
  );
};
