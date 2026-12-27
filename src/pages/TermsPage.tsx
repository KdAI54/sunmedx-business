import React from 'react';
import { PolicyLayout } from '../components/PolicyLayout';
import { BUSINESS_INFO } from '../constants/business';

export const TermsPage: React.FC = () => {
  return (
    <PolicyLayout title="Terms & Conditions" slug="terms-and-conditions">
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">1. Portal Scope</h2>
        <p>
          The SunMedX business portal is operated by {BUSINESS_INFO.legalName} ({BUSINESS_INFO.address}, GSTIN: {BUSINESS_INFO.gstNumber}). By accessing this portal, you agree to these Terms &amp; Conditions on behalf of your hospital or organisation.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">2. Quote-Based Services</h2>
        <p>
          All biomedical spares, consumables, AMC/CMC maintenance agreements, procurement consultancy engagements, and annual SunMedX CMMS dashboard subscriptions are offered on a quote and formal purchase order basis. This portal does not process online checkout or automated payment collection.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">3. Pricing &amp; Taxes</h2>
        <p>
          Published annual portal plans are stated in INR exclusive of 18% GST and applicable one-time onboarding fees. Written commercial quotes specify validity dates, payment milestones, and applicable GST breakdown.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">4. Equipment Compatibility &amp; Advisory</h2>
        <p>
          Spares and consumables are supplied for or compatible with specified hospital equipment models as stated in each formal quotation. Procurement advice and readiness tools support hospital biomedical engineering teams and do not constitute formal accreditation outcomes.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">5. Governing Law</h2>
        <p>
          These Terms &amp; Conditions are governed by the laws of India and subject to the courts in {BUSINESS_INFO.jurisdiction}. Billing queries are resolved within 7 working days via {BUSINESS_INFO.billingEmail}.
        </p>
      </section>
    </PolicyLayout>
  );
};
