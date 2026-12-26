import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { db, ensureFirebaseInitialized } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';

interface UpcomingModule {
  id: string;
  title: string;
  description: string;
  note?: string;
}

const MODULES: UpcomingModule[] = [
  {
    id: 'nabh-readiness-checker',
    title: 'Free NABH Equipment Readiness Checker',
    description:
      'A quick guided checklist helping hospital biomedical teams review calibration records, PM registers, and equipment documentation ahead of NABH 6th Edition preparation.',
    note: 'A self-assessment, not an accreditation result.',
  },
  {
    id: 'sunmedx-academy',
    title: 'SunMedX Academy',
    description:
      'Practical guides, standard operating templates, and short training modules for hospital biomedical engineers and clinical staff.',
  },
  {
    id: 'sunmedx-lite',
    title: 'SunMedX Lite',
    description:
      'Simple reminder dashboard for small clinics and nursing homes to track preventive maintenance and calibration due dates.',
  },
  {
    id: 'contract-amc-tracker',
    title: 'Contract & AMC Tracker',
    description:
      'A focused renewal and SLA tracking portal for vendor maintenance agreements, visit logs, and escalation dates.',
  },
];

function generateWaitlistId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `WL-${ts}-${rand}`;
}

export const ComingSoonPage: React.FC = () => {
  const [selectedModules, setSelectedModules] = useState<string[]>([
    'Free NABH Equipment Readiness Checker',
  ]);
  const [email, setEmail] = useState('');
  const [hospital, setHospital] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successModules, setSuccessModules] = useState<string[]>([]);

  function toggleModule(title: string) {
    setSelectedModules((prev) =>
      prev.includes(title) ? prev.filter((item) => item !== title) : [...prev, title]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (websiteUrl.trim().length > 0) return;

    if (selectedModules.length === 0) {
      setErrorMsg('Select at least one checkbox above to choose what to be notified about.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    const entryId = generateWaitlistId();

    try {
      await ensureFirebaseInitialized();
      if (db) {
        try {
          await setDoc(doc(db, 'waitlist', entryId), {
            email: email.trim().slice(0, 160),
            hospital: hospital.trim().slice(0, 160),
            modules: selectedModules,
            createdAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, `waitlist/${entryId}`);
        }
        fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim().slice(0, 160),
            hospital: hospital.trim().slice(0, 160),
            modules: selectedModules,
            websiteUrl,
          }),
        }).catch(() => {});
      } else {
        const resp = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim().slice(0, 160),
            hospital: hospital.trim().slice(0, 160),
            modules: selectedModules,
            websiteUrl,
          }),
        });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok || !json.ok) {
          throw new Error(json.error || 'Could not save your notification preference.');
        }
      }

      setSuccessModules([...selectedModules]);
      setEmail('');
      setHospital('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to subscribe right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-[#D9232D]">Upcoming Offerings</p>
          <h1
            style={{ textWrap: 'balance' }}
            className="mt-2 text-3xl font-bold tracking-tight text-[#1F1F6B] sm:text-4xl dark:text-white"
          >
            Coming Soon to SunMedX
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            Select the tools you want early access to and enter your email below. We will notify you as each module goes live.
          </p>
        </div>

        {/* 4 Module Cards with Notify Me checkboxes */}
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {MODULES.map((mod) => {
            const isChecked = selectedModules.includes(mod.title);
            return (
              <div
                key={mod.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 transition-colors sm:p-8 ${
                  isChecked
                    ? 'border-[#1F1F6B] bg-slate-50/70 dark:border-[#D9232D] dark:bg-[#141933]'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121629]'
                }`}
              >
                <div>
                  <h2 className="text-xl font-bold text-[#1F1F6B] dark:text-white">
                    {mod.title}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                    {mod.description}
                  </p>
                  {mod.note && (
                    <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                      Note: {mod.note}
                    </p>
                  )}
                </div>

                <div className="mt-6 border-t border-slate-200/80 pt-4 dark:border-slate-800">
                  <label
                    htmlFor={`notify-${mod.id}`}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <input
                      id={`notify-${mod.id}`}
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleModule(mod.title)}
                      className="h-4 w-4 rounded border-slate-300 text-[#D9232D] focus:ring-[#D9232D]"
                    />
                    <span>Notify me</span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {/* Shared Notification Email Form */}
        <section className="mt-12 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]">
          <h2 className="text-xl font-bold text-[#1F1F6B] dark:text-white">
            Get notified when these launch
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Selected modules ({selectedModules.length}):{' '}
            {selectedModules.length > 0 ? selectedModules.join(' · ') : 'None selected'}
          </p>

          {successModules.length > 0 ? (
            <div
              role="status"
              className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold text-emerald-950 dark:text-emerald-200">
                    Notification request saved.
                  </p>
                  <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-300/90">
                    We will email you when {successModules.join(', ')} {successModules.length === 1 ? 'is' : 'are'} ready.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSuccessModules([])}
                    className="mt-3 text-sm font-semibold text-emerald-900 underline dark:text-emerald-200"
                  >
                    Add another email
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              {/* Honeypot field */}
              <div
                aria-hidden="true"
                style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
              >
                <label htmlFor="waitlist-website">Website</label>
                <input
                  id="waitlist-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D9232D]" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="waitlist-email"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Work Email <span className="text-[#D9232D]">*</span>
                  </label>
                  <input
                    id="waitlist-email"
                    type="email"
                    required
                    maxLength={160}
                    placeholder="name@hospital.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none focus:ring-2 focus:ring-[#1F1F6B]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="waitlist-hospital"
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                  >
                    Hospital / Clinic Name (optional)
                  </label>
                  <input
                    id="waitlist-hospital"
                    type="text"
                    maxLength={160}
                    placeholder="Hospital or clinic name"
                    value={hospital}
                    onChange={(e) => setHospital(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none focus:ring-2 focus:ring-[#1F1F6B]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#D9232D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#B81C25] disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Notify Me'}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
