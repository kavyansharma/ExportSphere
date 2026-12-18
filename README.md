# ExportSphere — B2B Export Marketplace & Buyer Discovery Platform

ExportSphere is a full-stack web application designed to help Indian exporters (for example, makers of singing bowls, handmade home decor, decorative lamps, and handicrafts) manage buyer leads, publish a product catalogue, receive quotation requests from international buyers, and research global import demand.

The codebase is intentionally written in straightforward, readable TypeScript, React, and Node.js so it is easy to understand, debug, and extend.

---

## Tech Stack

| Layer | Technology | Why We Use It |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript, Vite | Fast single-page web app with type safety. |
| **Styling & UI** | Tailwind CSS v4, Lucide Icons, Recharts | Clean utility-first styling, icons, and responsive analytics charts. |
| **Backend** | Node.js (v24+), Express, TypeScript | Simple REST API that also serves the built React app on one port. |
| **Validation & Uploads** | Zod, Multer | Validates JSON request bodies and handles PDF/image uploads safely. |
| **Database** | SQLite (`node:sqlite`) or PostgreSQL (`pg`) | Works out of the box locally with SQLite; switches to PostgreSQL automatically if `DATABASE_URL` is set. |

---

## Project Structure

```text
ExportSphere/
├── client/                         # React + TypeScript frontend (Vite)
│   └── src/
│       ├── components/
│       │   ├── discovery/          # DiscoveryHistoryTab & SampleCatalogTab
│       │   ├── layout/             # Sidebar (Exporter), BuyerSidebar, Topbar
│       │   ├── leads/              # LeadFormModal & LeadDetailDrawer
│       │   └── ui/                 # Shared Badge, Modal, Pagination, Toast, States
│       ├── lib/
│       │   ├── api.ts              # Fetch wrapper (sends cookies & handles errors)
│       │   └── utils.ts            # Date/byte/location formatting, safe URLs, CSV export
│       ├── pages/
│       │   ├── auth/               # PortalLandingPage, LoginPage, RegisterPage
│       │   ├── buyer/              # BuyerDashboard, BuyerMarketplace, BuyerRfqs, BuyerProfile
│       │   └── *.tsx               # Exporter pages (Dashboard, Products, RFQs, Discovery, Trade, Leads, etc.)
│       ├── types/index.ts          # Shared frontend TypeScript interfaces
│       └── App.tsx                 # URL routing, session loading, and role guards
│
├── server/                         # Node.js + Express backend
│   ├── data/                       # Local SQLite DB & uploaded files (gitignored)
│   └── src/
│       ├── db/
│       │   ├── index.ts            # SQLite / PostgreSQL adapter (converts ? to $1 for Postgres)
│       │   ├── schema.ts           # Safe, ordered database migrations (001–005)
│       │   ├── seed.ts             # Synthetic demo catalog & sample CRM records
│       │   └── migrations/         # Standalone PostgreSQL SQL reference files
│       ├── middleware/
│       │   └── auth.middleware.ts  # attachUser, requireAuth, requireRole, rate limiting
│       ├── routes/                 # Express routers (auth, leads, products, marketplace, rfqs, discovery, trade, settings, etc.)
│       ├── services/               # Business logic (auth, emailVerifier, fileValidation, gemini, gmail, discoveryProviders, tradeIntel, aiMatching)
│       ├── utils/helpers.ts        # Small shared helpers (redactSecrets, createHttpError, parsePositiveId)
│       ├── app.ts                  # Express setup, security headers, route mounting, SPA fallback
│       ├── config.ts               # Reads .env variables (server-side only)
│       └── index.ts                # Starts DB migrations, cleanup timer, and HTTP server
│
├── scripts/dev.mjs                 # Runs frontend + backend dev servers together
├── .env.example                    # Template for environment variables
├── API_ACTIVATION_GUIDE.md         # Step-by-step guide to register and test all external API keys
└── package.json                    # Root npm scripts
```

---

## How the System Works

### 1. Two-Sided Portals & Authentication
- ExportSphere has two account roles: **`EXPORTER`** and **`BUYER`**, each with its own registration page, login page, profile table (`exporter_profiles` / `buyer_profiles`), and dashboard (`/exporter/*` vs `/buyer/*`).
- **Passwords** are never stored in plain text. `server/src/services/auth.service.ts` hashes each password with Node's built-in `scrypt` algorithm and a random 16-byte salt, and verifies with `crypto.timingSafeEqual`.
- **Sessions** use random opaque tokens sent to the browser inside an `HttpOnly; SameSite=Lax` cookie (`exportsphere_session`). The database only stores the **SHA-256 hash** of the token.
- On every request, `attachUser` checks the cookie and sets `req.user`. Protected routes use `requireRole('EXPORTER')` or `requireRole('BUYER')` to block unauthenticated (`401`) or wrong-role (`403`) access.

