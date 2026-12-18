import React from 'react';
import { Check } from 'lucide-react';
import { PortalImage } from '../components/PortalImage';
import { EnquiryForm } from '../components/EnquiryForm';

const HELP_ITEMS = [
  'Department-wise equipment planning for new ICUs, OTs, NICUs, emergency rooms, and hospital expansions',
  'Vendor-neutral technical specifications written to clinical and biomedical needs',
  'Side-by-side vendor comparison covering clinical features, consumable lock-in, and 5-year maintenance cost',
  'Structured tender documents and Bill of Quantities (BOQ) for hospital procurement teams',
  'Pre-installation site readiness reviews covering power, medical gas, and space requirements',
  'Commissioning and handover checklist support so new assets enter your register ready for NABH 6th Edition',
];

export const ConsultancyPage: React.FC = () => {
  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-semibold text-[#D9232D]">Independent Advisory</p>
            <h1
              style={{ textWrap: 'balance' }}
              className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
            >
              Procurement Consultancy
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Independent advice on equipment selection, specifications, vendor comparison and tender documents for hospital expansion and replacement cycles.
            </p>

            <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-[#121629]">
              <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                What we help with
              </h2>
              <ul className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                {HELP_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-full min-h-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
              <PortalImage
                src="/src/assets/images/procurement_consultancy_room_1797518806690.jpg"
                alt="Hospital biomedical planning desk with ICU floorplan and technical specification binders"
                fallbackTitle="Biomedical Procurement Consultancy"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div className="mt-14">
          <EnquiryForm
            defaultEnquiryType="Procurement advice"
            sourcePage="Consultancy"
            heading="Request Procurement Consultancy"
            subheading="Share your hospital project scope, equipment list, or tender timeline."
          />
        </div>
      </div>
    </div>
  );
};
