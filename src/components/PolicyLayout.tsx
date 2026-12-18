import React from 'react';
import { Link } from 'react-router-dom';
import { BUSINESS_INFO } from '../constants/business';

interface PolicyLayoutProps {
  title: string;
  children: React.ReactNode;
}

export const PolicyLayout: React.FC<PolicyLayoutProps> = ({ title, children }) => {
  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold text-[#D9232D]">Legal &amp; Portal Policies</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white">
          {title}
        </h1>
        <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
          Last updated: {BUSINESS_INFO.lastUpdated}
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 sm:text-base dark:text-slate-300">
          {children}
        </div>

        <div className="mt-12 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm dark:border-slate-800 dark:bg-[#121629]">
          <p className="font-semibold text-[#1F1F6B] dark:text-white">Questions about this policy?</p>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            Contact {BUSINESS_INFO.legalName} at {BUSINESS_INFO.email} or {BUSINESS_INFO.phone} ({BUSINESS_INFO.supportHours}).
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
