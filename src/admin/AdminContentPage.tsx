import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileEdit,
  History,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  adminFetch,
  formatIstDateTimeShort,
  type AdminUser,
  type ContentVersionRecord,
} from './adminApi';

interface AdminContentPageProps {
  currentUser: AdminUser;
}

interface ContentSlugDef {
  slug: string;
  label: string;
  contentType: 'pricing' | 'faq' | 'policy';
  defaultTitle: string;
}

const CONTENT_SLUGS: ContentSlugDef[] = [
  { slug: 'pricing', label: 'Pricing Plans', contentType: 'pricing', defaultTitle: 'Annual plans in INR' },
  { slug: 'faqs', label: 'FAQs', contentType: 'faq', defaultTitle: 'Frequently asked questions' },
  { slug: 'privacy-policy', label: 'Privacy Policy', contentType: 'policy', defaultTitle: 'Privacy Policy' },
  { slug: 'terms-and-conditions', label: 'Terms & Conditions', contentType: 'policy', defaultTitle: 'Terms & Conditions' },
  { slug: 'refund-policy', label: 'Refund Policy', contentType: 'policy', defaultTitle: 'Refund & Cancellation Policy' },
  { slug: 'shipping-policy', label: 'Shipping & Delivery Policy', contentType: 'policy', defaultTitle: 'Shipping & Onboarding Policy' },
];

interface PolicySection {
  heading: string;
  text: string;
}

interface FaqItem {
  question: string;
  answer: string;
}

interface PricingTier {
  name: string;
  price: string;
  period: string;
  limits: string;
  summary: string;
  highlights: string[];
  featured: boolean;
}

