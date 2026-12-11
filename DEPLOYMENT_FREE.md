# ₹0 Free Production Deployment Guide (Neon PostgreSQL + Neon Object Storage)

This architecture runs the NSS RSCOE web application at **₹0/month** with **no credit card required** and low latency across India:

| Layer | Provider (Free Tier) | Region | Free Allowance |
| --- | --- | --- | --- |
| **Frontend (React PWA)** | Cloudflare Pages | Global CDN (Mumbai, Pune, Delhi, Chennai edge) | Unlimited bandwidth & requests (no card required) |
| **Backend API + Socket.IO** | Render Free Web Service | Singapore | 750 hrs/month (auto-deploys from GitHub) |
| **PostgreSQL Database** | Neon Free *(or Supabase Mumbai)* | Singapore *(or Mumbai)* | **1 GB** PG storage (Neon) / 500 MB (Supabase) |
| **Images & PDFs** | Neon Object Storage *(or Cloudflare R2)* | Singapore *(APAC)* | **5 GB** Neon storage (no card) / **10 GB** R2 (card required) |
| **Videos & Reels** | YouTube & Instagram Direct Embed | Platform CDNs | **Unlimited / ₹0** (0 bytes stored) |

---

## Step 1: Create Your Free PostgreSQL Database (Neon)

1. Sign up at [neon.tech](https://neon.tech) and create a new project *(or run `neon init` + `neon deploy` in the project root)*.
2. Select **Region: AWS Asia Pacific (Singapore)** (`aws-ap-southeast-1`) for the lowest latency to Render Singapore and India.
3. Copy both connection strings:
   - **`DATABASE_URL`** (Pooled): `postgresql://user:pass@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
   - **`DATABASE_URL_UNPOOLED`** (Direct): `postgresql://user:pass@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require` (used by Drizzle Kit schema push)
   - *Alternative (lowest India DB latency):* Create a free project on [supabase.com](https://supabase.com) in **South Asia (Mumbai)** and copy its **Session Pooler** `DATABASE_URL` (`port 5432`). No code changes are required—only `DATABASE_URL` changes.

---

## Step 2: Set Up Object Storage (Neon Object Storage — No Card Required)

The `uploads` bucket declared in `neon.ts` is provisioned automatically when running `neon deploy`:

1. Provision Neon Postgres + Object Storage from the project root:
   - `neon init` (with `--services postgres,object-storage`) and `neon deploy`
   - This populates `.env.local` with `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION`.
2. Uploaded files are stored in the private `uploads` bucket and streamed by the backend via `/uploads/:filename` with immutable cache headers.
   - *Optional alternative (Cloudflare R2, 10 GB free):* If you prefer Cloudflare R2 and have a payment method on file, create an `nss-uploads` bucket in **R2 Object Storage**, enable its `r2.dev` public URL, and set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_PUBLIC_URL` on Render instead of `AWS_*`.

---

## Step 3: Deploy the Backend API on Render (Singapore)

1. Push this repository to GitHub.
2. Open [dashboard.render.com](https://dashboard.render.com) → **New** → **Blueprint** and connect your GitHub repository.
3. Render automatically detects `render.yaml` (`region: singapore`, `plan: free`, `healthCheckPath: /api/health`).
4. Fill in the prompted environment variables from your local `.env.local`:
   - `DATABASE_URL`: your Neon pooled connection string
   - `DATABASE_URL_UNPOOLED`: your Neon direct connection string
   - `DEFAULT_SEED_PASSWORD`: a strong initial password for the seeded admin accounts (change immediately after first login)
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`: from `.env.local` (`AWS_REGION=ap-southeast-1` and `NEON_STORAGE_BUCKET=uploads` are prefilled by `render.yaml`)
   - `ALLOWED_ORIGINS` and `CLIENT_URL`: temporarily set to a placeholder or update to your Cloudflare Pages URL right after Step 4 (e.g., `https://nss-rscoe.pages.dev`)
   - *(Optional)* `GMAIL_WEBHOOK_URL` and `GMAIL_WEBHOOK_SECRET` (Google Apps Script Web App on your Gmail account so emails send over HTTPS port `443`, since Render Free blocks outbound SMTP ports `25`/`465`/`587`; locally `GMAIL_USER` + `GMAIL_APP_PASSWORD` work directly)
5. Deploy! On startup, `start:prod` automatically pushes the PostgreSQL schema (`drizzle-kit push --force`), runs the idempotent seed script (`seedAll.ts`) to create initial admin accounts, roles, and the active academic year, and boots the server.
6. Verify deployment by opening `https://<your-render-service>.onrender.com/api/health` — it should return:
   ```json
   { "status": "ok", "database": "postgres", "storage": "neon", "uptime": 12 }
   ```

---

## Step 4: Deploy the Frontend PWA on Cloudflare Pages

1. In the Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select your repository and configure:
   - **Framework preset**: Vite
   - **Root directory**: `client`
   - **Build command**: `npm ci --prefix .. && npm run build`
   - **Build output directory**: `dist`
3. Under **Environment variables (Production)**, add:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Deploy. Cloudflare Pages will serve the SPA from Indian edge PoPs and use `client/public/_redirects` for client-side routes.
5. Copy your live `https://<project>.pages.dev` URL back into Render's `ALLOWED_ORIGINS` and `CLIENT_URL` environment variables so CORS and pass-email links match.

---

## Step 5: Keep the Free Backend Warm (Fast Response Times)

Render Free spins down web services after 15 minutes of inactivity (causing a 20–40 second cold start on the next request). To eliminate cold starts during active campus hours at ₹0:

1. Create a free monitor on [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com).
2. Schedule an HTTP `GET` request every **14 minutes** to:
   ```
   https://<your-render-service>.onrender.com/api/health
   ```
3. *(Optional)* Restrict the schedule to **07:00–23:00 IST** so your monthly usage stays well inside Render's 750 free hours.

---

## Local Development

- **Zero-config preview**: Leave `DATABASE_URL` and `R2_*` blank in `.env` — the server automatically uses its persistent in-memory database and local `/uploads` folder.
- **Local PostgreSQL**: Set `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nss_rscoe` in `.env`, then run:
  ```bash
  npm run db:setup --workspace=server
  npm run dev
  ```
