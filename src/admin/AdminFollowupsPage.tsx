import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { adminFetch, type FollowupRecord } from './adminApi';

interface AdminFollowupsPageProps {
  onOpenLead: (leadId: string) => void;
  onPendingCountChange: (count: number) => void;
  refreshToken: number;
  embedded?: boolean;
  onChanged?: () => void;
}

export const AdminFollowupsPage: React.FC<AdminFollowupsPageProps> = ({
  onOpenLead,
  onPendingCountChange,
  refreshToken,
  embedded = false,
  onChanged,
}) => {
  const [followups, setFollowups] = useState<FollowupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadFollowups = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch<{ ok: true; followups: FollowupRecord[] }>(
        '/api/admin/followups'
      );
      setFollowups(res.followups);
      onPendingCountChange(res.followups.filter((f) => f.is_done === 0).length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load follow-up tasks.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    loadFollowups();
  }, [loadFollowups, refreshToken]);

  async function toggleDone(item: FollowupRecord) {
    try {
      await adminFetch(`/api/admin/followups/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDone: item.is_done === 0 }),
      });
      await loadFollowups();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task.');
    }
  }

  const nowMs = Date.now();

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Follow-up Tasks</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Scheduled reminders and follow-ups across active hospital leads (all times IST).
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]" />
      ) : followups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121629]">
          <p className="text-base font-semibold text-[#1F1F6B] dark:text-white">
            No follow-ups scheduled yet
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Open any lead drawer to schedule a follow-up task and reminder.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {followups.map((item) => {
            const isOverdue = item.is_done === 0 && new Date(item.due_iso).getTime() < nowMs;
            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4 dark:bg-[#121629] ${
                  isOverdue
                    ? 'border-red-300 dark:border-red-900/60'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleDone(item)}
                    aria-label={item.is_done ? 'Mark pending' : 'Mark complete'}
                    className="mt-0.5 text-slate-500 hover:text-[#1F1F6B] dark:text-slate-400"
                  >
                    {item.is_done === 1 ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        item.is_done === 1
                          ? 'text-slate-400 line-through'
                          : 'text-[#1F1F6B] dark:text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      <button
                        type="button"
                        onClick={() => onOpenLead(item.lead_id)}
                        className="font-semibold hover:underline"
                      >
                        {item.hospital}
                      </button>{' '}
                      · {item.contact_name} · Assigned to {item.assigned_to || 'Team'}
                    </p>
                    {item.reminder_note && (
                      <p className="mt-1 text-xs text-slate-500">{item.reminder_note}</p>
                    )}
                  </div>
                </div>

                <div className="text-right font-mono text-xs tabular-nums">
                  <div className={isOverdue ? 'font-semibold text-[#D9232D]' : 'text-slate-700 dark:text-slate-300'}>
                    {item.due_date} {item.due_time} IST
                  </div>
                  {isOverdue && <div className="text-[11px] font-semibold text-[#D9232D]">Overdue</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
