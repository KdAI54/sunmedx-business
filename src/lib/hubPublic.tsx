import React, { createContext, useContext, useEffect, useState } from 'react';
import { BUSINESS_INFO } from '../constants/business';

export interface PublicBusinessSettings {
  brand_name: string;
  legal_entity: string;
  gst_number: string;
  address: string;
  phone: string;
  email: string;
  billing_email: string;
  jurisdiction: string;
  support_hours: string;
  updated_at?: string;
}

export interface PublicAppRecord {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  short_description: string;
  url: string;
  icon: string;
  category: string;
  status: 'Live' | 'Beta' | 'Coming Soon' | 'Hidden';
  sort_order: number;
  launch_note: string;
}

export interface PublicContentItem {
  slug: string;
  content_type: 'pricing' | 'faq' | 'policy';
  title: string;
  version_number: number;
  body: unknown[];
  last_updated: string;
  published_at?: string;
}

export const DEFAULT_PUBLIC_SETTINGS: PublicBusinessSettings = {
  brand_name: BUSINESS_INFO.brandName,
  legal_entity: BUSINESS_INFO.legalName,
  gst_number: BUSINESS_INFO.gstNumber,
  address: BUSINESS_INFO.address,
  phone: BUSINESS_INFO.phone,
  email: BUSINESS_INFO.email,
  billing_email: BUSINESS_INFO.billingEmail,
  jurisdiction: BUSINESS_INFO.jurisdiction,
  support_hours: BUSINESS_INFO.supportHours,
};

export const DEFAULT_PUBLIC_APPS: PublicAppRecord[] = [
  {
    id: 'APP-CMMS',
    name: 'CMMS',
    slug: 'cmms',
    tagline: 'Hospital biomedical equipment register, PM, calibration & CAPA',
    short_description:
      'Equipment register, preventive maintenance, calibration, call log, work orders and CAPA records built for NABH 6th Edition.',
    url: BUSINESS_INFO.cmmsDemoUrl,
    icon: 'activity',
    category: 'Operations',
    status: 'Live',
    sort_order: 1,
    launch_note: 'Available now with guided onboarding',
  },
  {
    id: 'APP-ACADEMY',
    name: 'Academy',
    slug: 'academy',
    tagline: 'Practical learning modules for biomedical engineering teams',
    short_description: 'Structured courses and SOP walkthroughs for hospital BME engineers.',
    url: '',
    icon: 'graduation-cap',
    category: 'Learning',
    status: 'Coming Soon',
    sort_order: 3,
    launch_note: '',
  },
  {
    id: 'APP-COLAB',
    name: 'Colab',
    slug: 'colab',
    tagline: 'Shared workspace for hospital teams and approved vendors',
    short_description: 'Coordinate service visits, quotes, and handovers in one portal.',
    url: '',
    icon: 'users',
    category: 'Collaboration',
    status: 'Coming Soon',
    sort_order: 4,
    launch_note: '',
  },
  {
    id: 'APP-CAL',
    name: 'Calibration & Training',
    slug: 'calibration-training',
    tagline: 'Calibration scheduling and staff competency tracking',
    short_description: 'Digital logs for calibration cycles and biomedical equipment training sessions.',
    url: '',
    icon: 'shield-check',
    category: 'Compliance',
    status: 'Coming Soon',
    sort_order: 5,
    launch_note: '',
  },
];

interface HubPublicContextValue {
  settings: PublicBusinessSettings;
  apps: PublicAppRecord[];
  content: Record<string, PublicContentItem>;
  loading: boolean;
  interpolateBusinessText: (text: string) => string;
}

const HubPublicContext = createContext<HubPublicContextValue>({
  settings: DEFAULT_PUBLIC_SETTINGS,
  apps: DEFAULT_PUBLIC_APPS,
  content: {},
  loading: false,
  interpolateBusinessText: (text) => text,
});

export function interpolateSettings(text: string, s: PublicBusinessSettings): string {
  return String(text || '')
    .replaceAll('{{brand_name}}', s.brand_name)
    .replaceAll('{{legal_entity}}', s.legal_entity)
    .replaceAll('{{gst_number}}', s.gst_number)
    .replaceAll('{{address}}', s.address)
    .replaceAll('{{phone}}', s.phone)
    .replaceAll('{{email}}', s.email)
    .replaceAll('{{billing_email}}', s.billing_email)
    .replaceAll('{{jurisdiction}}', s.jurisdiction)
    .replaceAll('{{support_hours}}', s.support_hours);
}

export const HubPublicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<PublicBusinessSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [apps, setApps] = useState<PublicAppRecord[]>(DEFAULT_PUBLIC_APPS);
  const [content, setContent] = useState<Record<string, PublicContentItem>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function fetchJson<T>(url: string): Promise<T | null> {
      try {
        const res = await fetch(url, { headers: { Accept: 'application/json' } });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      }
    }

    (async () => {
      const [settingsRes, appsRes, contentRes] = await Promise.all([
        fetchJson<{ ok: boolean; settings: PublicBusinessSettings }>('/api/public/settings'),
        fetchJson<{ ok: boolean; apps: PublicAppRecord[] }>('/api/public/apps'),
        fetchJson<{ ok: boolean; content: Record<string, PublicContentItem> }>('/api/public/content'),
      ]);

      if (!active) return;

      if (settingsRes?.ok && settingsRes.settings) {
        setSettings((prev) => ({
          ...prev,
          ...settingsRes.settings,
        }));
      }
      if (appsRes?.ok && Array.isArray(appsRes.apps)) {
        setApps(appsRes.apps.filter((a) => a.status !== 'Hidden'));
      }
      if (contentRes?.ok && contentRes.content) {
        setContent(contentRes.content);
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  const interpolateBusinessText = (text: string) => interpolateSettings(text, settings);

  return (
    <HubPublicContext.Provider
      value={{
        settings,
        apps,
        content,
        loading,
        interpolateBusinessText,
      }}
    >
      {children}
    </HubPublicContext.Provider>
  );
};

export function useHubPublic(): HubPublicContextValue {
  return useContext(HubPublicContext);
}
