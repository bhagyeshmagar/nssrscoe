# NSS Website — JSPM RSCOE

> Created by **Bhagyesh Magar** for the love of the club.

A full-stack, production-grade web application for the **National Service Scheme (NSS)** club at JSPM Rajarshi Shahu College of Engineering (RSCOE). It operates as both a public-facing informational portal and a comprehensive administrative platform for managing volunteers, events, core teams, attendance, and academic year lifecycles.

> [!IMPORTANT]
> **Extensive Documentation Available:**
>
> - 📖 **[Developer Handbook](HANDBOOK.md)**: Detailed breakdown of the architecture, security posture, database schema, and workflows.
> - 🚀 **[Free Production Deployment Guide](DEPLOYMENT_FREE.md)**: ₹0/month setup using Cloudflare Pages, Render Free Web Service, Neon/Supabase PostgreSQL, and Cloudflare R2.

---

## 📑 Table of Contents

1. [Tech Stack](#-tech-stack)
2. [Architecture Overview](#-architecture-overview)
3. [Database Schema](#-database-schema)
4. [API Reference](#-api-reference)
5. [Local Development Setup](#-local-development-setup)
6. [Environment Variables Reference](#-environment-variables-reference)
7. [Database Setup (PostgreSQL)](#-database-setup-postgresql)
8. [Running & Testing](#-running--testing)
9. [Production Deployment](#-production-deployment)
10. [Project Structure](#-project-structure)
11. [Key Features & Design Decisions](#-key-features--design-decisions)
12. [Default Credentials](#-default-credentials)

---

## 🚀 Tech Stack

### Frontend (`client/`)

| Layer | Technology |
|---|---|
| Framework | React 19 + TypeScript |
| Build Tool | Vite 7 |
| Styling | Tailwind CSS 3 + Radix UI |
| Animations | Framer Motion + React Three Fiber (3D Hero) |
| State | Zustand 5 |
| Routing | React Router DOM v7 |
| HTTP Client | Axios |
| Charts | Recharts |
| Real-time | Socket.io-client |
| Excel Export | xlsx |
| Image Crop | react-cropper + cropperjs |
| Testing | Vitest + Playwright (E2E) |

### Backend (`server/`)

| Layer | Technology |
|---|---|
| Runtime | Node.js v20+ |
| Framework | Express 5 + TypeScript |
| Database | **PostgreSQL** (Neon / Supabase / Local) + In-memory preview fallback |
| ORM | Drizzle ORM (`drizzle-orm/pg-core`) |
| Auth | JWT (`jsonwebtoken`) + bcryptjs |
| Validation | Zod 4 |
| Email | Resend + Nodemailer (Gmail fallback) |
| File Uploads | Multer → Cloudflare R2 (`@aws-sdk/client-s3`) or local disk |
| Real-time | Socket.io |
| Background Jobs | node-cron |
| Security | Helmet + express-rate-limit |
| Scaling & Caching | Redis (`ioredis` + `rate-limit-redis`, optional) |
| Testing | Vitest + Supertest |

---

## 🏗️ Architecture Overview

*(Optimized for 10,000+ Concurrent Users)*

```mermaid
graph TD
    subgraph Client ["React Frontend (Vite, port 3000)"]
        UI[Admin / Volunteer / Public UI]
        Zustand[Zustand State Stores]
        ReactRouter[React Router v7]
        AxiosClient[Axios HTTP Client]
        SocketClient[Socket.io Client]

        UI --> Zustand
        UI --> ReactRouter
        ReactRouter --> AxiosClient
    end

    subgraph Server ["Express Backend (Horizontal Scaling Ready)"]
        Middleware["Helmet · CORS · Rate Limiter · JWT Guard"]
        Routes["19 Route Modules"]
        Controllers["Controllers (Request/Response)"]
        Services["Services (Business Logic)"]
        DrizzleORM["Drizzle ORM (pg-core)"]
        SocketServer["Socket.io Server"]
        CronJobs["node-cron Jobs"]
        EmailService["Email Service (Resend / Nodemailer)"]

        AxiosClient -- "REST / HTTP" --> Middleware
        Middleware --> Routes
        Routes --> Controllers
        Controllers --> Services
        Services --> DrizzleORM
        Services --> EmailService
        SocketClient <-- "WebSocket" --> SocketServer
        CronJobs --> Services
    end

    subgraph Shared State ["Redis Cache (Optional, port 6379)"]
        Redis[(Redis)]
        Middleware -. "Rate Limits" .-> Redis
        SocketServer -. "Pub/Sub Adapter" .-> Redis
    end

    subgraph Database ["PostgreSQL (port 5432)"]
        PG[(nss_rscoe / Neon)]
        DrizzleORM -- "node-postgres Pool" --> PG
    end

    subgraph Storage ["Cloudflare R2 / Local Disk"]
        Uploads["Cloudflare R2 Bucket / Local /uploads"]
        Services --> Uploads
    end
```

### Request Lifecycle

```
Browser → Axios → Express (Helmet → CORS → RateLimit) 
  → JWT Middleware (auth guard)
    → Router → Controller
      → Service (business logic + DB query via Drizzle)
        → PostgreSQL (or In-Memory Preview DB) → Response
```

---

## 🗄️ Database Schema

The database is built on **PostgreSQL** and managed by **Drizzle ORM** (`drizzle-orm/pg-core`). Enum values are enforced with `CHECK` constraints at the database level AND `as const` arrays at the TypeScript level for compile-time safety without `ALTER TYPE` migration locks.

### Tables Overview

| Table | Description |
|---|---|
| `admins` | Admin accounts with superadmin flag. Managed exclusively via seeder/backend. |
| `academic_years` | The central lifecycle entity. All NSS operations are scoped to an AY. |
| `activity_calendar` | Planned NSS activities for the year (Field Work, Health, Campus, National). |
| `volunteers` | Volunteer auth record. Scoped to an AY. Status: `regular` or `backup`. |
| `volunteer_profiles` | Extended volunteer profile (PRN, CGPA, caste, photo, etc.) — kept in a separate table from auth. |
| `core_team_roles` | Master reference of role definitions (seeded once). e.g., `department_coordinator`. |
| `core_team_assignments` | Per-AY assignment of volunteers (or external persons) to core team roles. |
| `special_camps` | Special NSS camps with a configurable `volunteer_cap`. |
| `special_camp_participants` | Snapshot participant records — frozen at finalization with `snap_*` columns. |
| `attendance_sessions` | An event/activity attendance session tied to an AY. |
| `attendance_records` | Individual volunteer attendance per session: `present`, `absent`, `late`. |
| `events` | NSS events (upcoming/past) shown on the public website. |
| `event_images` | Multiple images per event; one image is flagged as `is_master`. |
| `event_registrations` | Public registrations with approval workflow and auto-generated `visitor_pass_id`. |
| `gallery` | Media gallery with admin approval flow (`pending → approved/rejected`). |
| `site_settings` | Key-value table for runtime site configuration. |
| `audit_logs` | Append-only log of every critical admin action with JSON `details`. |
| `notifications` | Per-volunteer in-app notifications. |
| `meetings` | Core team meeting logs with attendance tracking. |
| `members` | Public-facing "About" page member records. |
| `innovative_ideas` | Stores ideas submitted by volunteers. |
| `achievements` | NSS unit achievements for public display. |
| `hod_contacts` | Department Head of Department (HOD) contact details. |

### Academic Year State Machine

An Academic Year flows through exactly these states in order:

```
[Created] → (Activate) → [Active / isCurrent=1] → (Lock) → [Locked / isLocked=1] → (Archive) → [Archived / isArchived=1]
```

- Only **one** AY can be `isCurrent=1` at a time (enforced by a partial unique index).
- Locking an AY **blocks** all volunteer, core team, and camp mutations.
- Archiving an AY makes it fully read-only and hides it from the active management UI.
- Superadmins can unlock and unarchive AYs.

---

## 📡 API Reference

The backend exposes **19 route modules** all mounted under `/api`. The pattern is AY-scoped for core data:

### Academic Year Routes (`/api/academic-years`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/academic-years` | List all academic years |
| `POST` | `/api/academic-years` | Create a new AY |
| `GET` | `/api/academic-years/:id/stats` | Aggregated stats for an AY |
| `PATCH` | `/api/academic-years/:id/activate` | Set AY as current |
| `PATCH` | `/api/academic-years/:id/lock` | Lock an AY |
| `PATCH` | `/api/academic-years/:id/archive` | Archive a locked AY |

### AY-Scoped Volunteers (`/api/academic-years/:ayId/volunteers`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | List volunteers with filters (dept, status, search, isActive) + pagination |
| `POST` | `/` | Create a new volunteer in this AY |
| `GET` | `/:id` | Get a single volunteer with profile |
| `PATCH` | `/:id` | Update volunteer details |
| `DELETE` | `/:id` | Remove volunteer from AY |

### AY-Scoped Core Team (`/api/academic-years/:ayId/core-team`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | List all core team assignments for this AY |
| `POST` | `/` | Assign a volunteer to a role |
| `DELETE` | `/:id` | Remove an assignment |

### AY-Scoped Attendance (`/api/academic-years/:ayId/attendance`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/sessions` | List attendance sessions |
| `POST` | `/sessions` | Create a session |
| `GET` | `/sessions/:id/records` | Get all records for a session |
| `PUT` | `/sessions/:id/records` | Bulk-upsert attendance records |

### Other Key Routes

| Route Prefix | Description |
|---|---|
| `/api/auth` | Login, logout, password change for admins |
| `/api/volunteers/me` | Volunteer self-service (profile, password, notifications) |
| `/api/events` | Public & admin event CRUD |
| `/api/registrations` | Public event registration + visitor pass |
| `/api/gallery` | Media gallery with approval flow |
| `/api/audit-logs` | Admin-only audit log viewer |
| `/api/special-camps/:campId` | Camp CRUD, participants, finalize |
| `/api/academic-years/:ayId/meetings` | Core team meeting logs |
| `/api/upload` | File upload via Multer |
| `/api/innovative-ideas` | Submission and retrieval of volunteer ideas |
| `/api/achievements` | Management of public NSS achievements |
| `/api/activity-calendar` | Planned activities timeline |
| `/api/core-team-dashboard` | Specialized data aggregation for the core team |
| `/api/hod-contacts` | HOD contact list |
| `/api/email` | Email logs and sending reports |
| `/api/notifications` | In-app notifications for volunteers |
| `/api/meetings` | Core team meeting management |

---

## 💻 Local Development Setup

### Prerequisites

| Requirement | Minimum Version | Notes |
|---|---|---|
| **Node.js** | v20.x | v20+ LTS recommended |
| **npm** | v10+ | Bundled with Node (uses npm workspaces) |
| **PostgreSQL** | 15+ *(optional)* | Leave `DATABASE_URL` blank to use the built-in in-memory DB |

---

## 🔐 Environment Variables Reference

### `server/.env`

```env
# ── Database (PostgreSQL — leave blank for in-memory preview DB) ──────────────
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nss_rscoe
# DB_SSL=false                        # Auto-detected for localhost vs cloud hosts
# DB_POOL_MAX=10

# ── App ───────────────────────────────────────────────────────────────────────
PORT=5000                             # Express server port (default 3000 if unset)
JWT_SECRET=your_very_long_secret_key  # Min 32 chars. Use a random string in production.
NODE_ENV=development
DEFAULT_SEED_PASSWORD=changeme

# ── Frontend URL & CORS ───────────────────────────────────────────────────────
CLIENT_URL=http://localhost:3000      # Used for Socket.IO CORS and email links
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5000

# ── Object Storage (Cloudflare R2 — optional in dev, uses local /uploads) ─────
# R2_ACCOUNT_ID=
# R2_ACCESS_KEY_ID=
# R2_SECRET_ACCESS_KEY=
# R2_BUCKET_NAME=nss-uploads
# R2_PUBLIC_URL=https://pub-xxxxxxxxxxxx.r2.dev

# ── Email (optional in dev — logs to console if omitted) ──────────────────────
# RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxx
# EMAIL_FROM=nssrscoe073@gmail.com
# GMAIL_USER=you@gmail.com
# GMAIL_APP_PASSWORD=xxxx xxxx xxxx
```

### `client/.env`

```env
VITE_API_URL=http://localhost:5000/api   # Omit for same-origin (/api) when served by Express
```

> ⚠️ Never commit `.env` files. Both are already listed in `.gitignore`.

---

## 🗄️ Database Setup (PostgreSQL)

### Option A — Zero-Config In-Memory Preview
Leave `DATABASE_URL` unset in `server/.env`. On startup, `server/src/db/index.ts` automatically runs the persistent in-memory database (`mockDb.ts`) with seeded admin accounts.

### Option B — Local PostgreSQL

1. Create the database in PostgreSQL (via `psql` or pgAdmin):
   ```sql
   CREATE DATABASE nss_rscoe;
   ```
2. Set `DATABASE_URL` in `server/.env` (e.g. `postgresql://postgres:postgres@localhost:5432/nss_rscoe`).
3. Install workspace dependencies and push the schema + seed data from the repo root:
   ```bash
   npm install
   npm run db:setup --workspace=server
   ```
   Or separately:
   ```bash
   npm run db:push --workspace=server
   npm run db:seed:all --workspace=server
   ```
4. Optionally browse your tables with Drizzle Studio:
   ```bash
   npm run db:studio --workspace=server
   ```

---

## ▶️ Running & Testing

### Development

**Single-port mode (from repo root):**
```bash
npm run dev                  # Builds client/dist if missing, runs server with Express serving UI + API
```

**Hot-reload split mode (two terminals):**
```bash
# Terminal 1 — Backend
npm run dev --workspace=server   # tsx watch src/index.ts → http://localhost:5000

# Terminal 2 — Frontend
npm run dev --workspace=client   # Vite dev server → http://localhost:3000
```

### Tests

```bash
npm run test --workspace=server             # Backend Vitest unit/API tests
npm run test --workspace=client -- --run    # Frontend Vitest unit tests
npm run test:e2e --workspace=client         # Playwright end-to-end tests
```

### Useful npm Scripts

| Command | Scope | Action |
|---|---|---|
| `npm run dev` | root | Ensure `client/dist` exists & run server |
| `npm run build` | root | Build both `client` and `server` |
| `npm run db:push --workspace=server` | `server/` | Push Drizzle schema to PostgreSQL |
| `npm run db:setup --workspace=server` | `server/` | Push schema (`--force`) and seed DB |
| `npm run db:seed:all --workspace=server` | `server/` | Seed admins, roles, settings, and `2025-26` AY |
| `npm run db:studio --workspace=server` | `server/` | Open Drizzle Studio visual DB browser |

---

## 🚀 Production Deployment

> [!TIP]
> **Deploying for ₹0/month?**
> Follow **[DEPLOYMENT_FREE.md](DEPLOYMENT_FREE.md)** for the full free-tier production guide using **Cloudflare Pages** (frontend), **Render Free Web Service** (backend via `render.yaml`), **Neon / Supabase** (PostgreSQL), and **Cloudflare R2** (object storage).

### Summary of Free Production Stack

| Layer | Provider | Free Tier |
|---|---|---|
| Frontend (React PWA) | Cloudflare Pages | Unlimited bandwidth, global edge |
| Backend API + Socket.IO | Render (`render.yaml`) | 750 hrs/month |
| PostgreSQL Database | Neon (or Supabase) | 1 GB / 500 MB free |
| Media Uploads (Images/PDFs) | Cloudflare R2 | 10 GB storage, ₹0 egress |
| Videos & Reels | YouTube / Instagram Embeds | ₹0 storage |

### Dockerized Local / Self-Hosted Deployment

```bash
docker compose up --build -d
```

See [docker-compose.yml](docker-compose.yml) (includes a `postgres:16-alpine` service and `app` container on port `3000`).

---

## 📁 Project Structure

```text
nssrscoe/
│
├── client/                          # React Frontend (Vite)
│   ├── e2e/                         # Playwright E2E test specs
│   ├── public/                      # Static assets (favicon, PWA icons)
│   └── src/
│       ├── components/
│       │   ├── admin/               # Admin dashboard tab components
│       │   │   ├── AcademicYearsTab.tsx
│       │   │   ├── AttendanceTab.tsx
│       │   │   ├── CoreTeamTab.tsx
│       │   │   ├── VolunteersTab.tsx
│       │   │   ├── EventsTab.tsx
│       │   │   ├── GalleryTab.tsx
│       │   │   ├── SpecialCampsTab.tsx
│       │   │   ├── RegistrationsTab.tsx
│       │   │   ├── AuditLogTab.tsx
│       │   │   └── Shared.tsx       # Shared admin UI components (CapBar, AYStatusBadge, etc.)
│       │   ├── common/              # Shared page-level components
│       │   └── ui/                  # Low-level primitives (Lightbox, VisitorPass, etc.)
│       ├── pages/                   # Top-level route pages
│       ├── services/
│       │   └── api.ts               # Axios API client & all typed service functions
│       └── stores/                  # Zustand state stores
│
├── server/                          # Node.js + Express Backend
│   ├── drizzle/                     # Auto-generated Drizzle migration SQL files
│   ├── uploads/                     # Multer file upload storage (gitignored)
│   └── src/
│       ├── db/
│       │   ├── index.ts             # Drizzle client initialization (PostgreSQL / mockDb fallback)
│       │   ├── mockDb.ts            # Persistent in-memory fallback DB
│       │   ├── pgErrors.ts          # PostgreSQL error-code helpers
│       │   └── schema.ts            # Complete DB schema — single source of truth
│       ├── controllers/             # Express request handlers (thin layer)
│       ├── services/                # Business logic & DB queries
│       │   ├── volunteerService.ts  # Complex volunteer queries with filtering/sorting
│       │   ├── academicYearService.ts # AY lifecycle + stats aggregation
│       │   ├── attendanceService.ts # Bulk attendance upsert + report generation
│       │   ├── coreTeamService.ts   # Role assignment with uniqueness enforcement
│       │   ├── specialCampService.ts # Camp management + participant snapshotting
│       │   ├── storageService.ts    # Cloudflare R2 S3-compatible object storage wrapper
│       │   ├── emailService.ts      # Resend/Nodemailer wrappers
│       │   ├── socketService.ts     # Socket.io initialization & room management
│       │   ├── cronService.ts       # Scheduled background jobs
│       │   └── auditService.ts      # Audit log writer
│       ├── routes/                  # Express router definitions (19 modules)
│       ├── middleware/
│       │   ├── auth.ts              # JWT verification middleware
│       │   ├── rateLimiter.ts       # express-rate-limit config
│       │   └── errorHandler.ts      # Centralized error handler
│       ├── lib/
│       │   ├── errors.ts            # Custom typed error classes
│       │   └── schemas/             # Zod validation schemas per domain
│       └── scripts/
│           └── seedAll.ts           # Master seed script
│
├── docker-compose.yml               # Container orchestration
└── .github/                         # CI/CD workflows
```

---

## ✨ Key Features & Design Decisions

### Academic Year Lifecycle

The entire platform is scoped to an **Academic Year (AY)**. This mirrors how NSS actually operates — each year has its own cohort of volunteers, core team, events, and camps. Data from previous years is preserved and read-only via the archive system.

### Volunteer Cap Enforcement

Each AY has a configurable `volunteerCap` (default: 100). Volunteers are either `regular` (counts toward cap) or `backup` (overflow list). The cap prevents over-enrollment and is enforced at the service layer.

### Participant Snapshotting for Special Camps

When a Special Camp is **finalized**, a point-in-time snapshot of each participant's profile is taken (stored in `snap_*` columns on `special_camp_participants`). This ensures that historical camp records remain accurate even if a volunteer's profile is later updated or deleted.

### RBAC (Role-Based Access Control)

Three tiers:

- **Superadmin** — Full access including AY locking/unlocking, admin management, and audit logs.
- **Admin (Core Team)** — Manages volunteers, events, attendance within the current AY.
- **Volunteer** — Self-service only (view own profile, update password, view notifications).

### Drizzle ORM on PostgreSQL

Schema tables are defined with `drizzle-orm/pg-core`. Enumerated columns use `VARCHAR` + `CHECK` constraints at the DB level, backed by `as const` TypeScript arrays for type safety and lock-free schema updates.

### Audit Logging

Every significant admin action (creating volunteers, locking AYs, approving registrations) is written to `audit_logs` with a JSON `details` payload containing before/after context. This is append-only and never deleted.

---

## 🔑 Default Credentials

After running `npm run db:seed:all --workspace=server`:

| Role | Username | Password |
|---|---|---|
| Superadmin | `bhagyeshgmagar007@gmail.com` | `DEFAULT_SEED_PASSWORD` (`changeme` by default) |
| Admin | `nsspo@email.com` | `DEFAULT_SEED_PASSWORD` (`changeme` by default) |
| Admin | `website@email.com` | `DEFAULT_SEED_PASSWORD` (`changeme` by default) |

> ⚠️ Change these credentials immediately after first login in any environment that is not purely local.
