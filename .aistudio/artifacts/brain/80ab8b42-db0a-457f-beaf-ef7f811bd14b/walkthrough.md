# Security Summary

**Reviewed Areas**: Frontend components, Express backend (`server.ts`, `serverIntegrations.ts`), Cloudflare Pages Functions edge backend (`functions/api/[[path]].ts`), Supabase RLS schema, authentication & session management, file/media proxy, config files, and dependencies (271 packages checked, 0 known vulnerabilities).
**Issues Resolved**: 6 code fixes (+ 1 deployment checklist follow-up)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unvalidated Dynamic Links | `src/components/OrderTrackingPage.tsx`, `src/components/admin/SubscriptionOrdersPanel.tsx`, `src/components/admin/StudioProfileEditor.tsx`, `src/components/Footer.tsx` | 718, 1293, 1516, 1737; 633; 1153; 200 | External and receipt URLs from database/form state were placed directly into `<a href={...}>` without protocol validation. | High | Fixed | Created shared helper `src/lib/safeUrl.ts` (`isSafeDisplayUrl` / `getSafeHref`) allowing only `/api/media/r2/...` paths, safe base64 image/optional PDF data URLs, and credential-free `http:`/`https:` links, and upgraded `rel` to `noopener noreferrer`. |
| Tenant Receipt Link Regression | `src/components/admin/ExpensesPanel.tsx` | 64 | Local `isSafeReceiptUrl` regex omitted the `/api/media/r2/tenants/<id>/...` path prefix, hiding valid uploaded receipts for tenant businesses. | Low | Fixed | Replaced the local check with `isSafeDisplayUrl(rawUrl, { allowPdfDataUrl: true })` so tenant receipt links work and follow one strict rule. |
| Public Booking Price & Promo Spoofing | `server.ts`, `functions/api/[[path]].ts` | 2905–3050; 6425–6575 | `POST /api/public/bookings` accepted client-supplied package prices, discounts, and `totalPrice` directly, and incremented `promoId` usage counts even for invalid/inactive/expired promos. | High | Fixed | Added server-side lookup of `mua_packages` to enforce catalog price floors on submitted `cartItems`/`serviceId`, validated promos against active status, date window, quota, and minimum spend before applying discounts or incrementing `usageCount`, and floored `totalPrice` at `subtotal - validatedDiscount`. |
| Payment Proof on Cancelled or Paid Orders | `server.ts`, `functions/api/[[path]].ts` | 3325–3360; 6788–6820 | `POST /api/public/orders/submit-payment-proof` still recorded pending payment proofs and notified owners for cancelled or already-paid bookings. | Medium | Fixed | Added explicit server guards rejecting payment proof submissions with HTTP `400` when `status === 'cancelled'` or when `totalPrice > 0 && remaining <= 0`. |
| Internal Infrastructure Error Exposure | `server.ts`, `functions/api/[[path]].ts` | 2292, 2459, 2658, 2694, 3002, 5068; 5945 | Public/tenant API responses exposed internal backend names (`Supabase`, `SUPABASE_URL`, `Cloudflare R2`) when database/storage calls failed or were unconfigured. | Low | Fixed | Scoped detailed infrastructure diagnostics strictly to `Super Admin` callers; non-Super Admin and public callers now receive clean generic messages. |
| Unbounded Rate-Limit Map & Version Mismatch | `server.ts`, `functions/api/[[path]].ts` | 171, 2276, 2295, 2339; 5936, 5949, 5958 | In-memory `publicSubmissionAttempts` could accumulate expired IP entries over time; fallback `appVersion` was `V1.0.9` while latest changelog is `V1.0.10`. | Low | Fixed | Added automatic pruning of expired entries when map size exceeds 2,000 and aligned fallback `appVersion` to `V1.0.10` in both runtimes. |
| Production Secrets & Edge WAF | Deployment Platform | — | Runtime secrets and edge-level rate limiting must be configured in the hosting environment before launch. | High | Needs Follow-Up | Set `AUTH_SECRET` (>=16 chars), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `FONNTE_API_TOKEN`, `SUPER_ADMIN_EMAIL`, and `SUPER_ADMIN_PASSWORD` in production Secrets, run the database schema/RLS SQL migration, and optionally enable Cloudflare WAF rate limiting for `/api/public/*`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependencies | `package.json` / `bun.lock` | `bun audit` checked 271 packages and reported 0 vulnerabilities. |
| Secrets & Credentials | Entire repo | No real API keys or service tokens are hardcoded; `AUTH_SECRET` and third-party keys load strictly from server environment variables. |
| Password Storage | `server.ts`, `functions/api/[[path]].ts` | Passwords hashed with `scrypt` (Express) and PBKDF2-SHA256 100k iterations (Edge) and verified using constant-time comparison. |
| Session & CSRF Protection | `src/lib/authSession.ts`, `server.ts`, `functions/api/[[path]].ts` | Tokens live in JS memory + `HttpOnly; Secure` cookie (`SameSite=None; Partitioned` cross-site, `SameSite=Lax` same-site), guarded by `X-Requested-With` / `Origin === Host` CSRF checks. |
| Role & Tenant Isolation | `server.ts`, `functions/api/[[path]].ts` | Super Admin endpoints enforce `requireRole(['Super Admin'])`; multi-tenant queries filter strictly by `req.effectiveTenantId`; Admins cannot approve or edit already-approved expenses. |
| Database Access | `src/lib/supabase.ts` | Row-Level Security (RLS) is enabled across all 10 tables with public policies removed; all database reads/writes execute server-side via Service Role Key. |
| Media Proxy & Uploads | `server.ts`, `serverIntegrations.ts` | Filenames checked against strict regex with `..` rejected; public uploads enforce rate limit, 6 MB cap, and WebP magic-byte validation; SVG responses serve `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` and `X-Content-Type-Options: nosniff`. |
| Build & Type Safety | `vite.config.ts`, `tsconfig.json` | `compile_applet` (`Build succeeded`), `lint_applet` (`tsc --noEmit` clean), Node 22 ESM import check on `src/lib/messageTemplates.ts`, and 12/12 unit checks on `src/lib/safeUrl.ts` all passed. |

