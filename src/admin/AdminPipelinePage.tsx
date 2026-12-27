import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  Download,
  FileText,
  Kanban,
  LayoutList,
  List,
  Search,
} from 'lucide-react';
import {
  adminFetch,
  formatInr,
  formatIstDateTimeShort,
  getUncontactedHours,
  LEAD_STAGES,
  LOST_REASONS,
  type AdminUser,
  type LeadRecord,
  type LeadStage,
} from './adminApi';
import { AdminQuotesPage } from './AdminQuotesPage';
import { AdminFollowupsPage } from './AdminFollowupsPage';
import { exportLeadsCsvFromFirestore } from './firebaseAdminAdapter';
import { isExpressBackendActive } from './adminApi';
import { isFirebaseConfigured } from '../lib/firebase';

type PipelineTab = 'leads' | 'quotes' | 'followups';

const FUNNEL_STAGES: LeadStage[] = [
  'New',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Won',
  'Lost',
];

const PROGRESSION_STAGES: LeadStage[] = [
  'New',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Won',
];

interface AdminPipelinePageProps {
  currentUser: AdminUser;
  onOpenLead: (leadId: string) => void;
  onPendingCountChange: (count: number) => void;
  onChanged?: () => void;
  refreshToken: number;
  initialTab?: PipelineTab;
}

