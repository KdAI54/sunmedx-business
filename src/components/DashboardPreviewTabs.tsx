import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { BUSINESS_INFO } from '../constants/business';

type TabKey = 'register' | 'calibration' | 'nabh';

const TAB_ITEMS: { key: TabKey; label: string }[] = [
  { key: 'register', label: 'Equipment Register' },
  { key: 'calibration', label: 'PM & Calibration' },
  { key: 'nabh', label: 'NABH 6th Edition Pack' },
];

export const DashboardPreviewTabs: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('register');

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-[#121629]">
      {/* Browser-style header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-[#0D1020]">
        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
          {TAB_ITEMS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.key
                  ? 'bg-[#1F1F6B] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <a
          href={BUSINESS_INFO.cmmsDemoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D9232D] hover:underline whitespace-nowrap shrink-0"
        >
          <span>Open live portal demo</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Preview content area */}
      <div className="p-4 sm:p-6">
        {activeTab === 'register' && (
          <div>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                  Dashboard Preview · Equipment Register
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Department, asset ID, serial number, warranty and contract status in one register.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Sample hospital dataset
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900/80 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Asset ID</th>
                    <th className="px-4 py-3 font-semibold">Equipment</th>
                    <th className="px-4 py-3 font-semibold">Department</th>
                    <th className="px-4 py-3 font-semibold">Next Calibration</th>
                    <th className="px-4 py-3 font-semibold">Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums dark:divide-slate-800">
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs">BME-ICU-014</td>
                    <td className="px-4 py-3 font-medium">Multipara Monitor</td>
                    <td className="px-4 py-3">ICU Wing A</td>
                    <td className="px-4 py-3 font-mono text-xs">14-01-2027</td>
                    <td className="px-4 py-3">CMC Active</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs">BME-OT-008</td>
                    <td className="px-4 py-3 font-medium">Anaesthesia Workstation</td>
                    <td className="px-4 py-3">Modular OT 2</td>
                    <td className="px-4 py-3 font-mono text-xs">22-01-2027</td>
                    <td className="px-4 py-3">AMC Active</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs">BME-NICU-005</td>
                    <td className="px-4 py-3 font-medium">Syringe Infusion Pump</td>
                    <td className="px-4 py-3">NICU</td>
                    <td className="px-4 py-3 font-mono text-xs">02-02-2027</td>
                    <td className="px-4 py-3">In-house PM</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'calibration' && (
          <div>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                  Dashboard Preview · Preventive Maintenance &amp; Calibration
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track due dates, work orders, breakdown call logs and CAPA closure records.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Dates in DD-MM-YYYY
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Open Work Orders</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#1F1F6B] dark:text-white">12</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Assigned to BME technicians</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">PM Due This Month</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#1F1F6B] dark:text-white">28</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Scheduled across 6 wards</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">CAPA Records Closed</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#D9232D]">100%</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Root cause and sign-off logged</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'nabh' && (
          <div>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                  Dashboard Preview · NABH 6th Edition Evidence Pack
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compile calibration certificates, PM logs, call registers and CAPA history directly from your own records.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Audit-ready export
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                '01. Master Biomedical Equipment Inventory',
                '02. Preventive Maintenance Completion Log',
                '03. Calibration Schedule & Certificate Archive',
                '04. Breakdown Call Log & CAPA Closure Register',
              ].map((docTitle) => (
                <div
                  key={docTitle}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm dark:border-slate-800"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">{docTitle}</span>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Included
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