---

## PoC Verification

### 1. Unsafe Link Injection in Order Tracking & Admin Receipt Links

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Dynamic Link (`href`) |
| Impact | High |
| Affected File | `src/components/OrderTrackingPage.tsx:718,1293,1516,1737` (and `SubscriptionOrdersPanel.tsx:633`, `StudioProfileEditor.tsx:1153`, `Footer.tsx:200`) |
| Test Scenario | `javascript:alert(1)`, `data:text/html,<script>alert(1)</script>`, `data:image/svg+xml;base64,PHN2Zz4=`, `https://user:pass@example.com`, and `//evil.com/x` |

#### How It Was Fixed
Created `src/lib/safeUrl.ts` (`isSafeDisplayUrl` and `getSafeHref`) and wrapped every dynamic anchor `href` so only allowlisted protocols and validated internal media paths can render.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious URL (e.g., `javascript:alert(1)` or `data:image/svg+xml;base64,...`) reaches `OrderTrackingPage`, `SubscriptionOrdersPanel`, `StudioProfileEditor`, or `Footer` | Passed into `getSafeHref(url)` |
| 2 | `isSafeDisplayUrl` in `src/lib/safeUrl.ts` checks regex for `/api/media/r2/...` (rejecting `..`), safe base64 image types (excluding SVG), optional PDF flag, and `new URL()` protocol allowlist (`http:`/`https:` with no credentials) | Returns `false` (`getSafeHref` returns `undefined`) |
| 3 | React conditional `{getSafeHref(...) && <a ...>}` skips rendering the link element | **Handled Safely** (verified via Node execution: 12/12 test cases passed) |

#### Conclusion
**Fix Verified** - Unsafe URL schemes, SVG data URIs, path traversal segments, and protocol-relative URLs can never render inside anchor `href` attributes.

---

### 2. Price & Promo Tampering in Public Bookings

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Controlled Pricing & Unvalidated Promo Counter |
| Impact | High |
| Affected File | `server.ts:2905-3050`, `functions/api/[[path]].ts:6425-6575` |
| Test Scenario | `POST /api/public/bookings` with a Rp 10.000.000 package spoofed to `unitPrice: 1000`, `discount: 9999000`, `promoCode: "FAKE"`, `totalPrice: 1000` |

#### How It Was Fixed
Moved tenant config and `mua_packages` lookup before `mua_bookings` insertion, enforcing catalog price floors, validating promo eligibility (active, date range, quota, min spend), and computing minimum allowed `totalPrice = subtotal - validatedDiscount`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered booking payload enters `POST /api/public/bookings` (Express or Edge) | Tenant ID verified as active and non-suspended |
| 2 | `packagePriceMap` loads real `mua_packages` prices (`id`, `price`) for the tenant | `unitPrice` is clamped via `Math.max(catalogPrice, clientUnitPrice)`, recomputing `subtotal` to `10000000` |
| 3 | Promo lookup checks `catalogMeta.promotions` for active, unexpired, within-quota match | `FAKE` does not match, so `validatedDiscount = 0`, `validatedPromoId = undefined`, and `usageCount` is not incremented |
| 4 | `totalPrice` is floored at `Math.max(clientTotalPrice, effectiveSubtotal - validatedDiscount)` | Stored booking records `totalPrice = 10000000`, `discount = 0`, `dpPaid = 0`, `status = 'pending'` |

#### Conclusion
**Fix Verified** - Clients cannot lower catalog package prices, invent fake discounts, or exhaust promo quotas via crafted booking requests.

---

### 3. Payment Proof Submission on Cancelled or Paid Orders

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Business State Check on Public Mutation |
| Impact | Medium |
| Affected File | `server.ts:3325-3360`, `functions/api/[[path]].ts:6788-6820` |
| Test Scenario | `POST /api/public/orders/submit-payment-proof` referencing a booking with `status: 'cancelled'` or `remaining === 0` (`paid_in_full`) |

#### How It Was Fixed
Added explicit status and remaining-balance guards immediately after matching the booking (and before creating any transaction or triggering owner WhatsApp notifications).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client submits proof for a valid order code + matching phone | Booking record loaded for the active tenant |
| 2 | Guard checks `String(matched.status || '') === 'cancelled'` and `totalPrice > 0 && remaining <= 0` | Rejects immediately with HTTP `400` and clear Indonesian message |
| 3 | Database insert and WhatsApp owner alert are skipped | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cancelled and fully paid orders can no longer accumulate spurious pending payment records or trigger owner notifications.
