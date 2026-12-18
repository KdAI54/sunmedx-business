export const BUSINESS_INFO = {
  brandName: 'SunMedX',
  legalName: '[LEGAL ENTITY NAME]',
  address: '[REGISTERED OFFICE ADDRESS, CITY, STATE, PIN CODE]',
  gstNumber: '[GSTIN NUMBER]',
  phone: '[PHONE / WHATSAPP NUMBER]',
  email: '[CONTACT EMAIL ADDRESS]',
  billingEmail: '[BILLING EMAIL ADDRESS]',
  jurisdiction: '[CITY, STATE JURISDICTION]',
  supportHours: 'Mon–Sat 10:00 AM–6:00 PM IST',
  lastUpdated: '17-12-2026',
  cmmsDemoUrl: 'https://cmms.sunmedx.com',
} as const;

export type EnquiryType =
  | 'Spares'
  | 'Consumables'
  | 'Equipment'
  | 'AMC-CMC'
  | 'Procurement advice'
  | 'CMMS demo';

export const ENQUIRY_TYPES: EnquiryType[] = [
  'Spares',
  'Consumables',
  'Equipment',
  'AMC-CMC',
  'Procurement advice',
  'CMMS demo',
];

export interface RouteSeoMeta {
  title: string;
  description: string;
}

export const ROUTE_META: Record<string, RouteSeoMeta> = {
  '/': {
    title: 'SunMedX – Hospital Biomedical Engineering Portal',
    description:
      'Digital solutions, spares, maintenance contracts and procurement advice for hospital BME teams in India preparing for NABH 6th Edition.',
  },
  '/solutions': {
    title: 'Solutions – SunMedX CMMS Dashboard & Pricing',
    description:
      'Equipment register, preventive maintenance, calibration, call log, work orders and CAPA records built for NABH 6th Edition.',
  },
  '/spares-consumables': {
    title: 'Spares & Consumables – SunMedX Biomedical Supply',
    description:
      'Spares and consumables supplied for hospital biomedical equipment. Send your device model and part details for a quote within one working day.',
  },
  '/amc-cmc': {
    title: 'AMC / CMC Contracts – SunMedX Maintenance Support',
    description:
      'Annual and comprehensive maintenance contracts for hospital biomedical equipment, with every visit, SLA and renewal tracked in SunMedX.',
  },
  '/consultancy': {
    title: 'Procurement Consultancy – SunMedX Biomedical Advisory',
    description:
      'Independent biomedical procurement advice on equipment selection, technical specifications, vendor comparison and tender documents.',
  },
  '/coming-soon': {
    title: 'Coming Soon – SunMedX Upcoming Tools & Modules',
    description:
      'Preview upcoming SunMedX modules including the Free NABH Equipment Readiness Checker, SunMedX Academy, SunMedX Lite and Contract & AMC Tracker.',
  },
  '/contact': {
    title: 'Contact Us – SunMedX Biomedical Engineering Portal',
    description:
      'Reach the SunMedX team Mon–Sat 10:00 AM–6:00 PM IST for demos, spares quotes, AMC/CMC proposals, or procurement advice.',
  },
  '/privacy-policy': {
    title: 'Privacy Policy – SunMedX',
    description: 'Privacy Policy for the SunMedX business portal and hospital biomedical enquiry handling.',
  },
  '/terms-and-conditions': {
    title: 'Terms & Conditions – SunMedX',
    description: 'Terms and Conditions governing use of the SunMedX business portal and quote-based services.',
  },
  '/refund-policy': {
    title: 'Refund & Cancellation Policy – SunMedX',
    description: 'Refund and Cancellation Policy for SunMedX subscriptions, spares quotes, and contract engagements.',
  },
  '/shipping-policy': {
    title: 'Shipping, Delivery & Returns Policy – SunMedX',
    description: 'Shipping, delivery timelines, and return terms for biomedical spares and consumables supplied via SunMedX.',
  },
};
