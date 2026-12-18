// Verification suite documenting Dirty Dozen adversarial payloads against firestore.rules.
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated enquiry get', operation: 'get', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Unauthenticated enquiry list', operation: 'list', path: 'enquiries', expectDenied: true },
  { name: 'Unauthenticated waitlist list', operation: 'list', path: 'waitlist', expectDenied: true },
  { name: 'Shadow field on enquiry create', operation: 'create', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Invalid enquiryType enum', operation: 'create', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Oversized message (>2500 chars)', operation: 'create', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Client-forged createdAt timestamp', operation: 'create', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Poisoned document ID', operation: 'create', path: 'enquiries/bad$id', expectDenied: true },
  { name: 'Empty modules array on waitlist', operation: 'create', path: 'waitlist/wl-1', expectDenied: true },
  { name: 'Unknown module name on waitlist', operation: 'create', path: 'waitlist/wl-1', expectDenied: true },
  { name: 'Non-admin enquiry update', operation: 'update', path: 'enquiries/enq-1', expectDenied: true },
  { name: 'Non-admin waitlist delete', operation: 'delete', path: 'waitlist/wl-1', expectDenied: true },
];
