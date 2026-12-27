import React from 'react';
import { PolicyLayout } from '../components/PolicyLayout';
import { BUSINESS_INFO } from '../constants/business';

export const ShippingPolicyPage: React.FC = () => {
  return (
    <PolicyLayout title="Shipping, Delivery & Returns Policy" slug="shipping-policy">
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">1. Dispatch &amp; Delivery Coverage</h2>
        <p>
          {BUSINESS_INFO.legalName} ships biomedical spares and consumables across India from our dispatch partners to the delivery address specified on your hospital Purchase Order. Estimated lead times are confirmed on each written quote before order confirmation.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">2. Inspection Upon Receipt</h2>
        <p>
          Hospital stores or biomedical teams should inspect outer packaging and part labels upon delivery and report transit damage, short shipment, or mismatch within 48 hours of receipt to {BUSINESS_INFO.email} with clear photographs and the delivery challan number.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">3. Returns &amp; Replacements</h2>
        <p>
          Unused spares or consumables supplied against an incorrect match or transit defect may be returned in unopened original packaging within 7 calendar days of delivery after receiving a Return Authorisation reference from our team. Opened sterile consumables cannot be returned unless defective upon arrival.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-[#1F1F6B] dark:text-white">4. Support Contact</h2>
        <p>
          For dispatch updates or return authorisations, reach us at {BUSINESS_INFO.email} or {BUSINESS_INFO.phone} during {BUSINESS_INFO.supportHours}.
        </p>
      </section>
    </PolicyLayout>
  );
};
