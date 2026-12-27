import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  FileCheck2,
  TrendingUp,
} from 'lucide-react';
import {
  adminFetch,
  formatInr,
  formatIstDateTimeShort,
  getTodayIstDdMmYyyy,
} from './adminApi';

export interface DashboardShellMetrics {
  pendingFollowupsCount: number;
  uncontactedCount: number;
  overdueFollowupsCount: number;
  appsLive: number;
  appsDown: number;
}

interface DashboardData {
  kpis: {
    newToday: number;
    newThisWeek: number;
    uncontactedOver24h: number;
    quotesSentCount: number;
    wonThisMonthCount: number;
    quotedValueInr: number;
    openQuoteValueInr?: number;
    wonValueInr: number;
    conversionRatePct?: number;
    avgFirstResponseHours?: number | null;
    waitlistSignups?: number;
    appsLive?: number;
    appsDown?: number;
    overdueFollowupsCount?: number;
  };
  funnel: {
    stage: string;
    count: number;
    valueInr?: number;
    cumulativeCount: number;
    conversionPct: number;
  }[];
  lostCount: number;
  lostValueInr?: number;
  trend30d?: { date: string; count: number }[];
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
  setupChecklist?: {
    legalAndGstComplete: boolean;
    testEnquirySent: boolean;
    emailConnected: boolean;
    cmmsRegistered: boolean;
  };
  pendingFollowupsCount: number;
  overdueFollowupsCount?: number;
}

interface AdminDashboardPageProps {
  onOpenLead: (leadId: string) => void;
  onPendingCountChange: (count: number) => void;
  onMetricsChange?: (metrics: DashboardShellMetrics) => void;
}

