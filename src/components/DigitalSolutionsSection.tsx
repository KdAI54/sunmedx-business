import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bell,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useHubPublic, type PublicAppRecord } from '../lib/hubPublic';

function renderAppIcon(iconName: string) {
  const cls = 'h-5 w-5';
  switch (iconName) {
    case 'graduation-cap':
      return <GraduationCap className={cls} aria-hidden="true" />;
    case 'users':
      return <Users className={cls} aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case 'layers':
      return <Layers className={cls} aria-hidden="true" />;
    default:
      return <Activity className={cls} aria-hidden="true" />;
  }
}

interface NotifyInlineFormProps {
  app: PublicAppRecord;
}

const NotifyInlineForm: React.FC<NotifyInlineFormProps> = ({ app }) => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [hospital, setHospital] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!consent) {
      setError('Please tick consent to receive launch notifications.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appSlug: app.slug,
          email: email.trim(),
          hospital: hospital.trim(),
          consent,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not save your request right now.');
      }
      setDone(true);
      setEmail('');
      setHospital('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit right now.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>You&apos;re on the notification list for {app.name}.</span>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#1F1F6B] bg-white px-4 text-sm font-semibold text-[#1F1F6B] transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        <span>Notify me</span>
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/60">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#1F1F6B] dark:text-white">
          Notify me when {app.name} launches
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
        >
          Close
        </button>
      </div>
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Work email address"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
      />
      <input
        type="text"
        value={hospital}
        onChange={(e) => setHospital(e.target.value)}
        placeholder="Hospital / clinic name (optional)"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
      />
      <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 rounded border-slate-300"
        />
        <span>I consent to receive a launch email notification for {app.name}.</span>
      </label>
      {error && (
        <p className="text-xs font-medium text-[#D9232D]">{error}</p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-[36px] w-full items-center justify-center rounded-lg bg-[#1F1F6B] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#171754] disabled:opacity-60"
      >
        {submitting ? 'Saving...' : 'Submit request'}
      </button>
    </form>
  );
};

export const DigitalSolutionsSection: React.FC = () => {
  const { apps, loading } = useHubPublic();
  const visibleApps = apps.filter((a) => a.status !== 'Hidden');

  if (!loading && visibleApps.length === 0) {
    return null;
  }

  return (
    <section className="border-b border-slate-200 bg-white py-14 sm:py-20 dark:border-slate-800 dark:bg-[#0B0E1A]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#D9232D]">Ecosystem</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1F1F6B] sm:text-3xl dark:text-white">
            Our digital solutions
          </h2>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
            Connected portals and dashboards built for hospital biomedical engineering teams across India.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {loading
            ? [1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                />
              ))
            : visibleApps.map((app) => {
                const isComingSoon = app.status === 'Coming Soon';
                const isBeta = app.status === 'Beta';
                const isLive = app.status === 'Live';

                return (
                  <article
                    key={app.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#121629]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#1F1F6B] dark:bg-slate-800 dark:text-slate-100">
                          {renderAppIcon(app.icon)}
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isLive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : isBeta
                              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {app.status}
                        </span>
                      </div>

                      <p className="mt-4 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {app.category}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-[#1F1F6B] dark:text-white">
                        {app.name}
                      </h3>
                      <p className="mt-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                        {app.tagline}
                      </p>
                      {!isComingSoon && app.short_description && (
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {app.short_description}
                        </p>
                      )}
                      {isComingSoon && app.short_description && (
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {app.short_description}
                        </p>
                      )}
                      {!isComingSoon && app.launch_note && (
                        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                          {app.launch_note}
                        </p>
                      )}
                    </div>

                    <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                      {isLive && (
                        <div className="flex flex-wrap items-center gap-3">
                          {app.url ? (
                            <a
                              href={app.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1F1F6B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#171754]"
                            >
                              <span>Open</span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          ) : null}
                          <Link
                            to={`/contact?type=CMMS+demo#enquiry-form`}
                            className="inline-flex min-h-[40px] items-center rounded-xl border border-[#1F1F6B] px-4 text-sm font-semibold text-[#1F1F6B] transition-colors hover:bg-slate-50 dark:border-slate-600 dark:text-white dark:hover:bg-slate-800"
                          >
                            Book a demo
                          </Link>
                        </div>
                      )}

                      {isBeta && (
                        <Link
                          to="/contact#enquiry-form"
                          className="inline-flex min-h-[40px] items-center rounded-xl bg-[#D9232D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#B81C25]"
                        >
                          Request access
                        </Link>
                      )}

                      {isComingSoon && <NotifyInlineForm app={app} />}
                    </div>
                  </article>
                );
              })}
        </div>
      </div>
    </section>
  );
};
