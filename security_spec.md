# Security Specification — SunMedX Portal

## 1. Data Invariants
1. Public visitors may create `enquiries` and `waitlist` documents only with strictly bounded, schema-verified keys and server-generated `createdAt == request.time`.
2. Neither `enquiries` nor `waitlist` contains public reads (`get` or `list` are strictly restricted to verified admins in `admins/{uid}` with `email_verified == true`), protecting hospital contact PII.
3. Document IDs must match `^[a-zA-Z0-9_\-]+$` with maximum length 128 characters.
4. Array fields (`waitlist.modules`) are bounded to `[1..4]` items and restricted to the fixed allowlist of Coming Soon module titles.
5. No client-supplied extra/shadow keys are permitted on any collection.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/enquiries/enq-1` (PII read attempt).
2. Unauthenticated `list` on `/enquiries` (collection scrape attempt).
3. Unauthenticated `list` on `/waitlist` (email list scrape attempt).
4. `create` on `/enquiries/enq-1` with an extra shadow key `isAdmin: true`.
5. `create` on `/enquiries/enq-1` with `enquiryType: "FreeLaptop"` (invalid enum).
6. `create` on `/enquiries/enq-1` with `message` exceeding 2500 characters (resource exhaustion).
7. `create` on `/enquiries/enq-1` with a forged client `createdAt` timestamp instead of `request.time`.
8. `create` on `/enquiries/invalid$id` with invalid characters in document ID.
9. `create` on `/waitlist/wl-1` with empty `modules: []`.
10. `create` on `/waitlist/wl-1` with unapproved module string in `modules`.
11. `update` on `/enquiries/enq-1` by unauthenticated or non-admin user.
12. `delete` on `/waitlist/wl-1` by unauthenticated or non-admin user.