export const AdminContentPage: React.FC<AdminContentPageProps> = ({ currentUser }) => {
  const canEdit = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const [versions, setVersions] = useState<ContentVersionRecord[]>([]);
  const [activeSlug, setActiveSlug] = useState<string>('privacy-policy');
  const [title, setTitle] = useState('');
  const [policySections, setPolicySections] = useState<PolicySection[]>([]);
  const [faqItems, setFaqItems] = useState<FaqItem[]>([]);
  const [pricingTiers, setPricingTiers] = useState<PricingTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const activeDef = CONTENT_SLUGS.find((c) => c.slug === activeSlug) || CONTENT_SLUGS[0];
  const slugVersions = versions.filter((v) => v.slug === activeSlug);

  const loadContent = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminFetch<{ ok: true; versions: ContentVersionRecord[] }>(
        '/api/admin/content'
      );
      setVersions(res.versions || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load content versions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  const hydrateEditor = useCallback(
    (def: ContentSlugDef, version?: ContentVersionRecord) => {
      setTitle(version?.title || def.defaultTitle);
      const body = Array.isArray(version?.body) ? version.body : [];
      if (def.contentType === 'policy') {
        setPolicySections(
          body.length > 0
            ? (body as { heading?: string; text?: string; body?: string }[]).map((s) => ({
                heading: String(s.heading || ''),
                text: String(s.text || s.body || ''),
              }))
            : [{ heading: 'Overview', text: '{{legal_entity}} operates {{brand_name}}.' }]
        );
      } else if (def.contentType === 'faq') {
        setFaqItems(
          body.length > 0
            ? (body as FaqItem[]).map((f) => ({
                question: String(f.question || ''),
                answer: String(f.answer || ''),
              }))
            : [{ question: '', answer: '' }]
        );
      } else {
        setPricingTiers(
          body.length > 0
            ? (body as PricingTier[]).map((t) => ({
                name: String(t.name || ''),
                price: String(t.price || ''),
                period: String(t.period || ''),
                limits: String(t.limits || ''),
                summary: String(t.summary || ''),
                highlights: Array.isArray(t.highlights) ? t.highlights.map(String) : [],
                featured: Boolean(t.featured),
              }))
            : [
                {
                  name: 'Starter',
                  price: 'Rs 1,80,000',
                  period: '/year',
                  limits: 'Up to 100 assets · 5 users',
                  summary: 'For smaller hospitals building a structured biomedical equipment register.',
                  highlights: ['Up to 100 biomedical assets', '5 team user accounts'],
                  featured: false,
                },
              ]
        );
      }
    },
    []
  );

  useEffect(() => {
    if (loading) return;
    const slugList = versions.filter((v) => v.slug === activeSlug);
    const latest = slugList.find((v) => v.status === 'published') || slugList[0];
    hydrateEditor(activeDef, latest);
  }, [activeSlug, activeDef, loading, versions, hydrateEditor]);

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    const body =
      activeDef.contentType === 'policy'
        ? policySections
        : activeDef.contentType === 'faq'
        ? faqItems
        : pricingTiers;
    try {
      const res = await adminFetch<{ ok: true; id: string; version_number: number }>(
        '/api/admin/content/draft',
        {
          method: 'POST',
          body: JSON.stringify({
            slug: activeDef.slug,
            title: title || activeDef.defaultTitle,
            content_type: activeDef.contentType,
            body,
          }),
        }
      );
      setSuccessMsg(`Saved draft v${res.version_number} for ${activeDef.label}. Publish it when ready.`);
      await loadContent();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(id: string, versionNumber: number) {
    if (!canEdit) return;
    setPublishingId(id);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminFetch<{ ok: true; last_updated: string }>(
        `/api/admin/content/${encodeURIComponent(id)}/publish`,
        { method: 'POST' }
      );
      setSuccessMsg(`Published v${versionNumber}. Last updated set to ${res.last_updated}.`);
      await loadContent();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setPublishingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Content &amp; Policies</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Edit pricing plans, FAQs, and policy pages with version history. Published policies keep their <span className="font-mono text-xs">DD-MM-YYYY</span> &ldquo;Last updated&rdquo; date and support placeholders like <span className="font-mono text-xs">{'{{legal_entity}}'}</span>, <span className="font-mono text-xs">{'{{brand_name}}'}</span>, <span className="font-mono text-xs">{'{{email}}'}</span>, and <span className="font-mono text-xs">{'{{phone}}'}</span>.
        </p>
      </div>

      {/* Slug Tabs */}
      <div className="flex flex-wrap gap-2">
        {CONTENT_SLUGS.map((item) => (
          <button
            key={item.slug}
            type="button"
            onClick={() => {
              setActiveSlug(item.slug);
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              activeSlug === item.slug
                ? 'border-[#1F1F6B] bg-[#1F1F6B] text-white dark:border-[#D9232D] dark:bg-[#D9232D]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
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
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Editor */}
          <form
            onSubmit={handleSaveDraft}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-[#121629]"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <FileEdit className="h-4 w-4 text-[#1F1F6B] dark:text-indigo-300" />
              <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">{activeDef.label}</h2>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Page / Section Title</label>
              <input
                type="text"
                disabled={!canEdit}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {/* Policy Sections Editor */}
            {activeDef.contentType === 'policy' && (
              <div className="space-y-3">
                {policySections.map((sec, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">Section {idx + 1}</span>
                      {canEdit && policySections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPolicySections((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 hover:text-red-700"
                          aria-label="Remove section"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      placeholder="Section heading"
                      value={sec.heading}
                      onChange={(e) =>
                        setPolicySections((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, heading: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={4}
                      disabled={!canEdit}
                      placeholder="Section body text"
                      value={sec.text}
                      onChange={(e) =>
                        setPolicySections((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setPolicySections((prev) => [...prev, { heading: '', text: '' }])}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add section
                  </button>
                )}
              </div>
            )}

            {/* FAQ Editor */}
            {activeDef.contentType === 'faq' && (
              <div className="space-y-3">
                {faqItems.map((faq, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">FAQ {idx + 1}</span>
                      {canEdit && faqItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setFaqItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600"
                          aria-label="Remove FAQ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      placeholder="Question"
                      value={faq.question}
                      onChange={(e) =>
                        setFaqItems((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      placeholder="Answer"
                      value={faq.answer}
                      onChange={(e) =>
                        setFaqItems((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, answer: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setFaqItems((prev) => [...prev, { question: '', answer: '' }])}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add FAQ
                  </button>
                )}
              </div>
            )}

            {/* Pricing Tiers Editor */}
            {activeDef.contentType === 'pricing' && (
              <div className="space-y-4">
                {pricingTiers.map((tier, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">Tier {idx + 1}</span>
                      {canEdit && pricingTiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPricingTiers((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600"
                          aria-label="Remove tier"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <input
                        type="text"
                        disabled={!canEdit}
                        placeholder="Plan name"
                        value={tier.name}
                        onChange={(e) =>
                          setPricingTiers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                          )
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        disabled={!canEdit}
                        placeholder="Price (e.g. Rs 1,80,000)"
                        value={tier.price}
                        onChange={(e) =>
                          setPricingTiers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, price: e.target.value } : item))
                          )
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        disabled={!canEdit}
                        placeholder="Period (/year)"
                        value={tier.period}
                        onChange={(e) =>
                          setPricingTiers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, period: e.target.value } : item))
                          )
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      placeholder="Limits (e.g. Up to 100 assets · 5 users)"
                      value={tier.limits}
                      onChange={(e) =>
                        setPricingTiers((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, limits: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      disabled={!canEdit}
                      placeholder="Summary"
                      value={tier.summary}
                      onChange={(e) =>
                        setPricingTiers((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, summary: e.target.value } : item))
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      placeholder="Highlights (one per line)"
                      value={tier.highlights.join('\n')}
                      onChange={(e) =>
                        setPricingTiers((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, highlights: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) }
                              : item
                          )
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <label className="mt-2 inline-flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={tier.featured}
                        onChange={(e) =>
                          setPricingTiers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, featured: e.target.checked } : item))
                          )
                        }
                      />
                      <span>Highlight as &ldquo;Most common&rdquo;</span>
                    </label>
                  </div>
                ))}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setPricingTiers((prev) => [
                        ...prev,
                        { name: '', price: '', period: '/year', limits: '', summary: '', highlights: [], featured: false },
                      ])
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add pricing tier
                  </button>
                )}
              </div>
            )}

            {canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-[#1F1F6B] px-5 text-xs font-semibold text-white hover:bg-[#171754] disabled:opacity-60"
                >
                  {saving ? 'Saving draft...' : 'Save new draft version'}
                </button>
              </div>
            )}
          </form>

          {/* Version History */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <History className="h-4 w-4 text-[#1F1F6B] dark:text-indigo-300" />
              <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">Version History</h2>
            </div>

            {slugVersions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved versions yet. Public pages currently show built-in default copy until you save and publish a version.
              </p>
            ) : (
              <div className="space-y-2.5">
                {slugVersions.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        v{v.version_number}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          v.status === 'published'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {v.status}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-500 dark:text-slate-400">
                      Updated: <span className="font-mono">{v.last_updated}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      By {v.created_by} · {formatIstDateTimeShort(v.created_at)}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => hydrateEditor(activeDef, v)}
                        className="inline-flex h-7 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        Load into editor
                      </button>
                      {canEdit && v.status !== 'published' && (
                        <button
                          type="button"
                          disabled={publishingId === v.id}
                          onClick={() => handlePublish(v.id, v.version_number)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#D9232D] px-2.5 text-[11px] font-semibold text-white hover:bg-[#B81C25] disabled:opacity-60"
                        >
                          <Send className="h-3 w-3" />
                          <span>{publishingId === v.id ? 'Publishing...' : 'Publish'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
