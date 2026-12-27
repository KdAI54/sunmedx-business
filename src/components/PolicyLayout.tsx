import React from 'react';
import { Link } from 'react-router-dom';
import { BUSINESS_INFO } from '../constants/business';
import { useHubPublic } from '../lib/hubPublic';

interface PolicySection {
  heading?: string;
  text?: string;
  body?: string;
}

interface PolicyLayoutProps {
  title: string;
  slug?: string;
  children: React.ReactNode;
}

export const PolicyLayout: React.FC<PolicyLayoutProps> = ({ title, slug, children }) => {
  const { settings, content, interpolateBusinessText } = useHubPublic();
  const published = slug ? content[slug] : undefined;
  const sections =
    published && Array.isArray(published.body) ? (published.body as PolicySection[]) : [];
  const lastUpdated = published?.last_updated || BUSINESS_INFO.lastUpdated;

  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold text-[#D9232D]">Legal &amp; Portal Policies</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white">
          {published?.title || title}
        </h1>
        <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
          Last updated: {lastUpdated}
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 sm:text-base dark:text-slate-300">
          {sections.length > 0
            ? sections.map((sec, idx) => {
                const paragraph = sec.text || sec.body || '';
                return (
                  <section key={`${sec.heading || 'sec'}-${idx}`} className="space-y-2">
                    {sec.heading && (
                      <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">
                        {interpolateBusinessText(sec.heading)}
                      </h2>
                    )}
                    {paragraph && (
                      <p className="whitespace-pre-line">
                        {interpolateBusinessText(paragraph)}
                      </p>
                    )}
                  </section>
                );
              })
            : children}
        </div>

        <div className="mt-12 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm dark:border-slate-800 dark:bg-[#121629]">
          <p className="font-semibold text-[#1F1F6B] dark:text-white">Questions about this policy?</p>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            Contact {settings.legal_entity} at {settings.email} or {settings.phone} ({settings.support_hours}).
          </p>
          <Link
            to="/contact"
            className="mt-3 inline-block font-semibold text-[#D9232D] hover:underline"
          >
            Go to Contact page
          </Link>
        </div>
      </div>
    </div>
  );
};

