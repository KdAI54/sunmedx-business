import React from 'react';
import { PolicyLayout } from '../components/PolicyLayout';
import { BUSINESS_INFO } from '../constants/business';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <PolicyLayout title="Privacy Policy" slug="privacy-policy">
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">1. Who We Are</h2>
        <p>
          This Privacy Policy explains how {BUSINESS_INFO.legalName} (&ldquo;SunMedX&rdquo;, &ldquo;we&rdquo;, &ldquo;our&rdquo;) collects, uses, and protects information submitted through the SunMedX business portal. Our registered office is located at {BUSINESS_INFO.address} (GSTIN: {BUSINESS_INFO.gstNumber}).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">2. Information We Collect</h2>
        <p>
          When you submit an enquiry, demo request, or Coming Soon notification request, we collect the business contact details you provide: hospital or clinic name, contact name, role, phone or WhatsApp number, email address, delivery city, equipment model details, and optional uploaded attachments.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">3. How We Use Your Information</h2>
        <p>
          We use your details solely to respond to your enquiry within one working day, prepare written quotes for spares, consumables, AMC/CMC contracts, or procurement advice, schedule CMMS dashboard demonstrations, or send launch notifications you explicitly selected.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">4. Data Sharing &amp; Storage</h2>
        <p>
          We do not sell or rent hospital contact records. Enquiry records are stored in access-controlled database collections and transmitted over encrypted connections to send internal email alerts to our biomedical team.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">5. Retention &amp; Your Rights</h2>
        <p>
          You may request access, correction, or deletion of your enquiry contact details at any time by writing to {BUSINESS_INFO.email} during support hours ({BUSINESS_INFO.supportHours}).
        </p>
      </section>
    </PolicyLayout>
  );
};