const TrendChart30d: React.FC<{ points: { date: string; count: number }[] }> = ({ points }) => {
  if (!points || points.length === 0) {
    return (
      <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
        No trend data yet. Daily lead counts will plot automatically as enquiries arrive.
      </p>
    );
  }

  const width = 640;
  const height = 160;
  const padX = 16;
  const padY = 18;
  const maxVal = Math.max(1, ...points.map((p) => p.count));
  const totalLeads = points.reduce((s, p) => s + p.count, 0);

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - (p.count / maxVal) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const area = `${coords[0].x.toFixed(1)},${height - padY} ${polyline} ${coords[coords.length - 1].x.toFixed(1)},${height - padY}`;

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
        <span className="font-mono">{points[0].date}</span>
        <span className="font-mono font-semibold text-[#1F1F6B] tabular-nums dark:text-slate-200">
          {totalLeads} lead{totalLeads === 1 ? '' : 's'} in 30 days
        </span>
        <span className="font-mono">{points[points.length - 1].date}</span>
      </div>
      <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900/50">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`30-day lead trend with ${totalLeads} total leads`}
          className="h-36 w-full"
        >
          <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} className="stroke-slate-300 dark:stroke-slate-700" strokeWidth="1" />
          <line x1={padX} y1={padY} x2={width - padX} y2={padY} className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="1" strokeDasharray="4 4" />
          <polygon points={area} className="fill-[#1F1F6B]/10 dark:fill-[#D9232D]/15" />
          <polyline
            fill="none"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyline}
            className="stroke-[#1F1F6B] dark:stroke-[#D9232D]"
          />
          {coords.map((c) =>
            c.count > 0 ? (
              <circle
                key={c.date}
                cx={c.x}
                cy={c.y}
                r="3.5"
                className="fill-[#D9232D] stroke-white dark:fill-white dark:stroke-[#D9232D]"
                strokeWidth="1.5"
              >
                <title>{`${c.date}: ${c.count}`}</title>
              </circle>
            ) : null
          )}
        </svg>
      </div>
    </div>
  );
};

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  onOpenLead,
  onPendingCountChange,
  onMetricsChange,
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
      onMetricsChange?.({
        pendingFollowupsCount: res.pendingFollowupsCount,
        uncontactedCount: res.kpis.uncontactedOver24h || 0,
        overdueFollowupsCount: res.overdueFollowupsCount ?? res.kpis.overdueFollowupsCount ?? res.needsAttention.overdueFollowups.length,
        appsLive: res.kpis.appsLive ?? 0,
        appsDown: res.kpis.appsDown ?? 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo, onPendingCountChange, onMetricsChange]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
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

  const checklistItems = data?.setupChecklist
    ? [
        {
          label: 'Legal & GST details',
          done: data.setupChecklist.legalAndGstComplete,
          to: '/admin/settings',
          external: false,
          hint: 'Replace bracket placeholders in Business Settings',
        },
        {
          label: 'Send a test enquiry',
          done: data.setupChecklist.testEnquirySent,
          to: '/',
          external: true,
          hint: 'Verify lead intake via the public enquiry form',
        },
        {
          label: 'Connect email alerts',
          done: data.setupChecklist.emailConnected,
          to: '/admin/settings',
          external: false,
          hint: 'Configure SMTP, Resend, or Connect API variables',
        },
        {
          label: 'Register CMMS in App Registry',
          done: data.setupChecklist.cmmsRegistered,
          to: '/admin/apps',
          external: false,
          hint: 'Add CMMS destination URL in Hub App Registry',
        },
      ]
    : [];
  const checklistAllDone = checklistItems.length > 0 && checklistItems.every((i) => i.done);

  const attentionTotal = data
    ? data.needsAttention.uncontactedOver24h.length +
      data.needsAttention.dueToday.length +
      data.needsAttention.overdueFollowups.length +
      data.needsAttention.quotesNoReply.length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Today</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Action priorities, sales KPIs, and 30-day lead trends in IST.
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
                    ? 'bg-[#1F1F6B] text-white dark:bg-[#D9232D]'
                    : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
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
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <span className="text-xs text-slate-500">to</span>
              <input
                type="text"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                placeholder="DD-MM-YYYY"
                aria-label="To date DD-MM-YYYY"
                className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
          {/* Setup Checklist (auto-hidden when all complete) */}
          {checklistItems.length > 0 && !checklistAllDone && (
            <section className="rounded-2xl border border-[#1F1F6B]/25 bg-white p-5 dark:border-slate-700 dark:bg-[#121629]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                    Setup Checklist
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Complete these steps to go live. This panel hides automatically once finished.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#1F1F6B] tabular-nums dark:text-slate-200">
                  {checklistItems.filter((i) => i.done).length}/{checklistItems.length} done
                </span>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {checklistItems.map((item) => {
                  const content = (
                    <>
                      <div className="flex items-start gap-2.5">
                        {item.done ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1F1F6B] dark:text-emerald-400" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-bold ${
                              item.done
                                ? 'text-slate-500 line-through dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {item.label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {item.hint}
                          </div>
                        </div>
                      </div>
                      {!item.done && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#D9232D]" />
                      )}
                    </>
                  );
                  return item.external ? (
                    <a
                      key={item.label}
                      href={item.to}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        item.done
                          ? 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40'
                          : 'border-slate-300 bg-white hover:border-[#1F1F6B] dark:border-slate-700 dark:bg-slate-900'
                      }`}
                    >
                      {content}
                    </a>
                  ) : (
                    <Link
                      key={item.label}
                      to={item.to}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        item.done
                          ? 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40'
                          : 'border-slate-300 bg-white hover:border-[#1F1F6B] dark:border-slate-700 dark:bg-slate-900'
                      }`}
                    >
                      {content}
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* 1. NEEDS ATTENTION FIRST */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  Needs Attention
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                    attentionTotal > 0
                      ? 'bg-[#D9232D] text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {attentionTotal}
                </span>
              </div>
              <Link
                to="/admin/pipeline"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200"
              >
                <span>Open Pipeline</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Uncontacted > 24h */}
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#D9232D]">
                  <Clock className="h-4 w-4" />
                  <span>Uncontacted &gt; 24 hours ({data.needsAttention.uncontactedOver24h.length})</span>
                </div>
                {data.needsAttention.uncontactedOver24h.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    All caught up — no leads waiting over 24 hours.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.uncontactedOver24h.map((lead) => (
                      <li key={lead.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs transition-colors hover:border-[#D9232D] hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-[#D9232D]"
                        >
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {lead.hospital} · {lead.contact_name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-[#D9232D] tabular-nums">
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
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#1F1F6B] dark:text-slate-200">
                  <Calendar className="h-4 w-4" />
                  <span>Follow-ups due today ({data.needsAttention.dueToday.length})</span>
                </div>
                {data.needsAttention.dueToday.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    No follow-up tasks scheduled for today.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.dueToday.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(item.lead_id)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs transition-colors hover:border-[#1F1F6B] hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-500"
                        >
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {item.hospital} — {item.title}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-300">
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
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#D9232D]">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Overdue follow-ups ({data.needsAttention.overdueFollowups.length})</span>
                </div>
                {data.needsAttention.overdueFollowups.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    No overdue follow-up tasks.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.overdueFollowups.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(item.lead_id)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#D9232D]/30 bg-red-50/60 px-3 py-2.5 text-left text-xs transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-red-950/30"
                        >
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {item.hospital} — {item.title}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-[#D9232D] tabular-nums">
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
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#1F1F6B] dark:text-slate-200">
                  <FileCheck2 className="h-4 w-4" />
                  <span>Quotes with no reply &gt; 7 days ({data.needsAttention.quotesNoReply.length})</span>
                </div>
                {data.needsAttention.quotesNoReply.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    No quotes waiting over 7 days.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {data.needsAttention.quotesNoReply.map((lead) => (
                      <li key={lead.id}>
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs transition-colors hover:border-[#1F1F6B] hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-500"
                        >
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {lead.hospital} · {lead.contact_name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-800 tabular-nums dark:text-slate-200">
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

          {/* 2. EXACTLY 6 KPI CARDS */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: 'New today', value: String(data.kpis.newToday), warn: false, sub: `${data.kpis.newThisWeek} this week` },
              {
                label: 'Uncontacted >24h',
                value: String(data.kpis.uncontactedOver24h),
                warn: data.kpis.uncontactedOver24h > 0,
                sub: 'Needs first response',
              },
              {
                label: 'Open quote value',
                value: formatInr(data.kpis.openQuoteValueInr ?? data.kpis.quotedValueInr),
                warn: false,
                sub: `${data.kpis.quotesSentCount} quotes sent in range`,
              },
              {
                label: 'Won this month',
                value: String(data.kpis.wonThisMonthCount),
                warn: false,
                sub: formatInr(data.kpis.wonValueInr),
              },
              {
                label: 'Conversion rate',
                value: `${data.kpis.conversionRatePct ?? 0}%`,
                warn: false,
                sub: 'Won / non-archived leads',
              },
              {
                label: 'Avg first-response time',
                value:
                  data.kpis.avgFirstResponseHours === null ||
                  typeof data.kpis.avgFirstResponseHours === 'undefined'
                    ? '-'
                    : `${data.kpis.avgFirstResponseHours}h`,
                warn:
                  typeof data.kpis.avgFirstResponseHours === 'number' &&
                  data.kpis.avgFirstResponseHours > 24,
                sub: 'Target: under 24 hours',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {kpi.label}
                </p>
                <p
                  className={`mt-2 text-3xl font-bold tabular-nums ${
                    kpi.warn ? 'text-[#D9232D]' : 'text-[#1F1F6B] dark:text-white'
                  }`}
                >
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* 3. 30-DAY TREND LINE */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-[#1F1F6B] dark:text-[#D9232D]" />
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                30-Day Lead Trend (IST)
              </h2>
            </div>
            <TrendChart30d points={data.trend30d || []} />
          </section>

          {/* 4. FUNNEL SUMMARY + ENQUIRY TYPE + SOURCE PAGE */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-[#121629]">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  Funnel Summary
                </h2>
                <Link
                  to="/admin/pipeline?stage=Lost"
                  className="font-mono text-xs font-semibold text-[#D9232D] tabular-nums hover:underline"
                >
                  Lost: {data.lostCount}
                  {typeof data.lostValueInr === 'number' && data.lostValueInr > 0
                    ? ` (${formatInr(data.lostValueInr)})`
                    : ''}
                </Link>
              </div>

              <div className="mt-5 space-y-4">
                {data.funnel.map((step, idx) => {
                  const pctWidth = Math.max(4, Math.round((step.cumulativeCount / maxFunnel) * 100));
                  return (
                    <Link
                      key={step.stage}
                      to={`/admin/pipeline?stage=${encodeURIComponent(step.stage)}`}
                      className="block space-y-1.5 rounded-xl p-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {step.stage}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          <span>{step.count} leads</span>
                          {typeof step.valueInr === 'number' && step.valueInr > 0 && (
                            <span className="font-semibold text-[#1F1F6B] dark:text-slate-100">
                              {formatInr(step.valueInr)}
                            </span>
                          )}
                          {idx > 0 && (
                            <span className="font-semibold text-[#D9232D]">
                              {step.conversionPct}%
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            step.stage === 'Won' ? 'bg-[#D9232D]' : 'bg-[#1F1F6B] dark:bg-slate-300'
                          }`}
                          style={{ width: `${pctWidth}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="space-y-6 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  Leads by Enquiry Type
                </h2>
                {data.byEnquiryType.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                    No leads in this date range yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-200 text-sm dark:divide-slate-800">
                    {data.byEnquiryType.map((item) => (
                      <li key={item.label} className="flex items-center justify-between py-2.5">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono font-bold text-[#1F1F6B] tabular-nums dark:text-white">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]">
                <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                  Leads by Source Page
                </h2>
                {data.bySourcePage.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                    No leads in this date range yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-200 text-sm dark:divide-slate-800">
                    {data.bySourcePage.map((item) => (
                      <li key={item.label} className="flex items-center justify-between py-2.5">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono font-bold text-[#1F1F6B] tabular-nums dark:text-white">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
