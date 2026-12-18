import React from 'react';
import { Link } from 'react-router-dom';
import { BUSINESS_INFO } from '../constants/business';
import { SunMedXLogo } from './SunMedXLogo';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#080B14] dark:text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Business Identity & Statutory Details */}
          <div className="md:col-span-5 space-y-4">
            <Link to="/" aria-label="SunMedX Home" className="inline-block">
              <SunMedXLogo />
            </Link>
            <p className="max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Digital solutions, spares, maintenance contracts and procurement advice for hospital biomedical engineering teams preparing for NABH 6th Edition.
            </p>
            <dl className="space-y-1.5 text-sm">
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">Legal Entity: </dt>
                <dd className="inline">{BUSINESS_INFO.legalName}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">GST Number: </dt>
                <dd className="inline font-mono text-xs">{BUSINESS_INFO.gstNumber}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">Address: </dt>
                <dd className="inline">{BUSINESS_INFO.address}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">Phone / WhatsApp: </dt>
                <dd className="inline">{BUSINESS_INFO.phone}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">Email: </dt>
                <dd className="inline">{BUSINESS_INFO.email}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-900 dark:text-slate-100">Support Hours: </dt>
                <dd className="inline">{BUSINESS_INFO.supportHours}</dd>
              </div>
            </dl>
          </div>

          {/* Portal Offerings */}
          <div className="md:col-span-3 space-y-3">
            <h2 className="text-sm font-semibold text-[#1F1F6B] dark:text-white">
              Offerings
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/solutions" className="hover:text-[#D9232D] transition-colors">
                  Solutions (CMMS Dashboard)
                </Link>
              </li>
              <li>
                <Link to="/spares-consumables" className="hover:text-[#D9232D] transition-colors">
                  Spares &amp; Consumables
                </Link>
              </li>
              <li>
                <Link to="/amc-cmc" className="hover:text-[#D9232D] transition-colors">
                  AMC / CMC Contracts
                </Link>
              </li>
              <li>
                <Link to="/consultancy" className="hover:text-[#D9232D] transition-colors">
                  Procurement Consultancy
                </Link>
              </li>
              <li>
                <Link to="/coming-soon" className="hover:text-[#D9232D] transition-colors">
                  Coming Soon
                </Link>
              </li>
            </ul>
          </div>

          {/* Policies & Support */}
          <div className="md:col-span-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#1F1F6B] dark:text-white">
              Policies &amp; Contact
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/privacy-policy" className="hover:text-[#D9232D] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms-and-conditions" className="hover:text-[#D9232D] transition-colors">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link to="/refund-policy" className="hover:text-[#D9232D] transition-colors">
                  Refund &amp; Cancellation Policy
                </Link>
              </li>
              <li>
                <Link to="/shipping-policy" className="hover:text-[#D9232D] transition-colors">
                  Shipping, Delivery &amp; Returns Policy
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-[#D9232D] transition-colors">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-400">
          <p>© {new Date().getFullYear()} {BUSINESS_INFO.legalName}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-3">
            <span>Quote-based biomedical portal for Indian hospitals · All times in IST</span>
            <span aria-hidden="true">·</span>
            <Link
              to="/admin"
              rel="nofollow"
              className="hover:text-[#D9232D] transition-colors"
            >
              Team Login
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