export const AdminPipelinePage: React.FC<AdminPipelinePageProps> = ({
  currentUser,
  onOpenLead,
  onPendingCountChange,
  onChanged,
  refreshToken,
  initialTab,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab') as PipelineTab | null;
  const activeTab: PipelineTab =
    paramTab === 'quotes' || paramTab === 'followups' || paramTab === 'leads'
      ? paramTab
      : initialTab || 'leads';

  const setActiveTab = (tab: PipelineTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [allLeads, setAllLeads] = useState<LeadRecord[]>([]);
  const [owners, setOwners] = useState<{ id: string; name: string; email: string; role: string }[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>(searchParams.get('stage') || '');
  const [typeFilter, setTypeFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Selection & Bulk Actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOwnerId, setBulkOwnerId] = useState('');
  const [bulkStage, setBulkStage] = useState<LeadStage>('Contacted');

  // Drag & Drop + Lost Reason Modal
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [lostPrompt, setLostPrompt] = useState<{
    mode: 'single' | 'bulk';
    leadId?: string;
  } | null>(null);
  const [selectedLostReason, setSelectedLostReason] = useState<string>('price');

  const canMutate = currentUser.role !== 'Read-only';
  const canExport = currentUser.role === 'Owner' || currentUser.role === 'Manager';
  const useFirebaseExport = !isExpressBackendActive() && isFirebaseConfigured;

  const loadAllLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (fromDate.trim() && toDate.trim()) {
        qs.set('from', fromDate.trim());
        qs.set('to', toDate.trim());
      }
      const res = await adminFetch<{
        ok: true;
        leads: LeadRecord[];
        owners: { id: string; name: string; email: string; role: string }[];
        cities: string[];
        sources?: string[];
      }>(`/api/admin/leads?${qs}`);

      const loaded = res.leads || [];
      setAllLeads(loaded);
      setOwners(res.owners || []);
      setCities(res.cities || []);
      const derivedSources =
        res.sources && res.sources.length > 0
          ? res.sources
          : Array.from(new Set(loaded.map((l) => l.source_page).filter(Boolean))).sort();
      setSources(derivedSources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pipeline leads.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadAllLeads();
  }, [loadAllLeads, refreshToken]);

  // Funnel strip metrics (computed over non-stage-filtered leads so stage counts stay visible when clicking a stage)
  const funnelMetrics = useMemo(() => {
    const base = allLeads.filter((l) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          l.hospital.toLowerCase().includes(q) ||
          l.contact_name.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          l.email.toLowerCase().includes(q) ||
          l.id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (typeFilter && l.enquiry_type !== typeFilter) return false;
      if (ownerFilter && l.owner_id !== ownerFilter) return false;
      if (cityFilter && l.delivery_city !== cityFilter) return false;
      if (sourceFilter && l.source_page !== sourceFilter) return false;
      return true;
    });

    const stageStats = new Map<LeadStage, { count: number; valueInr: number }>();
    for (const s of FUNNEL_STAGES) {
      stageStats.set(s, { count: 0, valueInr: 0 });
    }
    for (const l of base) {
      const bucket = stageStats.get(l.stage);
      if (bucket) {
        bucket.count += 1;
        bucket.valueInr += Number(l.quote_amount || 0);
      }
    }

    return FUNNEL_STAGES.map((stage, idx) => {
      const current = stageStats.get(stage) || { count: 0, valueInr: 0 };
      let convPct: number | null = null;
      if (stage !== 'Lost' && idx > 0) {
        const reachedNow = PROGRESSION_STAGES.slice(idx).reduce(
          (sum, st) => sum + (stageStats.get(st)?.count || 0),
          0
        );
        const reachedPrev = PROGRESSION_STAGES.slice(idx - 1).reduce(
          (sum, st) => sum + (stageStats.get(st)?.count || 0),
          0
        );
        convPct = reachedPrev > 0 ? Math.round((reachedNow / reachedPrev) * 100) : 0;
      } else if (stage === 'Lost') {
        const totalActive = base.filter((l) => l.stage !== 'Archived').length;
        convPct = totalActive > 0 ? Math.round((current.count / totalActive) * 100) : 0;
      }
      return {
        stage,
        count: current.count,
        valueInr: current.valueInr,
        convPct,
      };
    });
  }, [allLeads, search, typeFilter, ownerFilter, cityFilter, sourceFilter]);

  const filteredLeads = useMemo(() => {
    return allLeads.filter((l) => {
      if (stageFilter && l.stage !== stageFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          l.hospital.toLowerCase().includes(q) ||
          l.contact_name.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          l.email.toLowerCase().includes(q) ||
          l.id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (typeFilter && l.enquiry_type !== typeFilter) return false;
      if (ownerFilter && l.owner_id !== ownerFilter) return false;
      if (cityFilter && l.delivery_city !== cityFilter) return false;
      if (sourceFilter && l.source_page !== sourceFilter) return false;
      return true;
    });
  }, [allLeads, stageFilter, search, typeFilter, ownerFilter, cityFilter, sourceFilter]);

  const lostBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; valueInr: number }>();
    for (const l of allLeads) {
      if (l.stage !== 'Lost') continue;
      const reason = l.lost_reason?.trim() || 'Unspecified';
      const entry = map.get(reason) || { count: 0, valueInr: 0 };
      entry.count += 1;
      entry.valueInr += Number(l.quote_amount || 0);
      map.set(reason, entry);
    }
    return Array.from(map.entries())
      .map(([reason, stats]) => ({ reason, ...stats }))
      .sort((a, b) => b.count - a.count);
  }, [allLeads]);

  const totalLostCount = lostBreakdown.reduce((s, r) => s + r.count, 0);

  async function moveLeadStage(leadId: string, nextStage: LeadStage, lostReason = '') {
    if (!canMutate) return;
    if (nextStage === 'Lost' && !lostReason) {
      setLostPrompt({ mode: 'single', leadId });
      return;
    }
    try {
      await adminFetch(`/api/admin/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage, lostReason }),
      });
      await loadAllLeads();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stage.');
    }
  }

  async function runBulkAction(
    action: 'assign_owner' | 'change_stage' | 'archive',
    extra: Record<string, unknown> = {}
  ) {
    if (!canMutate || selectedIds.length === 0) return;
    if (action === 'change_stage' && extra.stage === 'Lost' && !extra.lostReason) {
      setLostPrompt({ mode: 'bulk' });
      return;
    }
    try {
      await adminFetch('/api/admin/leads/bulk', {
        method: 'POST',
        body: JSON.stringify({ leadIds: selectedIds, action, ...extra }),
      });
      setSelectedIds([]);
      await loadAllLeads();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk action failed.');
    }
  }

  async function handleExportCsv() {
    if (useFirebaseExport) {
      exportLeadsCsvFromFirestore().catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to export CSV.')
      );
      return;
    }
    try {
      const resp = await fetch('/api/admin/leads/export', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!resp.ok) throw new Error(`Export failed (${resp.status}).`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sunmedx-leads.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function confirmLostReasonSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lostPrompt) return;
    if (lostPrompt.mode === 'single' && lostPrompt.leadId) {
      await moveLeadStage(lostPrompt.leadId, 'Lost', selectedLostReason);
    } else if (lostPrompt.mode === 'bulk') {
      await runBulkAction('change_stage', { stage: 'Lost', lostReason: selectedLostReason });
    }
    setLostPrompt(null);
  }

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Pipeline</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Unified workspace for hospital leads, quotes, and follow-up tasks (all times IST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Pipeline sections"
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-[#121629]"
          >
            {([
              { id: 'leads', label: 'Leads', icon: LayoutList },
              { id: 'quotes', label: 'Quotes', icon: FileText },
              { id: 'followups', label: 'Follow-ups', icon: CalendarClock },
            ] as const).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1F1F6B] text-white dark:bg-[#D9232D]'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'leads' && (
            <>
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-[#121629]">
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${
                    viewMode === 'kanban'
                      ? 'bg-[#1F1F6B] text-white'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Kanban className="h-3.5 w-3.5" />
                  <span>Board</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${
                    viewMode === 'list'
                      ? 'bg-[#1F1F6B] text-white'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>List</span>
                </button>
              </div>

              {canExport && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#121629] dark:text-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Funnel Strip (New, Contacted, Quote Sent, Negotiation, Won, Lost) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {funnelMetrics.map((step) => {
          const isSelected = stageFilter === step.stage;
          const isLost = step.stage === 'Lost';
          return (
            <button
              key={step.stage}
              type="button"
              onClick={() => {
                setStageFilter((prev) => (prev === step.stage ? '' : step.stage));
                if (activeTab !== 'leads') setActiveTab('leads');
              }}
              className={`rounded-2xl border p-3.5 text-left transition-colors ${
                isSelected
                  ? isLost
                    ? 'border-[#D9232D] bg-[#D9232D] text-white'
                    : 'border-[#1F1F6B] bg-[#1F1F6B] text-white dark:border-[#D9232D] dark:bg-[#D9232D]'
                  : 'border-slate-200 bg-white text-slate-900 hover:border-[#1F1F6B] dark:border-slate-800 dark:bg-[#121629] dark:text-white dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-xs font-bold ${
                    isSelected
                      ? 'text-white'
                      : isLost
                      ? 'text-[#D9232D]'
                      : 'text-[#1F1F6B] dark:text-slate-100'
                  }`}
                >
                  {step.stage}
                </span>
                {step.convPct !== null && (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      isSelected ? 'text-white/90' : 'text-slate-600 dark:text-slate-400'
                    }`}
                    title={isLost ? '% of total active leads' : 'Conversion from previous stage'}
                  >
                    {step.convPct}%
                  </span>
                )}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{step.count}</div>
              <div
                className={`mt-1 truncate font-mono text-[11px] tabular-nums ${
                  isSelected ? 'text-white/90' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {formatInr(step.valueInr)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'quotes' ? (
        <AdminQuotesPage onOpenLead={onOpenLead} refreshToken={refreshToken} embedded />
      ) : activeTab === 'followups' ? (
        <AdminFollowupsPage
          onOpenLead={onOpenLead}
          onPendingCountChange={onPendingCountChange}
          onChanged={onChanged}
          refreshToken={refreshToken}
          embedded
        />
      ) : (
        <div className="space-y-5">
          {/* Filters Bar */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6 dark:border-slate-800 dark:bg-[#121629]">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search hospital, contact, phone, email or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              aria-label="Filter by stage"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">All stages</option>
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by enquiry type"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">All types</option>
              {['Spares', 'Consumables', 'Equipment', 'AMC-CMC', 'Procurement advice', 'CMMS demo', 'General'].map(
                (t) => <option key={t} value={t}>{t}</option>
              )}
            </select>

            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              aria-label="Filter by owner"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">All owners</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>

            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              aria-label="Filter by city"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>

            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Filter by source page"
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">All sources</option>
                {sources.map((src) => <option key={src} value={src}>{src}</option>)}
              </select>

              <span className="text-xs text-slate-600 dark:text-slate-400">Date (DD-MM-YYYY):</span>
              <input
                type="text"
                placeholder="From"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                placeholder="To"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />

              {(search || stageFilter || typeFilter || ownerFilter || cityFilter || sourceFilter || fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStageFilter('');
                    setTypeFilter('');
                    setOwnerFilter('');
                    setCityFilter('');
                    setSourceFilter('');
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-xs font-semibold text-[#D9232D] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Bulk Action Bar */}
          {canMutate && selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#1F1F6B]/30 bg-white p-3 text-xs dark:border-slate-700 dark:bg-[#121629]">
              <span className="font-bold text-[#1F1F6B] dark:text-white">
                {selectedIds.length} selected
              </span>
              <select
                value={bulkOwnerId}
                onChange={(e) => setBulkOwnerId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">Assign owner...</option>
                {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <button
                type="button"
                onClick={() => runBulkAction('assign_owner', { ownerId: bulkOwnerId })}
                className="rounded-lg bg-[#1F1F6B] px-3 py-1.5 font-semibold text-white"
              >
                Apply Owner
              </button>
              <select
                value={bulkStage}
                onChange={(e) => setBulkStage(e.target.value as LeadStage)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              >
                {LEAD_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button
                type="button"
                onClick={() => runBulkAction('change_stage', { stage: bulkStage })}
                className="rounded-lg bg-[#1F1F6B] px-3 py-1.5 font-semibold text-white"
              >
                Move Stage
              </button>
              <button
                type="button"
                onClick={() => runBulkAction('archive')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Archive
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          {/* Board / List Views */}
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]"
                />
              ))}
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-[#121629]">
              <p className="text-base font-bold text-[#1F1F6B] dark:text-white">
                No matching leads in pipeline
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Adjust your filters or submit a test enquiry on the public portal to see leads here.
              </p>
            </div>
          ) : viewMode === 'kanban' ? (
            <div className="flex gap-4 overflow-x-auto pb-4">
              {LEAD_STAGES.filter((st) => !stageFilter || st === stageFilter).map((stage) => {
                const colLeads = filteredLeads.filter((l) => l.stage === stage);
                return (
                  <div
                    key={stage}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggingLeadId) {
                        moveLeadStage(draggingLeadId, stage);
                        setDraggingLeadId(null);
                      }
                    }}
                    className="flex w-76 shrink-0 flex-col rounded-2xl border border-slate-200 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-[#101426]"
                  >
                    <div className="mb-3 flex items-center justify-between px-1">
                      <h2 className="text-xs font-bold text-[#1F1F6B] dark:text-white">{stage}</h2>
                      <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                        {colLeads.length}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {colLeads.map((lead) => {
                        const uncontactedHrs = getUncontactedHours(lead);
                        const isOver24 = uncontactedHrs >= 24;
                        return (
                          <div
                            key={lead.id}
                            draggable={canMutate}
                            onDragStart={() => setDraggingLeadId(lead.id)}
                            className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-[#1F1F6B] dark:border-slate-800 dark:bg-[#151A30] dark:hover:border-slate-500"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <label className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(lead.id)}
                                  onChange={() => toggleSelect(lead.id)}
                                  className="h-3.5 w-3.5 rounded border-slate-300"
                                />
                                <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  {lead.id}
                                </span>
                              </label>
                              {uncontactedHrs > 0 && (
                                <span
                                  className={`font-mono text-[11px] font-bold tabular-nums ${
                                    isOver24 ? 'text-[#D9232D]' : 'text-slate-500'
                                  }`}
                                >
                                  {uncontactedHrs}h
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => onOpenLead(lead.id)}
                              className="mt-1.5 block w-full text-left"
                            >
                              <p className="text-sm font-bold text-[#1F1F6B] dark:text-white">
                                {lead.hospital}
                              </p>
                              <p className="text-xs text-slate-700 dark:text-slate-300">
                                {lead.contact_name} · {lead.delivery_city || 'India'}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span className="font-semibold text-[#D9232D]">{lead.enquiry_type}</span>
                                {lead.quote_amount > 0 && (
                                  <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                    {formatInr(lead.quote_amount)}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                                <span>{lead.owner_name || 'Unassigned'}</span>
                                <span className="font-mono">
                                  {formatIstDateTimeShort(lead.created_at).split(' ')[0]}
                                </span>
                              </div>
                              {lead.lost_reason && lead.stage === 'Lost' && (
                                <p className="mt-1 text-[11px] font-semibold text-[#D9232D]">
                                  Reason: {lead.lost_reason}
                                </p>
                              )}
                              {lead.next_followup_at && (
                                <p className="mt-1 font-mono text-[11px] text-[#1F1F6B] dark:text-slate-200">
                                  Next: {lead.next_followup_at}
                                </p>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  <tr>
                    <th className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={selectedIds.length === filteredLeads.length && filteredLeads.length > 0}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? filteredLeads.map((l) => l.id) : [])
                        }
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold">Hospital &amp; Contact</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">City</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Stage</th>
                    <th className="px-4 py-3 font-semibold">Owner</th>
                    <th className="px-4 py-3 text-right font-semibold">Quote (INR)</th>
                    <th className="px-4 py-3 font-semibold">Received (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums dark:divide-slate-800">
                  {filteredLeads.map((lead) => {
                    const uncontactedHrs = getUncontactedHours(lead);
                    return (
                      <tr key={lead.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/60">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(lead.id)}
                            onChange={() => toggleSelect(lead.id)}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenLead(lead.id)}
                            className="text-left hover:underline"
                          >
                            <div className="font-bold text-[#1F1F6B] dark:text-white">
                              {lead.hospital}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-400">
                              {lead.contact_name} · <span className="font-mono">{lead.id}</span>
                              {uncontactedHrs >= 24 && (
                                <span className="ml-2 font-mono font-semibold text-[#D9232D]">
                                  ({uncontactedHrs}h uncontacted)
                                </span>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-[#D9232D]">
                          {lead.enquiry_type}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                          {lead.delivery_city || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                          {lead.source_page || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span>{lead.stage}</span>
                          {lead.stage === 'Lost' && lead.lost_reason && (
                            <span className="block text-[11px] font-normal text-[#D9232D]">
                              {lead.lost_reason}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                          {lead.owner_name || 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold">
                          {lead.quote_amount > 0 ? formatInr(lead.quote_amount) : '-'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {formatIstDateTimeShort(lead.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Lost Reasons Breakdown */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                Lost Reasons Breakdown
              </h2>
              <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                Total lost: {totalLostCount}
              </span>
            </div>
            {lostBreakdown.length === 0 ? (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                No leads marked as Lost yet. Moving a lead to Lost always requires selecting a reason.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {lostBreakdown.map((item) => {
                  const pct = totalLostCount > 0 ? Math.round((item.count / totalLostCount) * 100) : 0;
                  return (
                    <div
                      key={item.reason}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                        <span className="capitalize">{item.reason}</span>
                        <span className="font-mono text-[#D9232D] tabular-nums">{pct}%</span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between">
                        <span className="text-xl font-bold tabular-nums text-[#1F1F6B] dark:text-white">
                          {item.count}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                          {formatInr(item.valueInr)}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div className="h-full rounded-full bg-[#D9232D]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Lost Reason Modal */}
      {lostPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={confirmLostReasonSubmit}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#121629]"
          >
            <h3 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              Select Lost Reason
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              A reason is required before moving leads to Lost.
            </p>
            <select
              value={selectedLostReason}
              onChange={(e) => setSelectedLostReason(e.target.value)}
              className="mt-4 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLostPrompt(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#D9232D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B81C25]"
              >
                Confirm Lost
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
