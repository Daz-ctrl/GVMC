# GVMC Vote Casting Portal (Educational Demonstration)

> **Educational Disclaimer:** This project is an educational demonstration using **fictional voter information** and **mock elections**. It is **not** an official Greater Visakhapatnam Municipal Corporation (GVMC) or government election service. Do not submit real government identity credentials or real biometric data.

## Overview

The **GVMC Vote Casting Portal** is a lightweight, responsive municipal voting demonstration built with HTML5, CSS3, Vanilla JavaScript, Node.js, Express.js, Prisma ORM, and PostgreSQL.

It supports two primary user roles:
1. **Voter** — Registers with synthetic details and local browser camera image-quality checks, receives a one-time cryptographically random 6-digit Personal Code, logs in via phone number and password, and casts a single anonymous mock vote per election.
2. **Administrator** — Signs in via a dedicated admin portal to monitor registration statistics, search/filter/sort/paginate demo accounts, inspect account details, update verification statuses, review audit logs, and export permitted registration records to Excel (`.xlsx`).

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Browser `MediaDevices` API (`getUserMedia`) + Canvas pixel quality analysis
- **Backend:** Node.js, Express.js, REST API
- **Database & ORM:** PostgreSQL + Prisma ORM (`@prisma/client`)
- **Security & Utilities:** `bcrypt`, `jsonwebtoken`, `helmet`, `express-rate-limit`, `cookie-parser`, custom double-submit CSRF protection, `nodemailer`, `exceljs`

## Project Structure

```text
gvmc-vote-portal/
├── frontend/
│   ├── index.html          # Initial Voter Login screen
│   ├── register.html       # Voter Registration + Camera Quality Check + Success Modal
│   ├── dashboard.html      # Voter Dashboard + Mock Ballot Voting
│   ├── admin.html          # Administrator Login & Dashboard
│   ├── css/
│   │   └── styles.css      # Responsive government-portal-inspired theme
│   ├── js/
│   │   ├── api.js          # Shared fetch wrapper, CSRF token & validation helpers
│   │   ├── login.js        # Voter login logic
│   │   ├── register.js     # Form validation, camera capture & image quality checks
│   │   ├── dashboard.js    # Voter dashboard, mock voting & personal code recovery
│   │   └── admin.js        # Admin table, sorting, filtering, audit logs & Excel export
│   └── assets/
│       └── emblem.jpg      # Portal header emblem asset
├── backend/
│   ├── server.js           # Express application entrypoint
│   ├── config/
│   │   ├── env.js          # Environment configuration
│   │   └── prisma.js       # Singleton PrismaClient
│   ├── middleware/
│   │   ├── authMiddleware.js       # JWT HttpOnly cookie & RBAC guards
│   │   ├── csrfMiddleware.js       # Double-submit CSRF verification
│   │   ├── rateLimitMiddleware.js  # Route-level rate limiting
│   │   └── validationMiddleware.js # Input validation & sanitization
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── voterController.js
│   │   └── adminController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── voterRoutes.js
│   │   └── adminRoutes.js
│   ├── services/
│   │   ├── cryptoService.js # bcrypt, random 6-digit code, HMAC, AES-256-GCM token
│   │   ├── emailService.js  # Nodemailer SMTP / demo JSON transport
│   │   ├── excelService.js  # ExcelJS .xlsx export builder
│   │   └── auditService.js  # Administrator audit logging
│   └── prisma/
│       ├── schema.prisma   # PostgreSQL schema
│       ├── seed.js         # Seed admin, mock election & sample demo voters
│       └── migrations/     # Prisma SQL migrations
├── tests/
│   └── e2e.test.js         # End-to-end integration test suite
├── .env.example
├── package.json
└── README.md
```

## Installation & Setup

### 1. Prerequisites
- **Node.js** 18+ (tested on Node v24)
- **PostgreSQL** 14+ (local installation, Docker, or hosted PostgreSQL)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and update `DATABASE_URL` and secrets:
```bash
cp .env.example .env
```
Key variables in `.env`:
- `DATABASE_URL`: PostgreSQL connection string, e.g.:
  `postgresql://postgres:your_password@localhost:5432/gvmc_vote_portal?schema=public`
- `JWT_SECRET`, `CMFS_HMAC_SECRET`, `TOKEN_ENCRYPTION_KEY`: Strong random secrets (minimum 32 characters).
- `SMTP_*`: Optional SMTP credentials for Nodemailer. When omitted in development, the app uses Nodemailer's local JSON transport so registration email tests succeed without external SMTP credentials.

### 4. Database Migration & Seeding Instructions
Generate the Prisma client and apply migrations to your PostgreSQL database:
```bash
# Generate Prisma Client
npm run prisma:generate

# Apply existing migrations to PostgreSQL (recommended for setup/CI)
npm run prisma:deploy

# OR create/apply a new migration during schema development
npm run prisma:migrate

# Seed default administrator, active mock election, and sample fictional voters
npm run prisma:seed
```

