# Security Specification — VANFIREZ MUSEUM Admin Catalog

## 1. Data Invariants
- Only verified Google accounts matching the primary owner (`akachukwunwankwo7@gmail.com`) or listed in `/admins/{emailKey}` can create, update, or delete `/products/{productId}`.
- Public visitors can only `get` or `list` `/products/{productId}` documents where `published == true`. Draft products (`published == false`) are strictly restricted to authorized admins.
- Only the primary owner (`akachukwunwankwo7@gmail.com`, `email_verified == true`) can `list`, `create`, `update`, or `delete` `/admins/{adminId}`. An individual verified user may only `get` their own `/admins/{emailKey}` document to verify whether they have admin access.
- Every product document enforces exact required/allowed keys (`hasAll` + `hasOnly`), string length bounds, safe URL schemes (`""`, `https://`, or `/src/assets/images/`), numeric price bounds (`0..100000000`), bounded `variants` array (`1..10`), immutable `createdBy` and `createdAt`, and server timestamp checks (`request.time`).
- Every document ID path variable is validated by `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars).

## 2. The "Dirty Dozen" Malicious Payloads
1. **Unauthenticated Product Create**: Anonymous visitor tries `setDoc('/products/hack-1', validProduct)` -> DENIED.
2. **Non-Admin Signed-In Product Create**: Random verified Google user tries `setDoc('/products/hack-2', validProduct)` -> DENIED.
3. **Unverified Admin Email Spoof**: User with `email: 'akachukwunwankwo7@gmail.com'` and `email_verified: false` attempts write -> DENIED.
4. **Shadow Ghost Field Injection**: Authorized admin adds extra key `isFeaturedHack: true` on create -> DENIED by `hasOnly`.
5. **Negative Price Tampering**: Authorized admin submits `price: -500` -> DENIED.
6. **Javascript URL XSS Injection**: Authorized admin submits `imageUrl: 'javascript:alert(1)'` -> DENIED by URL regex guard.
7. **Unbounded Variants Array**: Authorized admin submits `variants` with 11 items -> DENIED by `.size() <= 10`.
8. **Malformed Variant Element**: Authorized admin submits `variants: ['not-a-map']` -> DENIED by first-element map/key/type guard.
9. **Immutable Owner/Timestamp Rewrite**: Admin updates `createdBy` or `createdAt` -> DENIED by `affectedKeys().hasOnly(...)` + equality checks.
10. **Client-Spoofed Timestamp**: Admin writes `updatedAt: new Date(0)` instead of `serverTimestamp()` -> DENIED by `== request.time`.
11. **Admin Privilege Escalation**: Regular authorized admin tries to add a friend to `/admins/evil_at_example_dot_com` or list `/admins` -> DENIED (owner-only).
12. **Oversized Document ID Poisoning**: Request attempts `/products/aaaa...` (>128 chars) or invalid characters -> DENIED by `isValidId()`.
