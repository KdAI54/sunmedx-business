import React from 'react';
import { Check } from 'lucide-react';
import { PortalImage } from '../components/PortalImage';
import { EnquiryForm } from '../components/EnquiryForm';

const HELP_ITEMS = [
  'SpO2 finger sensors, adapter cables, and ECG lead sets supplied for major multiparameter monitors',
  'Reusable NIBP cuffs, hoses, and connectors compatible with ICU and ward monitors',
  'Oxygen sensor cells, flow sensors, and breathing circuit accessories supplied for ventilators',
  'Replacement battery packs, power boards, and internal seals compatible with syringe and infusion pumps',
  'OT table accessories, cautery pencils, patient return plates, and suction jars',
  'Consolidated hospital spares quotes with clear delivery timelines across India',
];

export const SparesConsumablesPage: React.FC = () => {
  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-semibold text-[#D9232D]">Quote-Based Supply</p>
            <h1
              style={{ textWrap: 'balance' }}
              className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
            >
              Spares &amp; Consumables
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Spares and consumables supplied for hospital biomedical equipment. Send your device make, model, connector photo, or part details and receive a written quote within one working day.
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
                src="/src/assets/images/spares_consumables_kit_1797518805308.jpg"
                alt="Medical equipment spares and consumables including ECG lead cable, SpO2 sensor, NIBP cuff, oxygen cell, and breathing filter"
                fallbackTitle="Biomedical Spares & Consumables"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div className="mt-14">
          <EnquiryForm
            defaultEnquiryType="Spares"
            sourcePage="Spares & Consumables"
            heading="Request a Spares or Consumables Quote"
            subheading="Share the device make, model, quantity, and optional photo of the part or connector."
          />
        </div>
      </div>
    </div>
  );
};
