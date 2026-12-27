import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ENQUIRY_TYPES, type EnquiryType } from '../constants/business';
import { useHubPublic } from '../lib/hubPublic';
import { EnquiryForm } from '../components/EnquiryForm';

export const ContactPage: React.FC = () => {
  const { settings } = useHubPublic();
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type') as EnquiryType | null;
  const defaultType: EnquiryType =
    typeParam && ENQUIRY_TYPES.includes(typeParam) ? typeParam : 'Spares';

  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-[#D9232D]">Contact &amp; Support</p>
          <h1
            style={{ textWrap: 'balance' }}
            className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
          >
            Contact SunMedX
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            Reach our biomedical engineering and procurement support team across India. We reply to all portal enquiries within one working day.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Business Details Block */}
          <aside className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
              <h2 className="text-xl font-bold text-[#1F1F6B] dark:text-white">
                Business Details
              </h2>

              <dl className="mt-5 space-y-4 text-sm">
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">Legal Name</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{settings.legal_entity}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">Registered Address</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{settings.address}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">Email</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{settings.email}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">Phone / WhatsApp</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{settings.phone}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">GST Number</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-300">{settings.gst_number}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">Support Hours</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{settings.support_hours}</dd>
                </div>
              </dl>

              <div className="mt-6 border-t border-slate-200 pt-5 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-300">
                <p className="font-semibold text-[#1F1F6B] dark:text-white">Billing Queries</p>
                <p className="mt-1">
                  All billing and GST invoice queries sent to {settings.billing_email} are resolved within 7 working days.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-[#121629]">
              <h2 className="text-base font-bold text-[#1F1F6B] dark:text-white">
                Policies &amp; Terms
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                <li>
                  <Link to="/privacy-policy" className="hover:text-[#D9232D] underline">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms-and-conditions" className="hover:text-[#D9232D] underline">
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link to="/refund-policy" className="hover:text-[#D9232D] underline">
                    Refund &amp; Cancellation Policy
                  </Link>
                </li>
                <li>
                  <Link to="/shipping-policy" className="hover:text-[#D9232D] underline">
                    Shipping, Delivery &amp; Returns Policy
                  </Link>
                </li>
              </ul>
            </div>
          </aside>

          {/* Contact / Enquiry Form */}
          <div className="lg:col-span-7">
            <EnquiryForm
              defaultEnquiryType={defaultType}
              sourcePage="Contact"
              heading="Send an Enquiry"
              subheading="Whether you need a CMMS dashboard demo, spare parts quote, AMC/CMC proposal, or procurement advice, we reply within one working day."
            />
          </div>
        </div>
      </div>
    </div>
  );
};
