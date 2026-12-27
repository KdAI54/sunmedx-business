import React from 'react';
import { Printer, X } from 'lucide-react';
import { useHubPublic } from '../lib/hubPublic';
import { SunMedXLogo } from '../components/SunMedXLogo';
import { formatInr, formatIstDateTimeShort, type QuoteItem, type QuoteRecord } from './adminApi';

interface QuotePrintModalProps {
  quote: QuoteRecord;
  onClose: () => void;
}

export const QuotePrintModal: React.FC<QuotePrintModalProps> = ({ quote, onClose }) => {
  const { settings } = useHubPublic();
  let items: QuoteItem[] = [];
  try {
    items = JSON.parse(quote.items_json || '[]');
  } catch {
    items = [];
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-white print:p-0">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 text-slate-900 shadow-xl sm:p-10 print:max-h-none print:rounded-none print:shadow-none">
        {/* Controls (hidden when printing) */}
        <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-4 print:hidden">
          <span className="text-sm font-semibold text-slate-600">
            Printable Quotation Preview
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-[#1F1F6B] px-4 text-xs font-semibold text-white hover:bg-[#171754]"
            >
              <Printer className="h-4 w-4" />
              <span>Print / Save as PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="space-y-6 text-sm">
          <div className="flex flex-col justify-between gap-4 border-b-2 border-[#1F1F6B] pb-5 sm:flex-row sm:items-start">
            <div>
              <SunMedXLogo />
              <div className="mt-3 space-y-0.5 text-xs text-slate-600">
                <p className="font-semibold text-slate-900">{settings.legal_entity}</p>
                <p>{settings.address}</p>
                <p>GSTIN: <span className="font-mono">{settings.gst_number}</span></p>
                <p>Phone: {settings.phone} · Email: {settings.email}</p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <h2 className="text-xl font-bold text-[#1F1F6B]">QUOTATION</h2>
              <p className="mt-1 font-mono text-xs text-slate-600">Quote ID: {quote.id}</p>
              <p className="font-mono text-xs text-slate-600">Lead Ref: {quote.lead_id}</p>
              <p className="font-mono text-xs text-slate-600">
                Date: {formatIstDateTimeShort(quote.created_at)}
              </p>
              <p className="font-mono text-xs font-semibold text-[#D9232D]">
                Valid Until: {quote.validity_date}
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-700">Status: {quote.status}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">Prepared For</p>
            <p className="mt-1 font-bold text-slate-900">{quote.hospital}</p>
            <p className="text-slate-700">Attn: {quote.contact_name}</p>
            {quote.delivery_city && (
              <p className="text-slate-600">Delivery City: {quote.delivery_city}</p>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">#</th>
                  <th className="px-4 py-2.5 font-semibold">Description</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Unit Price (INR)</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 font-mono text-xs">{idx + 1}</td>
                    <td className="px-4 py-2.5">{item.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{item.quantity}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatInr(item.unitPrice)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium">
                      {formatInr(item.quantity * item.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <dl className="w-full max-w-xs space-y-2 text-sm tabular-nums">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-mono font-medium">{formatInr(quote.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">GST (18%)</dt>
                <dd className="font-mono font-medium">{formatInr(quote.gst_amount)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold text-[#1F1F6B]">
                <dt>Total (INR)</dt>
                <dd className="font-mono">{formatInr(quote.total_amount)}</dd>
              </div>
            </dl>
          </div>

          {quote.notes && (
            <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Terms &amp; Notes</p>
              <p className="mt-1 whitespace-pre-wrap">{quote.notes}</p>
            </div>
          )}

          <p className="border-t border-slate-200 pt-4 text-xs text-slate-500">
            Quote-based commercial proposal · {settings.brand_name} is a brand of {settings.legal_entity} · Support hours: {settings.support_hours} · Billing queries resolved within 7 working days ({settings.billing_email}).
          </p>
        </div>
      </div>
    </div>
  );
};
