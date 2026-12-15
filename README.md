# TRIOVAULT — High-Performance Private Cloud Storage Platform

TRIOVAULT is a private cloud storage platform built exclusively for **three authorized members** (1 Owner + 2 Friends). It combines a Next.js App Router frontend, an Express.js + Prisma + PostgreSQL backend, Argon2id session authentication, and Cloudflare R2 private object storage with short-lived presigned URLs.

---

## Architecture Overview

- **Frontend (`apps/web`)**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons.
- **Backend (`apps/api`)**: Node.js, Express.js, TypeScript, Prisma ORM, PostgreSQL, Zod, Helmet, Argon2id, Sharp (thumbnails), Archiver (ZIP streaming).
- **Object Storage**: Cloudflare R2 (S3-compatible private bucket) with direct browser-to-R2 presigned PUT/Multipart uploads and presigned GET downloads/previews.
- **No Supabase / No Firebase**: 100% self-controlled PostgreSQL + Express + Cloudflare R2 stack.

---

## Local Setup Instructions

### 1. Prerequisites
- Node.js 20+
- PostgreSQL 15+ (local or managed)
- Cloudflare R2 bucket + API token (optional for initial metadata testing; required for live binary uploads/previews)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy the example files:
```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```
Update `apps/api/.env` with your PostgreSQL `DATABASE_URL`, a 64-char `SESSION_SECRET`, and your Cloudflare R2 credentials.

### 4. Initialize Database & Prisma
```bash
npm run prisma:generate
npm --workspace=apps/api run prisma:migrate:dev -- --name init
```

### 5. Run Development Servers
```bash
npm run dev
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api/health`

On first visit to `http://localhost:3000/login`, you will see the **Owner Setup** screen to create Member 1 (Owner). Afterwards, public registration is permanently disabled and only the Owner can invite up to 2 friends from `/members`.

---

## Production Deployment

### 1. Cloudflare R2 Setup
1. Create a private R2 bucket (e.g., `triovault-private`).
2. Generate an R2 API token with **Object Read & Write** permissions scoped to that bucket.
3. Configure **CORS** on the R2 bucket so the browser can upload/download directly via presigned URLs:
```json
[
  {
    "AllowedOrigins": ["https://your-triovault-domain.vercel.app"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### 2. Managed PostgreSQL (Neon / RDS / Render Postgres)
- Enable connection pooling (`?connection_limit=20&pool_timeout=10`).
- Run `npm --workspace=apps/api run prisma:migrate` during deployment.

### 3. Backend (Render / Railway / Fly.io)
- Build Command: `npm install && npm --workspace=apps/api run prisma:generate && npm --workspace=apps/api run build`
- Start Command: `npm --workspace=apps/api run start`
- Set `NODE_ENV=production`, `FRONTEND_URL`, `COOKIE_DOMAIN`, `DATABASE_URL`, `SESSION_SECRET`, and all `R2_*` variables.

### 4. Frontend (Vercel)
- Root Directory: `apps/web`
- Set `NEXT_PUBLIC_API_URL=https://your-api-domain.onrender.com/api`

---

## Backup & Restoration Strategy

Database backups and Cloudflare R2 object backups are handled separately:

1. **PostgreSQL Automated Backups**:
   - Schedule daily `pg_dump` snapshots (or managed provider PITR):
     ```bash
     pg_dump "$DIRECT_URL" --format=custom --no-owner --file="triovault_$(date +%F).dump"
     ```
   - Restore command:
     ```bash
     pg_restore --dbname="$DIRECT_URL" --clean --if-exists triovault_YYYY-MM-DD.dump
     ```
2. **Cloudflare R2 Object Backups**:
   - Use `rclone sync` to mirror `triovault-private` to a secondary cold storage bucket (e.g., Backblaze B2 or AWS S3 Glacier):
     ```bash
     rclone sync r2:triovault-private b2:triovault-backup --fast-list
     ```
3. **Trash Retention Policy**:
   - Soft-deleted files/folders remain in Trash for `TRASH_RETENTION_DAYS` (default 30 days) before permanent R2 + DB deletion.

---

## Performance Targets & Monitoring

- **API Latency**: P95 < 150ms (monitored via `Server-Timing` header and `/settings` live telemetry).
- **Database Queries**: Indexed queries on `files`, `folders`, `sessions`, and `activity_logs`; slow queries > 100ms logged automatically.
- **Core Web Vitals**: Target LCP < 1.8s, INP < 100ms, CLS < 0.05 (evaluate with Chrome Lighthouse in production build).
