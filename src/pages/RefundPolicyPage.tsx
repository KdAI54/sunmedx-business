import React from 'react';
import { PolicyLayout } from '../components/PolicyLayout';
import { BUSINESS_INFO } from '../constants/business';

export const RefundPolicyPage: React.FC = () => {
  return (
    <PolicyLayout title="Refund & Cancellation Policy" slug="refund-policy">
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">1. Quote-Based Orders</h2>
        <p>
          Orders with {BUSINESS_INFO.legalName} are confirmed only upon written acceptance of a quotation or issuance of a hospital Purchase Order (PO). No online payments are processed on this portal.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">2. Cancellation Before Dispatch or Onboarding</h2>
        <p>
          Spares and consumables orders may be cancelled prior to dispatch by emailing {BUSINESS_INFO.email} with your quote or PO reference number. Custom-sourced items already procured against a confirmed PO are subject to actual vendor cancellation charges.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">3. Annual Portal Subscriptions &amp; Contracts</h2>
        <p>
          For annual SunMedX CMMS dashboard subscriptions and AMC/CMC contracts, cancellation and pro-rata refund terms are governed by the signed commercial agreement. One-time onboarding fees are non-refundable once onboarding work has started.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">4. Billing Disputes &amp; Refund Timelines</h2>
        <p>
          Billing queries are reviewed and resolved within 7 working days. Approved refunds are credited back to the hospital&apos;s designated bank account via NEFT/RTGS within 7 to 10 working days of approval. Contact {BUSINESS_INFO.billingEmail} or {BUSINESS_INFO.phone} ({BUSINESS_INFO.supportHours}).
        </p>
      </section>
    </PolicyLayout>
  );
};
