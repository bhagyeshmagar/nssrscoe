# NSS RSCOE — Complete Developer Handbook

> **Version**: 3.0 | **Updated**: December 2026  
> This is the single authoritative reference for everyone who develops, maintains, or deploys the NSS JSPM RSCOE platform. It covers architecture, development history, bugs and fixes, and free-tier deployment (`DEPLOYMENT_FREE.md`).

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack and Architecture](#2-tech-stack-and-architecture)
3. [Full Directory Structure](#3-full-directory-structure)
4. [Database Schema](#4-database-schema)
5. [Security Architecture](#5-security-architecture)
6. [Authentication Flow](#6-authentication-flow)
7. [API Route Map](#7-api-route-map)
8. [Feature Development History](#8-feature-development-history)
9. [Bugs and Fixes](#9-bugs-and-fixes)
10. [Scalability for 10K Concurrent Users](#10-scalability-for-10k-concurrent-users)
11. [Local Development Setup](#11-local-development-setup)
12. [Free Production Deployment (Cloudflare + Render + Neon)](#12-free-production-deployment-cloudflare--render--neon)
13. [Docker Deployment (Local or Self-Hosted)](#13-docker-deployment-local-or-self-hosted)
14. [GitHub Actions CI](#14-github-actions-ci)
15. [Environment Variable Reference](#15-environment-variable-reference)
16. [npm Scripts Reference](#16-npm-scripts-reference)
17. [Deployment Troubleshooting](#17-deployment-troubleshooting)
18. [Developer Workflow Conventions](#18-developer-workflow-conventions)

---

## 1. Project Overview

The **NSS JSPM RSCOE** platform is a full-stack web application for managing the National Service Scheme unit at JSPM Rajarshi Shahu College of Engineering (RSCOE), Pune.

| Module | Description |
|---|---|
| **Public Site** | Home, About, Events, Gallery, Volunteering Experiences, Achievements, Innovative Ideas |
| **Volunteer Dashboard** | Self-service portal: profile, attendance, notifications, pass, event registration |
| **Admin Dashboard** | Volunteer management, events, core team, attendance, special camps, gallery, slider, meetings, audit logs |
| **Superadmin Controls** | Hard-delete volunteers, manage admins, unlock academic years, approve experiences |

---

## 2. Tech Stack and Architecture

### Architecture

Decoupled SPA (React) communicating with REST API (Express) backed by PostgreSQL (with an in-memory fallback for zero-config previews).

```
+--------------------------------------+
|         React SPA (Vite)             |  <- Port 3000 dev / Cloudflare Pages prod
|  React 19, TypeScript, TailwindCSS   |
|  Zustand (auth), React Query (data)  |
|  React Router v7, Axios              |
+--------------------------------------+
           |  REST + WebSocket
           v
+--------------------------------------+
|       Express Server (Node.js)       |  <- Port 5000 dev (or 3000 unified) / Render prod
|  TypeScript, Drizzle ORM (pg-core)   |
|  JWT, Multer + R2, Socket.IO         |
|  Helmet, HPP, Rate-Limit, Resend     |
+--------------------------------------+
           |
           v
+--------------------------------------+
|    PostgreSQL (Neon / Local PG)      |  <- Port 5432 (or mockDb.ts in-memory fallback)
+--------------------------------------+
```

### Key Libraries

| Side | Library | Purpose |
|---|---|---|
| Client | react-query | Server state caching and invalidation |
| Client | zustand | Auth token in localStorage |
| Client | axios | HTTP client with auth interceptor |
| Client | react-hot-toast | Toast notifications |
| Client | html2canvas | Volunteer pass PNG download |
| Client | framer-motion | Page transitions |
| Client | vite-plugin-pwa | Installable PWA |
| Server | drizzle-orm | Type-safe PostgreSQL ORM (`drizzle-orm/node-postgres`) |
| Server | @aws-sdk/client-s3 | Cloudflare R2 object storage uploads |
| Server | jsonwebtoken | JWT signing/verification |
| Server | bcrypt | Password hashing (rounds 10) |
| Server | multer | File upload handling |
| Server | helmet | HTTP security headers + CSP |
| Server | hpp | HTTP Parameter Pollution protection |
| Server | express-rate-limit | Rate limiting |
| Server | socket.io | Real-time notifications |
| Server | resend | Transactional email |
| Server | node-cron | Scheduled tasks |
| Server | zod | Request body validation |

---

## 3. Full Directory Structure

```
nssrscoe/
+-- .github/workflows/
|   +-- ci.yml                      <- CI pipeline (Postgres 16 + Vitest + Playwright)
+-- client/                         <- React SPA
|   +-- public/assets/              <- Logos, static images
|   +-- src/
|       +-- App.tsx                 <- Root, all routes
|       +-- main.tsx                <- Entry, QueryClient, ErrorBoundary
|       +-- components/
|       |   +-- admin/              <- Admin dashboard tabs
|       |   |   +-- Shared.tsx      <- useAYSelector hook
|       |   |   +-- volunteers/     <- Volunteer management UI
|       |   +-- volunteer/
|       |   |   +-- ProfileTab.tsx
|       |   +-- register/
|       |       +-- PassLookup.tsx  <- Public pass lookup
|       |       +-- PassCard.tsx    <- Printable pass card
|       +-- hooks/                  <- React Query hooks per domain
|       +-- services/
|       |   +-- api.ts              <- Re-exports all APIs and types
|       |   +-- core/http.ts        <- Axios + auth interceptor
|       |   +-- domains/            <- One file per domain
|       +-- stores/authStore.ts     <- Zustand auth state
|       +-- pages/                  <- Route-level components
+-- server/                         <- Express API
|   +-- src/
|       +-- index.ts                <- App entry, middleware, routes, SPA static fallback
|       +-- db/schema.ts            <- All PostgreSQL table definitions
|       +-- db/index.ts             <- Drizzle + pg Pool + mockDb fallback
|       +-- db/mockDb.ts            <- Persistent in-memory fallback DB
|       +-- routes/                 <- Route modules
|       +-- controllers/            <- Business logic
|       +-- services/               <- Multi-step service logic & R2 storageService
|       +-- middleware/auth.ts      <- JWT + role guards
|       +-- lib/errors.ts           <- Error classes
|       +-- scripts/               <- DB seed and migration
+-- Dockerfile                      <- Multi-stage workspace build
+-- docker-compose.yml              <- App + PostgreSQL 16
+-- render.yaml                     <- Render Free Web Service blueprint
+-- DEPLOYMENT_FREE.md              <- Free production deployment guide
+-- HANDBOOK.md
```

---

## 4. Database Schema

All tables defined in `server/src/db/schema.ts` using `drizzle-orm/pg-core`.

> [!IMPORTANT]
> Enum columns use `varchar` with PostgreSQL `CHECK` constraints in DB and TypeScript `as const` arrays at the app layer so enum additions never require `ALTER TYPE` locks.

| Table | Purpose |
|---|---|
| admins | Admin accounts. isSuperadmin bit for elevated access. |
| academic_years | AY records with isCurrent, isLocked, isArchived. Filtered unique index enforces one active AY. |
| volunteers | Auth + identity. Linked to AY. isActive, status (regular/backup). |
| volunteer_profiles | PII data split from auth: PRN, CGPA, caste, profilePhotoUrl, isExperienceApproved. |
| core_team_roles | Master role list (Principal, NSS-PO, Secretary). Seeded once. |
| core_team_assignments | Per-AY role assignments. |
| events | NSS events (upcoming/past). |
| event_registrations | Visitor registrations. visitorPassId, status (pending/approved/rejected). |
| attendance_sessions | Attendance session per event or standalone. |
| attendance_records | Per-volunteer attendance for a session. |
| special_camps | National camp records. |
| special_camp_participants | Finalized snapshot of camp participants. |
| activity_calendar | Monthly calendar entries per AY. |
| meetings | Meeting records with participants per AY. |
| notifications | In-app volunteer notifications. |
| gallery | Images/videos. |
| home_slider_images | Hero slider images. |
| site_settings | Key-value site configuration. |
| audit_logs | Immutable admin action trail. |
| achievements | NSS achievements. |
| innovative_ideas | Volunteer-submitted ideas. |
| hod_contacts | HOD contact info. |

### Standard Drizzle PostgreSQL Pagination

Always chain `.limit(N)` at the end of Drizzle queries (never MSSQL-specific `.top()`):

```typescript
const [row] = await db.select().from(volunteers).where(eq(volunteers.id, id)).limit(1);
```

---

## 5. Security Architecture

| Layer | Mechanism | Detail |
|---|---|---|
| Headers | helmet | CSP, HSTS, X-Content-Type-Options |
| CSP | Helmet directive | Blocks scripts outside self and Google Fonts |
| HPP | hpp middleware | Prevents HTTP Parameter Pollution via duplicate params |
| Rate Limiting | express-rate-limit | Global 3000/15min, Login 20/15min, Upload 50/5min |
| SQL Injection | Drizzle ORM | Parameterized queries everywhere |
| Passwords | bcrypt rounds 10 | Never stored plaintext. Re-verified for hard-delete |
| JWT | jsonwebtoken | Signed with JWT_SECRET min 32 chars |
| File Uploads | multer + timestamp rename | Original filenames never used for disk writes |
| CORS | cors middleware | Dev: all origins. Prod: ALLOWED_ORIGINS only |
| Proxy Trust | trust proxy 1 | Required behind Render/Cloudflare proxies for accurate IP rate limiting |

---

## 6. Authentication Flow

```
POST /api/auth/login
  -> bcrypt.compare(password, hash)
  -> jwt.sign({ id, username, role })
  -> returns { token, user }

Token stored in Zustand -> localStorage

Every Request:
  Axios interceptor adds: Authorization: Bearer <token>
  -> authenticateToken middleware verifies JWT
  -> requireAdmin/requireVolunteer re-queries DB
     to confirm account still exists and is active
```

### Roles

| Role | JWT Value | Access |
|---|---|---|
| Regular Admin | admin | Dashboard, content approval, volunteer management |
| Superadmin | superadmin | Admin + delete volunteers, manage admins, unlock AYs |
| Volunteer | volunteer | Self-service dashboard and profile |

> [!NOTE]
> requireAdmin always does a fresh DB query. A deactivated admin is blocked even with a valid JWT.

---

## 7. API Route Map

All routes prefixed with `/api`.

### AY-Scoped

```
/api/academic-years
/api/academic-years/:ayId/volunteers
/api/academic-years/:ayId/core-team
/api/academic-years/:ayId/attendance
/api/academic-years/:ayId/special-camps
/api/academic-years/:ayId/meetings
```

### Flat Routes

```
/api/auth                    Login for admin and volunteer
/api/admins                  Admin CRUD superadmin only
/api/audit-logs              View audit trail
/api/events                  Event CRUD
/api/registrations           Visitor registrations and pass lookup
/api/volunteers              /me /me/profile /me/password /public /experiences
/api/slider                  Slider image management
/api/gallery                 Gallery management
/api/achievements            Public achievements
/api/admin/achievements      Admin achievement CRUD
/api/innovative-ideas        Public ideas
/api/admin/innovative-ideas  Admin idea approval
/api/approvals               Pending approvals queue
/api/upload                  File uploads
/api/settings                Site settings
/api/email                   Email logs and stats
/api/hod-contacts            HOD contact management
/api/core-team-dashboard     Core team summary
/api/activity-calendar       Activity calendar
```

---

## 8. Feature Development History

### Phase 1 - Foundation

- Express + Drizzle ORM setup with TypeScript and PostgreSQL (`drizzle-orm/node-postgres`)
- JWT authentication for admin and volunteer roles
- Academic Year scoping: all data scoped by `academicYearId` so the platform can operate across multiple NSS years without collision
- Basic volunteer CRUD

### Phase 2 - Admin Dashboard

- Core Team Management: assign volunteers or external persons (Principal, NSS-PO) to per-AY roles
- Attendance Management: session-based with present/absent/late states
- Special Camps: camp management with participant finalization snapshot
- Event Registrations and Pass System: public registration, admin approval, email with visitorPassId, pass download at /register
- Approvals Dashboard: unified pending queue for events, gallery, ideas, slider
- Gallery and Slider with approval workflow

### Phase 3 - Volunteer Dashboard

- Self-Service Profile: PRN, CGPA, caste, photo. Data split from auth in separate volunteer_profiles table
- Volunteering Experience: volunteers write text, admins approve it for public display
- Innovative Ideas: submit and get approved for public display
- Real-time notifications via Socket.IO and daily meeting reminder cron
- Digital NSS Pass Card download as PNG

### Phase 4 - Optimizations

- React Query migration: all admin data fetching uses useQuery/useMutation with proper cache invalidation, eliminating manual hard-reloads
- Hard Delete with password gate: delete converted from soft-delete to hard DB delete with superadmin bcrypt re-verification
- AY dropdown default fix: defaults to isCurrent AY not oldest
- Pass Lookup crash fix: frontend restructured to match flat backend response

---

## 9. Bugs and Fixes

### Bug 1: Database Connection Timeout

**Symptom**: Server crashed with `TimeoutError: operation timed out` from tarn pool.

**Root Cause**: mssql pool not configured with min/max and timeout settings causing exhaustion.

**Fix**: Added explicit pool config in `server/src/db/index.ts`:

```typescript
{ pool: { min: 0, max: 10 }, options: { encrypt: true, connectTimeout: 30000 } }
```

---

### Bug 2: Core Team 409 Conflict Error

**Symptom**: Adding a Principal/NSS-PO to core team returned 409 even for new people.

**Root Cause**: Institution roles are unique per AY (isUniquePerAy). The uniqueness violation was an unhandled exception causing a 500 error instead of a clean 409.

**Fix**: Updated `coreTeamService.ts` to catch uniqueness violation and throw `ValidationError` with a descriptive message.

---

### Bug 3: Volunteer Image Upload No Preview

**Symptom**: Profile photo saved on server but no preview in UI.

**Root Cause**: `CoreTeamTab.tsx` was not reading the URL from the upload API response to update form state.

**Fix**: Added `onUploadSuccess` callback to update `displayPhotoUrl` with the URL returned by the server.

---

### Bug 4: Volunteer Activate/Deactivate Not Working

**Symptom**: Activate/Deactivate button clicks had no visible effect.

**Root Cause**: Handler not wired to API call. React Query cache not invalidated after mutation.

**Fix**: Added `handleToggleActive` in `AYVolunteersTab.tsx` calling `useToggleVolunteerActive`. Added `invalidateQueries({ queryKey: volunteerKeys.all })` in `onSuccess`.

---

### Bug 5: Volunteer Delete Converted to Hard Delete

**Symptom**: Delete only set `isActive = false`. Business requirement changed to real DB deletion.

**Fix**:

- `volunteerService.ts`: issue actual `DELETE` SQL statement instead of UPDATE.
- Added `bcrypt.compare` re-verification of superadmin password before deleting.
- `volunteerController.ts`: extract `password` from `req.body`.
- `AYVolunteersTab.tsx`: added confirmation dialog with password input field.

---

### Bug 6: Experience Approval Shows Pending After Admin Approves

**Symptom**: Volunteer dashboard still shows "Pending Admin Approval" after admin approves. Requires hard refresh.

**Root Cause 1 - Missing Field Mapping**: `ProfileTab.tsx` was not including `isExperienceApproved` when mapping the API response to state.

**Fix**: Added `isExperienceApproved: data.profile.isExperienceApproved ?? false` to the profile state mapping.

**Root Cause 2 - Cache Not Invalidated**: `AYVolunteersTab.tsx` called the approve API but did not invalidate the React Query cache.

**Fix**: Added `queryClient.invalidateQueries({ queryKey: volunteerKeys.all })` after successful approval.

---

### Bug 7: Pass Lookup Page Crash

**Error**: `TypeError: Cannot read properties of undefined (reading 'status')` in PassLookup.tsx line 93.

**Symptom**: Searching for a pass ID crashed the entire page.

**Root Cause**: Backend `getRegistrationByVisitorId` returns a FLAT object:

```json
{ "name": "...", "status": "approved", "eventTitle": "...", "visitorPassId": "..." }
```

Frontend `PassLookup.tsx` expected a NESTED structure:

```typescript
{ registration: EventRegistration; event: EventData }
```

So `lookupResult.registration.status` was `undefined.status` — crash.

**Fix**:

- Updated `PassLookup.tsx` state type to `any`.
- Changed all references from `lookupResult.registration.status` to `lookupResult.status`.
- Changed `lookupResult.event?.title` to `lookupResult.eventTitle`.
- Passed the flat object directly to `PassCard`.

---

### Bug 8: AY Dropdown Defaults to Wrong Year

**Symptom**: Admin dashboard AY dropdown always selected the oldest year.

**Root Cause**: `useAYSelector` in `Shared.tsx` used `years[0]` as default which is the oldest (lowest ID).

**Fix**: Changed default to `years.find(y => y.isCurrent)?.id` falling back to `years[0]`.

> [!NOTE]
> The property is `isCurrent` NOT `isActive`. An early fix accidentally used `isActive` causing a TypeScript error that was corrected.

---

### Bug 9: Approve/Reject Registration Does Not Update Sidebar Badge

**Symptom**: After approving/rejecting an event registration the pending count badge on the admin sidebar stays stale until hard refresh.

**Root Cause**: `useApproveRegistration` and `useRejectRegistration` only invalidated `registrationKeys.all` but not `['pendingApprovals']` which feeds the badge.

**Fix**: Added `queryClient.invalidateQueries({ queryKey: ['pendingApprovals'] })` to both mutations' `onSuccess` handlers in `useRegistrations.ts`.

---

## 10. Scalability for 10K Concurrent Users

The platform has been audited and optimized to handle 10,000+ concurrent users across 5 architectural phases. All code is present in the repository, but Phase 2 and Phase 3 features are gated behind environment variables so local development remains lightweight.

| Phase | What It Fixes | Infrastructure Required | Environment Variables |
|---|---|---|---|
| **Phase 1: Zero-Infra Code Fixes** | - Shrinks global body limit to 50kb (anti-DoS)<br>- Sets `UV_THREADPOOL_SIZE=16` to prevent `bcrypt` from starving async I/O<br>- Wraps multi-step DB inserts in transactions | None (Code only) | `UV_THREADPOOL_SIZE=16` |
| **Phase 2: Cloudflare R2 Uploads** | Prevents file loss on Render free container restarts. 10 GB free with 0 egress. | Cloudflare R2 | `R2_ACCOUNT_ID`<br>`R2_ACCESS_KEY_ID`<br>`R2_SECRET_ACCESS_KEY`<br>`R2_BUCKET_NAME`<br>`R2_PUBLIC_URL` |
| **Phase 3: Redis Shared State** | - Backs rate limiters with Redis (avoids per-instance limits bypassing protection)<br>- Backs Socket.IO with Redis Adapter (rooms work across instances) | Managed Redis | `REDIS_URL` |
| **Phase 4: DB Pool & Query Tuning** | - Caps DB connections via env var (default 10 for Neon/Supabase free poolers)<br>- Uses `uuidv7()` for visitor passes to completely eliminate collision retries<br>- Parallelizes cron job meeting fetching (fixes N+1 loop) | PostgreSQL Pooler | `DB_POOL_MAX` |
| **Phase 5: Admin Cache Tuning** | Forces critical admin data (volunteer list, pending approvals) to bypass `staleTime` and refetch on window focus to prevent multi-admin data corruption. | None (Code only) | None |

> [!TIP]
> **To activate cloud uploads or horizontal scaling**, populate the Cloudflare R2 and optional `REDIS_URL` environment variables. If omitted, the server gracefully falls back to local `/uploads` and single-process memory.

---

## 11. Local Development Setup

### Prerequisites

| Tool | Min Version | Notes |
|---|---|---|
| Node.js | v20 LTS | nodejs.org |
| npm | v10 | Bundled with Node (uses npm workspaces) |
| PostgreSQL | 15+ *(optional)* | Leave `DATABASE_URL` blank for built-in in-memory DB |
| Git | Any | For cloning |

### Step 1: Clone & Install Dependencies

```bash
git clone https://github.com/bhagyeshmagar/nssrscoe.git
cd nssrscoe
npm install
```

### Step 2: Configure Server (`server/.env`)

```env
NODE_ENV=development
PORT=5000
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nss_rscoe
JWT_SECRET=your_minimum_32_character_secret_here
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5000
CLIENT_URL=http://localhost:3000
DEFAULT_SEED_PASSWORD=changeme
```

> [!TIP]
> Generate a strong `JWT_SECRET` with:
> `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`
> *(If omitted in local preview mode, `server/src/index.ts` generates an ephemeral secret at boot.)*

### Step 3: Configure Client (`client/.env`)

```env
VITE_API_URL=http://localhost:5000/api
```

*(Omit `VITE_API_URL` if serving both frontend and API on the same origin via Express.)*

### Step 4: Database Setup

```sql
-- In PostgreSQL (skip if using zero-config in-memory DB)
CREATE DATABASE nss_rscoe;
```

```bash
npm run db:setup --workspace=server   # pushes Drizzle schema & seeds admins, roles, settings, and 2025-26 AY
```

Default credentials after seed (change immediately):

| Username | Role | Password |
|---|---|---|
| `bhagyeshgmagar007@gmail.com` | Superadmin | `DEFAULT_SEED_PASSWORD` (`changeme`) |
| `nsspo@email.com` | Admin | `DEFAULT_SEED_PASSWORD` (`changeme`) |
| `website@email.com` | Admin | `DEFAULT_SEED_PASSWORD` (`changeme`) |

### Step 5: Start Dev Servers

```bash
# Single-port mode (Express serves built client/dist + API)
npm run dev

# Or separate hot-reload terminals:
npm run dev --workspace=server   # http://localhost:5000
npm run dev --workspace=client   # http://localhost:3000
```

---

## 12. Free Production Deployment (Cloudflare + Render + Neon)

See **[DEPLOYMENT_FREE.md](DEPLOYMENT_FREE.md)** for the complete ₹0/month deployment walkthrough:

- **Frontend (React PWA):** Cloudflare Pages (`client/`, output `dist`, SPA routing via `client/public/_redirects`)
- **Backend API + Socket.IO:** Render Free Web Service via [render.yaml](render.yaml) (`healthCheckPath: /api/health`)
- **PostgreSQL:** Neon Free (Singapore) or Supabase (Mumbai)
- **Media Storage:** Cloudflare R2 (10 GB free, 0 egress) for images/PDFs; YouTube/Instagram embeds for videos

---

## 13. Docker Deployment (Local or Self-Hosted)

[docker-compose.yml](docker-compose.yml) runs PostgreSQL 16 + the unified workspace Node container on port `3000`:

```bash
docker compose up --build -d
```

---

## 14. GitHub Actions CI

File: [.github/workflows/ci.yml](.github/workflows/ci.yml)

Runs on pushes and pull requests to `main`:
- **Backend:** Spins up a `postgres:16` service, runs `npm run build --workspace=server` and `npm run test --workspace=server`.
- **Frontend:** Runs ESLint, Vitest unit tests, Vite build, and Playwright E2E tests.

---

## 15. Environment Variable Reference

### Server (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | Yes | `development` or `production` |
| `PORT` | Optional | Express port (defaults to `3000`; use `5000` for split Vite dev, `10000` on Render) |
| `DATABASE_URL` | Conditional | PostgreSQL connection string. Leave blank for persistent in-memory fallback DB. |
| `DB_SSL` | Optional | `true`/`require` or `false`/`disable` (auto-detected if omitted) |
| `DB_POOL_MAX` | Optional | Max pg pool connections (default `10`) |
| `JWT_SECRET` | Recommended | Min 32 chars (ephemeral secret generated if missing in preview) |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_PUBLIC_URL` | Optional | Cloudflare R2 storage (falls back to local `/uploads`) |
| `RESEND_API_KEY` / `EMAIL_FROM` | Optional | Resend email sending (or `GMAIL_USER` + `GMAIL_APP_PASSWORD`) |
| `ALLOWED_ORIGINS` | Prod | Comma-separated CORS origins |
| `CLIENT_URL` | Optional | Frontend base URL for Socket.IO CORS & email links |
| `DEFAULT_SEED_PASSWORD` | Optional | Initial password for seeded admin accounts (`changeme` default) |

### Client (`client/.env`)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Optional | Backend base URL (e.g. `http://localhost:5000/api`). Defaults to same-origin `/api`. |

---

## 16. npm Scripts Reference

### Root Workspace

| Command | Description |
|---|---|
| `npm run dev` | Build frontend if missing & start backend server |
| `npm run build` | Build both `client` and `server` |
| `npm run lint` | Run ESLint on `client` |

### Server (`--workspace=server`)

| Command | Description |
|---|---|
| `npm run dev` | Hot-reload dev server via `tsx watch` |
| `npm run start:prod` | Push Drizzle schema, seed DB, and start `dist/index.js` |
| `npm run db:push` | Sync Drizzle schema to PostgreSQL |
| `npm run db:setup` | Force-push schema and run `seedAll.ts` |
| `npm run db:seed` | Create default admins, roles, settings, and `2025-26` AY |
| `npm run db:studio` | Visual DB browser |
| `npm run test` | Vitest unit/API tests |

### Client (`--workspace=client`)

| Command | Description |
|---|---|
| `npm run dev` | Vite dev at `localhost:3000` |
| `npm run build` | TypeScript check + Vite bundle to `dist/` |
| `npm run preview` | Serve `dist/` locally |
| `npm run lint` | ESLint |

---

## 17. Deployment Troubleshooting

| Symptom | Likely Cause | Fix |
|---|---|---|
| Server falls back to in-memory DB unexpectedly | `DATABASE_URL` unset or invalid | Set `DATABASE_URL` in `server/.env` and verify PostgreSQL is running |
| TLS/SSL error on Neon/Supabase | Missing SSL config | `DB_SSL=true` or append `?sslmode=require` to `DATABASE_URL` |
| CORS error in browser | Wrong `ALLOWED_ORIGINS` or `VITE_API_URL` | Include your Cloudflare Pages / frontend origin in `ALLOWED_ORIGINS` |
| `db:push` fails database does not exist | Target DB not created yet | Run `CREATE DATABASE nss_rscoe;` in PostgreSQL |
| Uploaded files disappear on Render restart | Local `/uploads` used in prod | Configure Cloudflare R2 env vars (`R2_*`) |
| Render free tier cold start (20–40s) | Service slept after 15m inactivity | Ping `/api/health` every 14 minutes with UptimeRobot or cron-job.org |
| WebSocket/Socket.IO not working | Wrong `CLIENT_URL` or proxy WS config | Ensure `CLIENT_URL` matches frontend origin |

### View Logs

```bash
# Render
# Render Dashboard -> Web Service -> Logs

# Docker local
docker compose logs -f app
```

---

## 18. Developer Workflow Conventions

### Adding a New Feature (Full Stack)

1. **Schema** — add table or column in `server/src/db/schema.ts`
2. **Push** — `cd server && npm run db:push`
3. **Service** — business logic in `server/src/services/`
4. **Controller** — request handler in `server/src/controllers/`
5. **Route** — add in `server/src/routes/` and register in `server/src/index.ts`
6. **Client API** — typed Axios call in `client/src/services/domains/`
7. **React Query Hook** — `useQuery` or `useMutation` in `client/src/hooks/`
8. **Component** — build UI using the hook
9. **Invalidation** — after mutations call `queryClient.invalidateQueries()` for all affected keys

### React Query Cache Keys

| Resource | Key |
|---|---|
| Volunteers | `['volunteers', 'ay', ayId]` |
| Academic Years | `['academicYears']` |
| Pending Approvals | `['pendingApprovals']` |
| Registrations | `['registrations', eventId]` |
| Events | `['events']` |

Always invalidate ALL related keys after a mutation. Example: approving a registration should invalidate both `registrations` and `pendingApprovals`.

### Background Services

**Cron Job**: Runs daily at 8:00 AM when server starts. Finds meetings scheduled for tomorrow. Sends in-app Socket.IO notifications and Resend emails to all relevant volunteers.

**Socket.IO**: Initialized on the same port as the HTTP server (`5000` in split dev, `3000` default). No extra port needed. Delivers real-time notifications.

**PWA**: Configured via `vite-plugin-pwa`. Volunteers can install it on Android/iOS. Manifest name: `NSS Dashboard`.

### Audit Logging

All significant admin actions must call `logAudit()`:

```typescript
await logAudit({
  action: 'volunteer.hard_delete',
  entityType: 'volunteer',
  entityId: id,
  performedById: adminId,
  academicYearId: vol.academicYearId
}, tx);
```

---

*Last updated: September 2026. Maintained by Bhagyesh Magar and NSS RSCOE Development Team.*
