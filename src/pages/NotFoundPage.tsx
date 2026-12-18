import React from 'react';
import { Link } from 'react-router-dom';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
      <p className="font-mono text-sm font-semibold text-[#D9232D]">404</p>
      <h1 className="mt-2 text-3xl font-bold text-[#1F1F6B] dark:text-white">
        Page not found
      </h1>
      <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
        The page you are looking for has moved or does not exist on the SunMedX portal.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1F1F6B] px-5 text-sm font-semibold text-white hover:bg-[#171754]"
        >
          Back to Home
        </Link>
        <Link
          to="/contact"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Contact Us
        </Link>
      </div>
    </div>
  );
};
