import React from 'react';
import { Check } from 'lucide-react';
import { PortalImage } from '../components/PortalImage';
import { EnquiryForm } from '../components/EnquiryForm';

const HELP_ITEMS = [
  'Annual Maintenance Contracts (AMC) covering scheduled preventive maintenance and breakdown visits',
  'Comprehensive Maintenance Contracts (CMC) including routine spares and repair coverage',
  'Defined response and uptime Service Level Agreements (SLAs) tailored to ICU, OT, and ward priority',
  'Annual calibration scheduling and certificate filing for NABH 6th Edition readiness',
  'Every service visit, work order, spares consumption, and renewal date tracked inside SunMedX',
  'Single consolidated contract calendar for multi-vendor biomedical equipment fleets',
];

export const AmcCmcPage: React.FC = () => {
  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-semibold text-[#D9232D]">Maintenance Contracts</p>
            <h1
              style={{ textWrap: 'balance' }}
              className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
            >
              AMC / CMC Contracts
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Annual and comprehensive maintenance contracts for hospital biomedical equipment, with every visit, SLA and renewal tracked in SunMedX.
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
                src="/src/assets/images/amc_calibration_engineer_1797518805354.jpg"
                alt="Biomedical engineer performing preventive maintenance and electrical safety inspection on hospital ICU equipment"
                fallbackTitle="AMC & CMC Maintenance Contracts"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div className="mt-14">
          <EnquiryForm
            defaultEnquiryType="AMC-CMC"
            sourcePage="AMC / CMC"
            heading="Request an AMC or CMC Proposal"
            subheading="Attach your hospital asset list or share equipment categories and city for a structured proposal."
          />
        </div>
      </div>
    </div>
  );
};