### 5. Run the Application
```bash
# Quickstart with built-in local PostgreSQL (if PostgreSQL is not installed globally)
npm run dev:local

# Or with an external PostgreSQL configured in .env:
npm start

# Or development mode with auto-reload
npm run dev
```
Open `http://localhost:4000` in your browser.

> **Note on Camera Access:** Browsers allow `navigator.mediaDevices.getUserMedia()` on `http://localhost` and `https://` origins.

## Deploying to Vercel + Supabase (PostgreSQL & Storage)

This repository is preconfigured for zero-local-cache serverless deployment on **Vercel** backed by **Supabase PostgreSQL** and **Supabase Storage**:

1. **Get Supabase Credentials:** In your [Supabase](https://supabase.com) project:
   - Click **Connect** → **ORMs / Transaction Pooler** (port `6543`, IPv4 compatible with Vercel) → copy the `postgresql://...` URI and replace `[YOUR-PASSWORD]` with your database password → set as `DATABASE_URL`
   - *(Optional)* Copy the **Session Pooler** URI (port `5432`) → set as `DIRECT_URL` (auto-derived if omitted)
   - Under **Project Settings → API Keys**, copy your **Project URL** (`SUPABASE_URL`) and **Secret key** (`SUPABASE_SECRET_KEY`, `sb_secret_...`)
2. **Import into Vercel:** Connect your Git repository in Vercel. [vercel.json](vercel.json) automatically configures:
   - Static frontend hosting from `public/` (synced from `frontend/` during build)
   - Serverless Express backend via [api/index.js](api/index.js) for all `/api/*` routes
   - Build pipeline via [scripts/vercel-build.js](scripts/vercel-build.js) (`prisma generate` + `prisma migrate deploy` + initial seed)
3. **Configure Vercel Environment Variables** (Settings → Environment Variables):
   - `DATABASE_URL` (Supabase Transaction Pooler URL with your DB password)
   - `DIRECT_URL` (optional; Session Pooler port `5432`)
   - `SUPABASE_URL` (`https://<project_ref>.supabase.co`)
   - `SUPABASE_SECRET_KEY` (`sb_secret_...` — server-only!)
   - `JWT_SECRET` (random 32+ char secret)
   - `CMFS_HMAC_SECRET` & `TOKEN_ENCRYPTION_KEY` (optional; derived from `JWT_SECRET` if omitted)
   - `ADMIN_DEFAULT_USERNAME` & `ADMIN_DEFAULT_PASSWORD`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (optional, for real email delivery)
4. **Deploy:** Push or redeploy. All user registrations, mock votes, sessions (stateless signed `HttpOnly` JWT cookies), CSRF tokens, and audit logs persist in Supabase PostgreSQL, and compressed verification photos store privately in Supabase Storage (`face-verifications` bucket).

## Default Seeded Demo Accounts

| Role | Identifier | Password | Notes |
|---|---|---|---|
| **Administrator** | Username: `gvmc_admin` | `Admin@Gvmc2026!` | Configured in `.env` (`ADMIN_DEFAULT_*`) |
| **Sample Voter 1** | Phone: `9000010001` | `DemoUser@2026` | Demo Personal Code: `123456` |
| **Sample Voter 2** | Phone: `9000010002` | `DemoUser@2026` | Demo Personal Code: `123456` |

## Security & Privacy Highlights

- **No Plaintext Secrets:** Passwords and 6-digit Personal Codes are hashed with `bcrypt`. CMFS demo codes use HMAC-SHA256 for uniqueness checks and masked display (`CMFS-****Z9`).
- **One-Time Email Delivery:** Immediately after registration, the `"Send this to my email"` button uses a short-lived AES-256-GCM encrypted token and a database `personalCodeEmailSentAt` lock—never storing the plaintext personal code in PostgreSQL.
- **Privacy-Conscious Camera Checks:** Brightness, sharpness (Laplacian variance), and face centering/visibility checks execute locally in the browser canvas. With user consent, a compressed JPEG preview is stored privately in Supabase Storage (`face-verifications` bucket), accessible only via short-lived signed URLs in audit-logged Admin Details and never exported in CSV/Excel files.
- **Ballot Secrecy:** `MockVote` records `(userId, electionId, receiptCode)` to enforce one vote per account per election without storing the selected option on the user's vote record.
- **Access Control & Hardening:** `HttpOnly` JWT cookies, double-submit CSRF tokens (`X-CSRF-Token`), `helmet` CSP headers, route-level `express-rate-limit`, and Prisma parameterized queries.
- **Audit Logging:** Administrator sign-ins, account detail views, status updates, and Excel exports are logged in `AuditLog`.

## Running End-to-End Tests

The test suite spins up an ephemeral PostgreSQL instance via `embedded-postgres`, runs Prisma migrations and seeding, starts the Express server, and verifies registration, email delivery, login, mock voting, RBAC, admin filtering/sorting/auditing, and `.xlsx` export:

```bash
npm run test:e2e
```
