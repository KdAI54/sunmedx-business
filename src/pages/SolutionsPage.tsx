import React from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { BUSINESS_INFO } from '../constants/business';
import { useHubPublic } from '../lib/hubPublic';
import { DashboardPreviewTabs } from '../components/DashboardPreviewTabs';
import { EnquiryForm } from '../components/EnquiryForm';

const FEATURES = [
  {
    title: 'Equipment Register',
    desc: 'Maintain asset IDs, serial numbers, departments, warranty end dates, and risk classifications.',
  },
  {
    title: 'Preventive Maintenance',
    desc: 'Plan recurring PM schedules and track completed checklists across wards, ICUs, and OTs.',
  },
  {
    title: 'Calibration Tracking',
    desc: 'Record calibration due dates, certificates, and test tolerances for every critical instrument.',
  },
  {
    title: 'Call Log & Work Orders',
    desc: 'Log breakdown calls from clinical staff, assign technicians, and monitor resolution times.',
  },
  {
    title: 'CAPA Records',
    desc: 'Document root cause, corrective actions, and preventive sign-offs for recurring device faults.',
  },
  {
    title: 'NABH 6th Edition Evidence Pack',
    desc: 'Generate structured evidence summaries directly from your hospital equipment records.',
  },
];

const PRICING_TIERS = [
  {
    name: 'Starter',
    price: 'Rs 1,80,000',
    period: '/year',
    limits: 'Up to 100 assets · 5 users',
    summary: 'For smaller hospitals and day-care centres building a structured BME register.',
    highlights: [
      'Up to 100 biomedical assets',
      '5 team user accounts',
      'Equipment register, PM & calibration logs',
      'NABH 6th Edition evidence pack export',
    ],
    featured: false,
  },
  {
    name: 'Professional',
    price: 'Rs 4,20,000',
    period: '/year',
    limits: 'Up to 500 assets · 20 users',
    summary: 'For mid-to-large multispecialty hospitals running full in-house and vendor maintenance.',
    highlights: [
      'Up to 500 biomedical assets',
      '20 team user accounts',
      'Call log, work orders, CAPA & AMC/CMC tracking',
      'NABH 6th Edition evidence pack export',
    ],
    featured: true,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    limits: 'Unlimited assets & users · Multiple sites',
    summary: 'For hospital groups and multi-city healthcare networks needing centralised oversight.',
    highlights: [
      'Unlimited biomedical assets and users',
      'Multiple hospital sites under one portal',
      'Role-based access across group BME teams',
      'Dedicated onboarding and data migration support',
    ],
    featured: false,
  },
];

export const SolutionsPage: React.FC = () => {
  const { content, apps } = useHubPublic();
  const cmmsApp = apps.find((a) => a.slug === 'cmms');
  const cmmsUrl = cmmsApp?.url || BUSINESS_INFO.cmmsDemoUrl;
  const publishedPricing = content['pricing']?.body;
  const pricingTiers =
    Array.isArray(publishedPricing) && publishedPricing.length > 0
      ? (publishedPricing as typeof PRICING_TIERS)
      : PRICING_TIERS;
  const publishedFaqs = Array.isArray(content['faqs']?.body)
    ? (content['faqs'].body as { question?: string; answer?: string }[])
    : [];

  function scrollToForm() {
    const el = document.getElementById('enquiry-form');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Intro Header */}
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-[#D9232D]">Digital Solutions</p>
          <h1
            style={{ textWrap: 'balance' }}
            className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
          >
            SunMedX CMMS Dashboard
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            A dedicated biomedical equipment management dashboard built for Indian hospitals. Manage your entire equipment register, preventive maintenance, calibration, call logs, work orders, and CAPA records from one portal.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#D9232D] px-5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#B81C25]"
            >
              Book a Demo
            </button>
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#1F1F6B] bg-white px-5 text-sm font-semibold text-[#1F1F6B] whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              14-day sandbox trial
            </button>
            <a
              href={cmmsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold text-[#1F1F6B] hover:text-[#D9232D] dark:text-slate-200 dark:hover:text-[#D9232D]"
            >
              <span>See the live demo</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Feature List */}
        <section className="mt-14">
          <h2 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Core dashboard capabilities
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat, idx) => (
              <div
                key={feat.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121629]"
              >
                <span className="font-mono text-xs font-semibold text-[#D9232D]">
                  0{idx + 1}.
                </span>
                <h3 className="mt-1.5 text-lg font-bold text-[#1F1F6B] dark:text-white">
                  {feat.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {feat.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Dashboard Previews */}
        <section className="mt-14">
          <h2 className="mb-4 text-2xl font-bold text-[#1F1F6B] dark:text-white">
            Inside the SunMedX CMMS dashboard
          </h2>
          <DashboardPreviewTabs />
        </section>

        {/* Pricing Table */}
        <section className="mt-16">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-[#1F1F6B] sm:text-3xl dark:text-white">
              Annual plans in INR
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-300">
              Straightforward annual pricing based on asset count and team size.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {pricingTiers.map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-6 sm:p-8 ${
                  tier.featured
                    ? 'border-[#1F1F6B] bg-white shadow-sm dark:border-[#D9232D] dark:bg-[#141933]'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xl font-bold text-[#1F1F6B] dark:text-white">
                      {tier.name}
                    </h3>
                    {tier.featured && (
                      <span className="text-xs font-semibold text-[#D9232D]">
                        Most common
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tier.limits}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1 tabular-nums">
                    <span className="text-3xl font-bold text-slate-900 dark:text-white">
                      {tier.price}
                    </span>
                    {tier.period && (
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        {tier.period}
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                    {tier.summary}
                  </p>

                  <ul className="mt-6 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-200">
                    {tier.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#D9232D]" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={scrollToForm}
                    className={`inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors ${
                      tier.featured
                        ? 'bg-[#D9232D] text-white hover:bg-[#B81C25]'
                        : 'bg-[#1F1F6B] text-white hover:bg-[#171754]'
                    }`}
                  >
                    Book a Demo
                  </button>
                  <button
                    type="button"
                    onClick={scrollToForm}
                    className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    14-day sandbox trial
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700 dark:border-slate-800 dark:bg-[#121629] dark:text-slate-300">
            <p className="font-medium">
              Billed annually in INR plus 18% GST. One-time onboarding fee applies. Founding Hospital offer: 50% off year one for the first 5 hospitals.
            </p>
          </div>
        </section>

        {/* Published FAQs */}
        {publishedFaqs.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl font-bold text-[#1F1F6B] dark:text-white">
              Frequently asked questions
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
              {publishedFaqs.map((faq, idx) => (
                <div
                  key={`${faq.question || 'faq'}-${idx}`}
                  className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#121629]"
                >
                  <h3 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                    {faq.question}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Enquiry Form */}
        <div className="mt-14">
          <EnquiryForm
            defaultEnquiryType="CMMS demo"
            sourcePage="Solutions"
            heading="Book a Demo or Start Your 14-Day Sandbox Trial"
            subheading="Tell us your hospital asset count and preferred time in IST. We respond within one working day."
          />
        </div>
      </div>
    </div>
  );
};
