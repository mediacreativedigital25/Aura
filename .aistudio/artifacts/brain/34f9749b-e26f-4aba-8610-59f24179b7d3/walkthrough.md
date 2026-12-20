# Security Summary

**Reviewed Files**: 6 (`server.ts`, `serverIntegrations.ts`, `functions/api/[[path]].ts`, `src/lib/store.ts`, `src/lib/supabase.ts`, `src/components/admin/PromotionsPanel.tsx`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Service Key Forwarding | `server.ts`, `functions/api/[[path]].ts` | 3915, 5940 | `/api/supabase/test`, `/push`, and `/pull` were accessible to tenant Owners and forwarded `SUPABASE_SERVICE_ROLE_KEY` to a request-supplied `supabaseUrl`. | High | Fixed | Restricted all three endpoints to `Super Admin` only and strictly pinned `SUPABASE_SERVICE_ROLE_KEY` requests to the server's environment `SUPABASE_URL`. |
| Weak Default Admin Password | `server.ts`, `functions/api/[[path]].ts` | 259, 3024 | Initial Super Admin seeding fell back to `'123456'` if `SUPER_ADMIN_PASSWORD` was unset. | High | Fixed | Removed the hardcoded fallback password so a new Super Admin is only seeded when `SUPER_ADMIN_PASSWORD` is explicitly configured in server secrets. |
| Infrastructure Settings Exposure | `server.ts`, `functions/api/[[path]].ts` | 2069, 3350, 5435 | Tenant Owners could view and submit platform database/R2 settings via `/api/store/bootstrap`, `/api/integrations/status`, `/api/integrations/config`, and `/api/r2/test`. | Medium | Fixed | Masked infrastructure fields for non-Super Admin roles, restricted DB/R2 edits and `/api/r2/test` to `Super Admin`, and kept Owners scoped to WhatsApp Fonnte settings and message templates. |
| Cross-Tenant State & Config Bleed | `src/lib/store.ts`, `serverIntegrations.ts` | 560, 296 | Switching tenants left previous catalog/profile/settings cached in memory, and Express merged the `default` tenant overlay into other tenants. | High | Fixed | Reset all tenant-scoped client state and settings cleanly on tenant switch and removed `default` runtime overlay inheritance. |
| Cross-Tenant ID Overwrite & Orphan Data | `serverIntegrations.ts`, `server.ts`, `functions/api/[[path]].ts` | 1514, 1676, 3750 | Upserts by `id` and public booking/review routes did not prevent cross-tenant ID collisions, and deleting a tenant left child records behind. | High | Fixed | Added foreign-tenant ID conflict checks before upserting, generated server-side random IDs for public submissions, and cascade-deleted tenant child rows (preserving Super Admin users) on tenant deletion. |
| Open Database Read Policy | `src/lib/supabase.ts` | 291 | Public `SELECT` RLS policies allowed direct `anonKey` reads across tenants, including `mua_atelier_config`. | High | Fixed | Dropped all public `SELECT` policies so all data access passes exclusively through tenant-filtered server APIs. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependencies | `bun.lock` | `bun audit --prod` checked 197 production packages with 0 vulnerabilities. |
| Sessions & CSRF | `server.ts`, `functions/api/[[path]].ts` | Passwords hashed with `scrypt`/`pbkdf2` and verified with constant-time comparison; cookies use `HttpOnly; Secure; SameSite=None; Partitioned` on HTTPS with CSRF validation. |
| Frontend Safety | `src/` | Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.alert`, or `window.confirm` calls; inline confirmation added for promotion deletion. |
| Express & Edge Parity | `server.ts`, `functions/api/[[path]].ts` | All 44 API routes compile cleanly with matching auth, role, and tenant-isolation checks. |

## PoC Verification

### Service Role Key Forwarding Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized key forwarding & privilege escalation |
| Impact | High |
| Affected File | `server.ts:3916`, `functions/api/[[path]].ts:5941` |
| Test Scenario | A tenant `Owner` calls `POST /api/supabase/test` with `{"supabaseUrl": "https://attacker.example.com"}` expecting the server to forward `SUPABASE_SERVICE_ROLE_KEY`. |

#### How It Was Fixed
Restricted `/api/supabase/test`, `/push`, and `/pull` to `Super Admin` only and required that `SUPABASE_SERVICE_ROLE_KEY` is only ever sent to the server's configured `SUPABASE_URL`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated `Owner` sends `POST /api/supabase/test` with an external HTTPS URL | Enters route guard |
| 2 | `requireRole(['Super Admin'])` / `auth.user.role !== 'Super Admin'` rejects non-Super Admin | Returns HTTP `403` |
| 3 | Even for a `Super Admin` sending a non-matching URL, `isMatchingEnvUrl` evaluates `false` so `usingServiceRole` is `false` and `serviceKey` is never attached | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither tenant Owners nor mismatched URLs can ever cause `SUPABASE_SERVICE_ROLE_KEY` to leave the server toward an untrusted host.

### Cross-Tenant ID Overwrite & Public Booking Collision Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-tenant record overwrite |
| Impact | High |
| Affected File | `serverIntegrations.ts:1514`, `server.ts:2489`, `functions/api/[[path]].ts:1322` |
| Test Scenario | A public caller submits `POST /api/public/bookings` with an existing booking `id` belonging to another tenant, or a sync attempts to upsert a conflicting `id`. |

#### How It Was Fixed
Public booking and review endpoints ignore client-supplied IDs and generate unique server-side random IDs. `syncSupabaseTable` checks `tenant_id=neq.<tid>&id=in.(...)` before upserting and aborts on any cross-tenant collision.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Public booking arrives with a spoofed `booking.id` | Replaced by `booking-<timestamp>-<randomHex>` |
| 2 | Sync payload attempts to upsert an `id` already owned by another `tenant_id` | Pre-check query detects foreign row |
| 3 | Throws conflict error and aborts write before calling upsert | **Handled Safely** |

#### Conclusion
**Fix Verified** - Existing records belonging to one tenant cannot be overwritten or reassigned to another tenant.
