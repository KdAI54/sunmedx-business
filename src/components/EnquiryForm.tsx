import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, AlertCircle, Paperclip, X } from 'lucide-react';
import { ENQUIRY_TYPES, type EnquiryType } from '../constants/business';
import { db, ensureFirebaseInitialized } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';

interface EnquiryFormProps {
  defaultEnquiryType?: EnquiryType;
  sourcePage: string;
  heading?: string;
  subheading?: string;
}

function generateReferenceId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SMX-${ts}-${rand}`;
}

export const EnquiryForm: React.FC<EnquiryFormProps> = ({
  defaultEnquiryType = 'Spares',
  sourcePage,
  heading = 'Request a Quote or Demo',
  subheading = 'Share your hospital and equipment details. We reply within one working day.',
}) => {
  const [hospital, setHospital] = useState('');
  const [contactName, setContactName] = useState('');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [enquiryType, setEnquiryType] = useState<EnquiryType>(defaultEnquiryType);
  const [deviceMake, setDeviceMake] = useState('');
  const [modelAndQuantity, setModelAndQuantity] = useState('');
  const [requiredByDate, setRequiredByDate] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('');
  const [message, setMessage] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [websiteUrl, setWebsiteUrl] = useState(''); // Honeypot field

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRef, setSubmittedRef] = useState('');
  const lastSubmitAt = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEnquiryType(defaultEnquiryType);
  }, [defaultEnquiryType]);

  function validateForm(): string | null {
    if (hospital.trim().length < 2) return 'Please enter your hospital or clinic name.';
    if (contactName.trim().length < 2) return 'Please enter your contact name.';
    if (phone.replace(/\D/g, '').length < 7) return 'Please enter a valid phone or WhatsApp number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Please enter a valid email address.';
    if (requiredByDate.trim() && !/^\d{2}-\d{2}-\d{4}$/.test(requiredByDate.trim())) {
      return 'Please enter the required-by date in DD-MM-YYYY format (for example, 25-12-2026).';
    }
    if (attachment && attachment.size > 5 * 1024 * 1024) {
      return 'Attachment must be 5 MB or smaller.';
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (websiteUrl.trim().length > 0) {
      return;
    }

    const now = Date.now();
    if (now - lastSubmitAt.current < 8000) {
      setErrorMsg('Please wait a few seconds before submitting another enquiry.');
      return;
    }

    const validationError = validateForm();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSubmitting(true);
    const referenceId = generateReferenceId();

    try {
      const attachmentName = attachment?.name.slice(0, 200) || '';

      await ensureFirebaseInitialized();
      if (db) {
        try {
          await setDoc(doc(db, 'enquiries', referenceId), {
            referenceId,
            hospital: hospital.trim().slice(0, 160),
            contactName: contactName.trim().slice(0, 120),
            role: role.trim().slice(0, 100),
            phone: phone.trim().slice(0, 30),
            email: email.trim().slice(0, 160),
            enquiryType,
            deviceMake: deviceMake.trim().slice(0, 120),
            modelAndQuantity: modelAndQuantity.trim().slice(0, 200),
            requiredByDate: requiredByDate.trim().slice(0, 20),
            deliveryCity: deliveryCity.trim().slice(0, 100),
            message: message.trim().slice(0, 2500),
            attachmentName,
            sourcePage: sourcePage.slice(0, 80),
            createdAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, `enquiries/${referenceId}`);
        }
      }

      const formData = new FormData();
      formData.append('referenceId', referenceId);
      formData.append('hospital', hospital.trim().slice(0, 160));
      formData.append('contactName', contactName.trim().slice(0, 120));
      formData.append('role', role.trim().slice(0, 100));
      formData.append('phone', phone.trim().slice(0, 30));
      formData.append('email', email.trim().slice(0, 160));
      formData.append('enquiryType', enquiryType);
      formData.append('deviceMake', deviceMake.trim().slice(0, 120));
      formData.append('modelAndQuantity', modelAndQuantity.trim().slice(0, 200));
      formData.append('requiredByDate', requiredByDate.trim().slice(0, 20));
      formData.append('deliveryCity', deliveryCity.trim().slice(0, 100));
      formData.append('message', message.trim().slice(0, 2500));
      formData.append('sourcePage', sourcePage.slice(0, 80));
      formData.append('websiteUrl', websiteUrl);
      if (attachment) {
        formData.append('attachment', attachment);
      }

      // Call server / Cloudflare Pages Function email relay best-effort
      if (db) {
        fetch('/api/enquiries', { method: 'POST', body: formData }).catch(() => {});
      } else {
        const apiResp = await fetch('/api/enquiries', {
          method: 'POST',
          body: formData,
        });
        const apiJson = await apiResp.json().catch(() => ({}));
        if (!apiResp.ok || !apiJson.ok) {
          throw new Error(apiJson.error || 'Could not submit enquiry. Please check your details and try again.');
        }
      }

      lastSubmitAt.current = Date.now();
      setSubmittedRef(referenceId);
      setHospital('');
      setContactName('');
      setRole('');
      setPhone('');
      setEmail('');
      setDeviceMake('');
      setModelAndQuantity('');
      setRequiredByDate('');
      setDeliveryCity('');
      setMessage('');
      setAttachment(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send your enquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F1F6B] focus:outline-none focus:ring-2 focus:ring-[#1F1F6B]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-white/15';

  const labelClass = 'block text-sm font-medium text-slate-800 dark:text-slate-200';

  return (
    <section
      id="enquiry-form"
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#121629]"
    >
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-[#1F1F6B] dark:text-white">
          {heading}
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{subheading}</p>
      </div>

      {submittedRef ? (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 dark:border-emerald-900/60 dark:bg-emerald-950/30"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h3 className="text-lg font-semibold text-emerald-950 dark:text-emerald-200">
                Thank you. We will reply within one working day.
              </h3>
              <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-300/90">
                Your reference number is{' '}
                <span className="font-mono font-semibold">{submittedRef}</span>. Our biomedical team responds Mon–Sat, 10:00 AM–6:00 PM IST.
              </p>
              <button
                type="button"
                onClick={() => setSubmittedRef('')}
                className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl border border-emerald-300 bg-white px-4 text-sm font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-slate-800"
              >
                Send another enquiry
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {/* Honeypot anti-spam field */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
          >
            <label htmlFor={`website-url-${sourcePage}`}>Website URL</label>
            <input
              id={`website-url-${sourcePage}`}
              type="text"
              name="websiteUrl"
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

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="hospital" className={labelClass}>
                Hospital / Clinic Name <span className="text-[#D9232D]">*</span>
              </label>
              <input
                id="hospital"
                type="text"
                required
                maxLength={160}
                placeholder="e.g. City Care Multispecialty Hospital"
                value={hospital}
                onChange={(e) => setHospital(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="contactName" className={labelClass}>
                Contact Name <span className="text-[#D9232D]">*</span>
              </label>
              <input
                id="contactName"
                type="text"
                required
                maxLength={120}
                placeholder="Your full name"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="role" className={labelClass}>
                Role
              </label>
              <input
                id="role"
                type="text"
                maxLength={100}
                placeholder="e.g. BME Head, Quality Manager, Administrator"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="phone" className={labelClass}>
                Phone / WhatsApp <span className="text-[#D9232D]">*</span>
              </label>
              <input
                id="phone"
                type="tel"
                required
                maxLength={30}
                placeholder="e.g. +91 98XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="email" className={labelClass}>
                Email <span className="text-[#D9232D]">*</span>
              </label>
              <input
                id="email"
                type="email"
                required
                maxLength={160}
                placeholder="name@hospital.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="enquiryType" className={labelClass}>
                Enquiry Type <span className="text-[#D9232D]">*</span>
              </label>
              <select
                id="enquiryType"
                value={enquiryType}
                onChange={(e) => setEnquiryType(e.target.value as EnquiryType)}
                className={inputClass}
              >
                {ENQUIRY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="deviceMake" className={labelClass}>
                Device Make
              </label>
              <input
                id="deviceMake"
                type="text"
                maxLength={120}
                placeholder="e.g. Philips, Mindray, Drager, GE"
                value={deviceMake}
                onChange={(e) => setDeviceMake(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="modelAndQuantity" className={labelClass}>
                Model and Quantity
              </label>
              <input
                id="modelAndQuantity"
                type="text"
                maxLength={200}
                placeholder="e.g. IntelliVue MP20, 4 units"
                value={modelAndQuantity}
                onChange={(e) => setModelAndQuantity(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="requiredByDate" className={labelClass}>
                Required-by Date (DD-MM-YYYY)
              </label>
              <input
                id="requiredByDate"
                type="text"
                maxLength={20}
                placeholder="DD-MM-YYYY"
                value={requiredByDate}
                onChange={(e) => setRequiredByDate(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label htmlFor="deliveryCity" className={labelClass}>
                Delivery City
              </label>
              <input
                id="deliveryCity"
                type="text"
                maxLength={100}
                placeholder="e.g. Pune, Bengaluru, Hyderabad"
                value={deliveryCity}
                onChange={(e) => setDeliveryCity(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="message" className={labelClass}>
              Message
            </label>
            <textarea
              id="message"
              rows={4}
              maxLength={2500}
              placeholder="Share part numbers, connector details, bed count, or preferred demo slot in IST."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="attachment" className={labelClass}>
              Optional File Upload (PDF, JPG, PNG, CSV, XLSX — max 5 MB)
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <label
                htmlFor="attachment"
                className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Paperclip className="h-4 w-4" />
                <span>{attachment ? 'Change file' : 'Attach equipment list or photo'}</span>
              </label>
              <input
                ref={fileInputRef}
                id="attachment"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xls,.xlsx"
                onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                className="sr-only"
              />
              {attachment && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span className="max-w-[200px] truncate">{attachment.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachment(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Remove attached file"
                    className="text-slate-500 hover:text-[#D9232D]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#D9232D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#B81C25] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {submitting ? 'Sending enquiry...' : 'Submit Enquiry'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
