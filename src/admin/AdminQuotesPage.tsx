import React, { useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { adminFetch, formatInr, formatIstDateTimeShort, type QuoteRecord } from './adminApi';
import { QuotePrintModal } from './QuotePrintModal';

interface AdminQuotesPageProps {
  onOpenLead: (leadId: string) => void;
  refreshToken: number;
  embedded?: boolean;
}

export const AdminQuotesPage: React.FC<AdminQuotesPageProps> = ({
  onOpenLead,
  refreshToken,
  embedded = false,
}) => {
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [printQuote, setPrintQuote] = useState<QuoteRecord | null>(null);

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch<{ ok: true; quotes: QuoteRecord[] }>('/api/admin/quotes');
      setQuotes(res.quotes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quotes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes, refreshToken]);

  async function updateQuoteStatus(id: string, status: QuoteRecord['status']) {
    try {
      await adminFetch(`/api/admin/quotes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadQuotes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quote status.');
    }
  }

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">Quotes</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Quotations created from leads with 18% GST calculation and printable PDF view. Open any lead to create a new quote.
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
      ) : quotes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121629]">
          <p className="text-base font-semibold text-[#1F1F6B] dark:text-white">No quotes yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Open any lead in the pipeline and click &ldquo;New Quote&rdquo; to generate a quotation.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Quote ID</th>
                <th className="px-4 py-3 font-semibold">Hospital</th>
                <th className="px-4 py-3 text-right font-semibold">Subtotal</th>
                <th className="px-4 py-3 text-right font-semibold">GST 18%</th>
                <th className="px-4 py-3 text-right font-semibold">Total (INR)</th>
                <th className="px-4 py-3 font-semibold">Valid Until</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums dark:divide-slate-800">
              {quotes.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <div>{q.id}</div>
                    <div className="text-[11px] font-normal text-slate-500">
                      {formatIstDateTimeShort(q.created_at)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onOpenLead(q.lead_id)}
                      className="text-left font-semibold text-[#1F1F6B] hover:underline dark:text-white"
                    >
                      {q.hospital}
                    </button>
                    <div className="text-xs text-slate-500">{q.contact_name}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">{formatInr(q.subtotal)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs">{formatInr(q.gst_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold">
                    {formatInr(q.total_amount)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{q.validity_date}</td>
                  <td className="px-4 py-3">
                    <select
                      value={q.status}
                      onChange={(e) =>
                        updateQuoteStatus(q.id, e.target.value as QuoteRecord['status'])
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Sent">Sent</option>
                      <option value="Accepted">Accepted</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setPrintQuote(q)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>PDF</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {printQuote && <QuotePrintModal quote={printQuote} onClose={() => setPrintQuote(null)} />}
    </div>
  );
};