### 2. Multi-Tenant Data Isolation
- Every exporter's private CRM data (`leads`, `campaigns`, `outreach_emails`, `exporter_settings`, `discovery_searches`, `discovery_results`) is tagged with `owner_id` (and `products` with `exporter_id`).
- Every SQL query filters by the logged-in user's ID so one exporter can never read, edit, or delete another exporter's records.
- Registered `BUYER` accounts remain strictly private and are never returned in exporter live discovery searches.

### 3. Main Features
- **Exporter Portal:**
  - **Dashboard:** KPI cards and 5 Recharts visualizations (separating real vs sample metrics).
  - **Product Catalogue:** Create, edit, upload PNG/JPEG/WebP images & PDF catalogues, set optional HS codes (with optional Gemini **Suggest HS**), and publish to the marketplace.
  - **Buyer Inquiries (RFQs):** View quotation requests from buyers and respond with quotes/status updates.
  - **Buyer Discovery:** Three separate tabs:
    1. *Live Discovery* — Search real companies via Google Places API (New), score relevance with Gemini AI or the non-AI **Rule Preview**, optionally run a single-company Hunter.io **Find Email** lookup, and save references to Leads.
    2. *Search History* — Reopen or delete past searches (cached Google Places results expire after 24 hours).
    3. *Sample Catalog (Demo)* — Synthetic `.example` demo records kept strictly separate from live discovery.
  - **Trade Intelligence:** Country-wise official import demand by HS code (UN Comtrade API v1), official HS code table lookup, optional U.S. Census monthly trend, and optional Gemini summary.
  - **Lead Management, AI Classification, Email Verification, Email Outreach, Campaigns & Settings.**
- **Buyer Portal:**
  - **Dashboard, Marketplace** (browse published products only, filter, save favourites), **My RFQs** (submit & track quotation requests), and **Sourcing Profile**.

### 4. Database & Migrations
- By default, ExportSphere creates a local SQLite database at `server/data/exportbuyer.db` (WAL mode, foreign keys enabled).
- To use PostgreSQL instead, set `DATABASE_URL` in `.env`. `server/src/db/index.ts` automatically translates SQLite `?` placeholders into PostgreSQL `$1, $2, ...`.
- Schema changes are applied automatically at startup via `schema_migrations` (`001` through `005`) without wiping existing records.

### 5. External APIs & Honesty / Security Rules
- All API keys live **strictly in the server `.env` file** and are never exposed to `client/`.
- When a provider key is missing, the backend returns **HTTP 412** (or shows a clear "Not Configured" badge) — ExportSphere **never** fabricates buyer companies, emails, trade statistics, or fake Gmail sends.
- **Email Verification** checks RFC syntax, disposable domains, and live DNS MX records (labeled **`Domain MX Verified`**, since SMTP mailbox probing is not enabled). Reserved `.example` domains always report **`Unknown`**.
- **Google Maps Platform compliance:** Live results show Google Maps attribution, expire after **24 hours**, and clicking **Save Place Ref** stores **only** the `place_id` and your own search metadata (restricted fields like name/address/phone/website are loaded on demand via `GET /api/leads/:id/place-details` without being permanently saved).
- All sensitive and external endpoints are protected by combined **per-user and per-IP rate limits** (`combinedRateLimit`) and `AbortSignal.timeout`.

See [API_ACTIVATION_GUIDE.md](./API_ACTIVATION_GUIDE.md) for step-by-step instructions on obtaining and configuring keys for **Google Places**, **UN Comtrade**, **U.S. Census**, **Hunter.io**, and **Gemini**.

---

## Getting Started

### 1. Install dependencies
- **Windows (PowerShell):** *(Use `npm.cmd` on Windows PowerShell 5.1 if `npm.ps1` is blocked by execution policy.)*
  ```powershell
  npm.cmd run install:all
  ```
- **macOS / Linux:**
  ```bash
  npm run install:all
  ```

### 2. Optional: create `.env`
```powershell
Copy-Item .env.example .env
```
The app runs immediately without any API keys (using local SQLite, sample catalog, non-AI rule previews, draft outreach, and UN Comtrade's public preview when online). Add keys to `.env` when ready and restart the server.

### 3. Run in development mode
Starts the backend on `http://localhost:4000` and Vite frontend on `http://localhost:5173` (proxying `/api` to `4000`):
```powershell
npm.cmd run dev
```

### 4. Build and run production bundle
Express serves both `/api/*` and the built React app from `client/dist/` on `http://localhost:4000`:
```powershell
npm.cmd run build
node server/dist/index.js
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install dependencies for both `server/` and `client/`. |
| `npm run dev` | Run backend and frontend dev servers together. |
| `npm run build` | Type-check and build both `server/dist` and `client/dist`. |
| `npm run start` | Start the compiled backend server (`server/dist/index.js`). |
| `npm run typecheck --prefix server` | Run TypeScript type checking on the backend only. |
