import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Calendar, Clock, FileCheck2 } from 'lucide-react';
import {
  adminFetch,
  formatInr,
  formatIstDateTimeShort,
  getTodayIstDdMmYyyy,
} from './adminApi';

interface DashboardData {
  kpis: {
    newToday: number;
    newThisWeek: number;
    uncontactedOver24h: number;
    quotesSentCount: number;
    wonThisMonthCount: number;
    quotedValueInr: number;
    wonValueInr: number;
    waitlistSignups?: number;
    appsLive?: number;
    appsDown?: number;
  };
  funnel: {
    stage: string;
    count: number;
    cumulativeCount: number;
    conversionPct: number;
  }[];
  lostCount: number;
  byEnquiryType: { label: string; count: number }[];
  bySourcePage: { label: string; count: number }[];
  needsAttention: {
    uncontactedOver24h: {
      id: string;
      hospital: string;
      contact_name: string;
      enquiry_type: string;
      created_at: string;
    }[];
    dueToday: {
      id: string;
      lead_id: string;
      title: string;
      due_date: string;
      due_time: string;
      hospital: string;
    }[];
    overdueFollowups: {
      id: string;
      lead_id: string;
      title: string;
      due_date: string;
      due_time: string;
      hospital: string;
    }[];
    quotesNoReply: {
      id: string;
      hospital: string;
      contact_name: string;
      quote_amount: number;
      updated_at: string;
    }[];
  };
  pendingFollowupsCount: number;
}

interface AdminDashboardPageProps {
  onOpenLead: (leadId: string) => void;
  onPendingCountChange: (count: number) => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  onOpenLead,
  onPendingCountChange,
}) => {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'custom'>('30d');
  const [customFrom, setCustomFrom] = useState(getTodayIstDdMmYyyy());
  const [customTo, setCustomTo] = useState(getTodayIstDdMmYyyy());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom') {
        qs.set('from', customFrom);
        qs.set('to', customTo);
      }
      const res = await adminFetch<DashboardData & { ok: true }>(`/api/admin/dashboard?${qs}`);
      setData(res);
      onPendingCountChange(res.pendingFollowupsCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo, onPendingCountChange]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]" />
      </div>
    );
  }

  const maxFunnel = Math.max(1, ...(data?.funnel.map((f) => f.cumulativeCount) || [1]));

  return (
    <div className="space-y-8">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Lead Funnel Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Hospital biomedical leads, quotes, and follow-up pipeline in IST.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#121629]">
            {([
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 days' },
              { id: '30d', label: '30 days' },
              { id: 'custom', label: 'Custom' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  range === opt.id
                    ? 'bg-[#1F1F6B] text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                placeholder="DD-MM-YYYY"
                aria-label="From date DD-MM-YYYY"
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="text"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                placeholder="DD-MM-YYYY"
                aria-label="To date DD-MM-YYYY"
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={loadDashboard}
                className="rounded-xl bg-[#D9232D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B81C25]"
              >
                Apply
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* 7 Required Hub KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'New leads today', value: String(data.kpis.newToday), warn: false },
              {
                label: 'Uncontacted (>24h)',
                value: String(data.kpis.uncontactedOver24h),
                warn: data.kpis.uncontactedOver24h > 0,
              },
              { label: 'Quotes sent', value: String(data.kpis.quotesSentCount), warn: false },
              { label: 'Won this month', value: String(data.kpis.wonThisMonthCount), warn: false },
              { label: 'Waitlist signups', value: String(data.kpis.waitlistSignups ?? 0), warn: false },
              { label: 'Apps live', value: String(data.kpis.appsLive ?? 0), warn: false },
              {
                label: 'Apps down',
                value: String(data.kpis.appsDown ?? 0),
                warn: (data.kpis.appsDown ?? 0) > 0,
              },
              { label: 'Won value', value: formatInr(data.kpis.wonValueInr), warn: false },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </p>
                <p
                  className={`mt-2 text-2xl font-bold tabular-nums ${
                    kpi.warn ? 'text-[#D9232D]' : 'text-[#1F1F6B] dark:text-white'
                  }`}
                >
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* Funnel + Breakdowns */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Funnel Chart */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-[#121629]">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  Conversion Funnel
                </h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Lost separately: {data.lostCount}
                </span>
              </div>

              <div className="mt-5 space-y-4">
                {data.funnel.map((step, idx) => {
                  const pctWidth = Math.max(4, Math.round((step.cumulativeCount / maxFunnel) * 100));
                  return (
                    <div key={step.stage} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {step.stage}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          <span>Currently in stage: {step.count}</span>
                          {idx > 0 && (
                            <span className="font-semibold text-[#1F1F6B] dark:text-slate-200">
                              {step.conversionPct}% from prev
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            step.stage === 'Won' ? 'bg-emerald-600' : 'bg-[#1F1F6B] dark:bg-[#3B42A8]'
                          }`}
                          style={{ width: `${pctWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Enquiry Type & Source Page */}
            <section className="space-y-6 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  By Enquiry Type
                </h2>
                {data.byEnquiryType.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">No leads yet</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    {data.byEnquiryType.map((item) => (
                      <li key={item.label} className="flex items-center justify-between py-2">
                        <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                        <span className="font-mono font-semibold tabular-nums">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  By Source Page
                </h2>
                {data.bySourcePage.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">No leads yet</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    {data.bySourcePage.map((item) => (
                      <li key={item.label} className="flex items-center justify-between py-2">
                        <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                        <span className="font-mono font-semibold tabular-nums">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Needs Attention */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
            <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
              Needs Attention
            </h2>
            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Uncontacted > 24h */}
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
                  <Clock className="h-4 w-4" />
                  <span>Uncontacted over 24 hours ({data.needsAttention.uncontactedOver24h.length})</span>
                </div>
                {data.needsAttention.uncontactedOver24h.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">All caught up.</p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.uncontactedOver24h.map((lead) => (
                      <li key={lead.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
                        >
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {lead.hospital} · {lead.contact_name}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {formatIstDateTimeShort(lead.created_at)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Follow-ups due today */}
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1F6B] dark:text-slate-200">
                  <Calendar className="h-4 w-4" />
                  <span>Follow-ups due today ({data.needsAttention.dueToday.length})</span>
                </div>
                {data.needsAttention.dueToday.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">None due today.</p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.dueToday.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(item.lead_id)}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
                        >
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {item.hospital} — {item.title}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {item.due_time} IST
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Overdue follow-ups */}
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#D9232D]">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Overdue follow-ups ({data.needsAttention.overdueFollowups.length})</span>
                </div>
                {data.needsAttention.overdueFollowups.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No overdue tasks.</p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.overdueFollowups.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(item.lead_id)}
                          className="flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50/40 px-3 py-2 text-left text-xs hover:bg-red-50 dark:border-red-900/50 dark:bg-red-950/20"
                        >
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {item.hospital} — {item.title}
                          </span>
                          <span className="font-mono text-[#D9232D] tabular-nums">
                            {item.due_date}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Quotes with no reply after 7 days */}
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
                  <FileCheck2 className="h-4 w-4" />
                  <span>Quotes awaiting reply &gt; 7 days ({data.needsAttention.quotesNoReply.length})</span>
                </div>
                {data.needsAttention.quotesNoReply.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No stale quotes.</p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.quotesNoReply.map((lead) => (
                      <li key={lead.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
                        >
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {lead.hospital} · {lead.contact_name}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {formatInr(lead.quote_amount)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
