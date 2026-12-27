import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, CheckCircle2 } from 'lucide-react';
import { BUSINESS_INFO } from '../constants/business';
import { PortalImage } from '../components/PortalImage';
import { DigitalSolutionsSection } from '../components/DigitalSolutionsSection';

export const HomePage: React.FC = () => {
  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B0E1A]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-semibold tracking-wide text-[#D9232D]">
                For Indian Hospital Biomedical Teams
              </p>
              <h1
                style={{ textWrap: 'balance' }}
                className="mt-3 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl lg:text-5xl dark:text-white"
              >
                Hospital biomedical engineering, handled end to end.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                Digital solutions, spares, maintenance contracts and procurement advice for hospital BME teams preparing for NABH.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to="/contact?type=CMMS+demo#enquiry-form"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#D9232D] px-6 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#B81C25] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9232D]"
                >
                  Book a Demo
                </Link>
                <Link
                  to="/contact#enquiry-form"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#1F1F6B] bg-white px-6 text-sm font-semibold text-[#1F1F6B] whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                >
                  Request a Quote
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
                <PortalImage
                  src="/src/assets/images/sunmedx_hero_bme_1797518805255.jpg"
                  alt="Biomedical engineer testing a patient monitor and infusion pump in a hospital BME laboratory"
                  fallbackTitle="SunMedX Biomedical Engineering Support"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Offer Cards */}
      <section className="bg-slate-50 py-14 sm:py-20 dark:bg-[#0E1222]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-[#1F1F6B] sm:text-3xl dark:text-white">
              Four ways we support your BME department
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
              One portal for your equipment records, spares quotes, maintenance contracts and procurement advice.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Card 1: SunMedX CMMS Dashboard */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
              <div>
                <p className="text-xs font-semibold text-[#D9232D]">01 · Digital Portal</p>
                <h3 className="mt-2 text-xl font-bold text-[#1F1F6B] dark:text-white">
                  SunMedX CMMS Dashboard
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                  Equipment register, preventive maintenance, calibration, call log, work orders and CAPA records. Generate a NABH 6th Edition evidence pack from your own records.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <a
                  href={BUSINESS_INFO.cmmsDemoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1F1F6B] px-4 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#171754]"
                >
                  <span>See the demo</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
                <Link
                  to="/solutions"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200 dark:hover:text-[#D9232D]"
                >
                  <span>Plans &amp; pricing</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>

            {/* Card 2: Spares & Consumables */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
              <div>
                <p className="text-xs font-semibold text-[#D9232D]">02 · Supply</p>
                <h3 className="mt-2 text-xl font-bold text-[#1F1F6B] dark:text-white">
                  Spares &amp; Consumables
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                  Spares and consumables for hospital biomedical equipment. Send the device model and part details and get a quote within one working day.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Link
                  to="/spares-consumables"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200 dark:hover:text-[#D9232D]"
                >
                  <span>Request a spares quote</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>

            {/* Card 3: AMC / CMC Contracts */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
              <div>
                <p className="text-xs font-semibold text-[#D9232D]">03 · Maintenance</p>
                <h3 className="mt-2 text-xl font-bold text-[#1F1F6B] dark:text-white">
                  AMC / CMC Contracts
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                  Annual and comprehensive maintenance contracts, with every visit, SLA and renewal tracked in SunMedX.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Link
                  to="/amc-cmc"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200 dark:hover:text-[#D9232D]"
                >
                  <span>Explore AMC / CMC support</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>

            {/* Card 4: Procurement Consultancy */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
              <div>
                <p className="text-xs font-semibold text-[#D9232D]">04 · Advisory</p>
                <h3 className="mt-2 text-xl font-bold text-[#1F1F6B] dark:text-white">
                  Procurement Consultancy
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                  Independent advice on equipment selection, specifications, vendor comparison and tender documents.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Link
                  to="/consultancy"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200 dark:hover:text-[#D9232D]"
                >
                  <span>Discuss equipment procurement</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Our digital solutions (live from Hub App Registry API) */}
      <DigitalSolutionsSection />

      {/* How It Works */}
      <section className="border-y border-slate-200 bg-white py-14 sm:py-20 dark:border-slate-800 dark:bg-[#0B0E1A]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-[#1F1F6B] sm:text-3xl dark:text-white">
              How it works
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
              A direct, quote-based workflow built for busy hospital teams.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Tell us what you need',
                desc: 'Send your equipment list, spare part details, contract scope, or demo request through our portal form.',
              },
              {
                step: '02',
                title: 'We respond within one working day',
                desc: 'Our biomedical specialists review your requirement during support hours (Mon–Sat, 10:00 AM–6:00 PM IST).',
              },
              {
                step: '03',
                title: 'We quote, deliver and support',
                desc: 'Receive a clear written quote in INR, followed by scheduled delivery, onboarding, or contract tracking.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-[#121629]"
              >
                <span className="font-mono text-sm font-bold text-[#D9232D]">{item.step}.</span>
                <h3 className="mt-2 text-lg font-bold text-[#1F1F6B] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Who It's For */}
      <section className="bg-slate-50 py-14 sm:py-20 dark:bg-[#0E1222]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <h2 className="text-2xl font-bold tracking-tight text-[#1F1F6B] sm:text-3xl dark:text-white">
                Who it&apos;s for
              </h2>
              <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Built specifically for hospital biomedical engineering heads, quality managers, and hospital administrators preparing for NABH 6th Edition across India.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
              {[
                {
                  role: 'Hospital BME Heads',
                  detail: 'Keep asset registers, PM dates, breakdown logs, spares sourcing, and service visits organised in one place.',
                },
                {
                  role: 'Quality Managers',
                  detail: 'Compile calibration records, CAPA actions, and NABH 6th Edition evidence directly from verified service records.',
                },
                {
                  role: 'Hospital Administrators',
                  detail: 'Control AMC/CMC renewals, vendor quotes, and capital equipment specifications with clear cost visibility.',
                },
              ].map((audience) => (
                <div
                  key={audience.role}
                  className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
                >
                  <CheckCircle2 className="h-5 w-5 text-[#D9232D]" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-bold text-[#1F1F6B] dark:text-white">
                    {audience.role}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {audience.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Final Call To Action */}
      <section className="bg-[#1F1F6B] py-14 text-white sm:py-16">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Ready to streamline your hospital BME operations?
            </h2>
            <p className="mt-2 text-sm text-slate-200 sm:text-base">
              Book a live walkthrough of the SunMedX CMMS dashboard or request a quote for spares, AMC/CMC, or procurement advice.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/contact?type=CMMS+demo#enquiry-form"
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#D9232D] px-6 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#B81C25]"
            >
              Book a Demo
            </Link>
            <Link
              to="/contact#enquiry-form"
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-white/30 bg-white/10 px-6 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-white/20"
            >
              Request a Quote
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
