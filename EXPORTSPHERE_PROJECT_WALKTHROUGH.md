# ExportSphere — Complete Project Walkthrough & Presentation Guide

Welcome! This guide explains the **entire ExportSphere project** from start to finish in plain, student-friendly English so you can understand every part of the code, run it confidently, demonstrate it live, and answer faculty viva questions without memorizing jargon.

---

## 1. What ExportSphere Is & What Problem It Solves

**The real-world problem:**  
Small and medium Indian exporters (for example, artisans selling singing bowls, handmade home decor, decorative lamps, and handicrafts) usually face three daily headaches:
1. **No structured buyer pipeline:** They track leads in messy Excel sheets and forget who they emailed or which emails are valid.
2. **Hard to discover real international buyers & demand:** Paid B2B trade databases are expensive, and many free tools return fake or outdated contacts.
3. **Disconnected marketplace & inquiries:** Sending product photos, PDF catalogues, and quotation replies (RFQs — *Request for Quotation*) back and forth over WhatsApp and email gets chaotic.

**What ExportSphere does:**  
ExportSphere is a **two-sided B2B export marketplace + exporter CRM + buyer discovery platform** built as a single full-stack web app:
- **Exporters** get a private workspace to manage their **Product Catalogue**, reply to **Buyer Inquiries (RFQs)**, manage **Leads**, verify emails, run **AI Classification**, compose **Outreach** drafts/campaigns, discover real businesses (**Buyer Discovery**), and inspect official global import demand (**Trade Intelligence**).
- **Buyers** get a clean sourcing portal to browse **only published** exporter products in the **Marketplace**, save **Favourites**, and submit **RFQs** directly to exporters.

**One design principle faculty love:**  
ExportSphere is strictly **honest about data**. It never fabricates real buyer companies, emails, phone numbers, trade statistics, or fake "email sent!" confirmations. When an external API key isn't configured, it returns HTTP `412 Precondition Failed` and explains what is missing. Sample demo records use reserved `.example` domains (RFC 2606) and are kept strictly separate.

---

## 2. Complete Project Architecture

ExportSphere follows a classic **3-tier client–server architecture**:

```text
+-------------------------------------------------------------------+
|  1. PRESENTATION LAYER (Browser)                                  |
|  React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide      |
|  - Dev mode:  http://localhost:5173 (Vite proxies /api -> 4000)   |
|  - Prod mode: Served directly by Express from client/dist/        |
+---------------------------------+---------------------------------+
                                  |  HTTP / JSON (fetch + HttpOnly cookie)
                                  v
+-------------------------------------------------------------------+
|  2. APPLICATION LAYER (Node.js + Express + TypeScript)            |
|  Port 4000  |  server/src/app.ts                                  |
|                                                                   |
|  Request Pipeline:                                                |
|  Security Headers -> CORS -> JSON Parser -> attachUser (cookie)   |
|  -> requireRole('EXPORTER' | 'BUYER') -> combinedRateLimit        |
|  -> Express Route (Zod validation) -> Service -> DB / External API|
+-----------------+-------------------------------+-----------------+
                  |                               |
                  v                               v
+---------------------------------+   +-----------------------------+
|  3. DATA LAYER                  |   |  EXTERNAL APIs (optional)   |
|  SQLite (default local file)    |   |  - Google Places API (New)  |
|  OR PostgreSQL (DATABASE_URL)   |   |  - Hunter.io API v2         |
|  + server/data/uploads/ (files) |   |  - Google Gemini AI         |
+---------------------------------+   |  - UN Comtrade API v1       |
                                      |  - U.S. Census Trade API    |
                                      |  - Gmail API (OAuth2)       |
                                      +-----------------------------+
```

**Why this architecture is clean to explain:**
- In **development**, Vite (`5173`) gives instant hot reload and forwards `/api/*` calls to Express (`4000`).
- In **production**, Express serves **both** the REST API (`/api/*`) and the compiled React bundle (`client/dist/index.html` + hashed `/assets/*`) from **one server on port 4000**.

---

## 3. Frontend Folder Structure & Important React Components

All frontend code lives inside `client/src/`:

```text
client/src/
├── main.tsx                        # React entry point (mounts <App /> into index.html)
├── App.tsx                         # Top-level router, session loader, and role guards
├── index.css                       # Tailwind CSS v4 import & base styles
├── lib/
│   ├── api.ts                      # Small fetch wrapper (cookies, JSON, ApiError, 401 handler)
│   └── utils.ts                    # Helpers: formatDate, formatBytes, safeHttpUrl, CSV export
├── types/
│   └── index.ts                    # Shared TypeScript interfaces (Lead, Product, Rfq, etc.)
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx             # Dark navy Exporter navigation sidebar
│   │   ├── BuyerSidebar.tsx        # Dark navy Buyer navigation sidebar
│   │   └── Topbar.tsx              # Sticky top bar with page title, search, and Add Lead button
│   ├── discovery/
│   │   ├── DiscoveryHistoryTab.tsx # Exporter's past live searches (shows 24h expiry badge)
│   │   └── SampleCatalogTab.tsx    # Segregated synthetic .example demo buyer catalog
│   ├── leads/
│   │   ├── LeadFormModal.tsx       # Create / Edit lead popup form
│   │   └── LeadDetailDrawer.tsx    # Slide-over lead details + on-demand Google Maps lookup
│   └── ui/
│       ├── Badge.tsx               # Status pills (including Domain MX Verified & ProvenanceBadge)
│       ├── Modal.tsx               # Reusable popup dialog
│       ├── ConfirmDialog.tsx       # "Are you sure?" delete confirmation
│       ├── Pagination.tsx          # Previous / Next table pagination
│       ├── KpiCard.tsx             # Dashboard metric card
│       ├── States.tsx              # LoadingState, EmptyState, ErrorState
│       ├── Toast.tsx               # Temporary notification popups
│       └── SampleDataBanner.tsx    # Yellow disclaimer banner on demo pages
└── pages/
    ├── auth/                       # PortalLandingPage, LoginPage, RegisterPage
    ├── buyer/                      # BuyerDashboardPage, BuyerMarketplacePage, BuyerRfqsPage, BuyerProfilePage
    └── *.tsx                       # Exporter pages: Dashboard, ExporterProducts, ExporterRfqs,
                                    # BuyerDiscovery, TradeIntelligence, LeadManagement,
                                    # AiClassification, EmailVerification, EmailOutreach,
                                    # Campaigns, ExporterProfile, Settings
```

### How the Frontend Talks to the Backend (`client/src/lib/api.ts`)
Instead of repeating `fetch(...)`, headers, and error checks in every page, all pages call `api.get`, `api.post`, `api.put`, `api.patch`, `api.delete`, or `api.upload`.

```ts
// client/src/lib/api.ts
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: HeadersInit = isFormData
    ? options.headers || {}
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(path, { ...options, headers, credentials: 'include' });
  ...
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(String(json.error || `Request failed (${res.status})`), res.status, ...);
  }
  return json as T;
}
```
- `credentials: 'include'` tells the browser to send the session cookie automatically.
- If a session expires mid-use (`401`), `unauthorizedHandler` logs the user out cleanly and redirects them to `/`.
- All URLs are **relative** (`/api/...`), so there are no hardcoded `localhost` URLs in the frontend.

### How Routing Works Without Heavy Libraries (`client/src/App.tsx`)
Instead of a huge routing framework, `App.tsx` tracks `window.location.pathname` with `useState`, uses `window.history.pushState` + `popstate` (so browser Back/Forward works), and parses URLs in a single `parseRoute()` function:
- `/`, `/login/exporter`, `/register/exporter`, `/login/buyer`, `/register/buyer` → `area: 'public'`
- `/exporter/*` → `area: 'exporter'`
- `/buyer/*` → `area: 'buyer'`

---

## 4. Backend Folder Structure & Express Routes

All backend code lives inside `server/src/`:

```text
server/src/
├── index.ts                        # Entry point: init DB, run migrations, seed, start Express
├── app.ts                          # Express app setup, security headers, middleware, route mounting
├── config.ts                       # Loads .env variables and exposes is*Configured() booleans
├── types.ts                        # TypeScript interfaces for database rows
├── utils/
│   └── helpers.ts                  # Shared helpers: createHttpError, redactSecrets, parsePositiveId
├── middleware/
│   └── auth.middleware.ts          # attachUser, requireAuth, requireRole, authRateLimit, combinedRateLimit
├── db/
│   ├── index.ts                    # SQLite & PostgreSQL adapter
│   ├── schema.ts                   # Automatic ordered migrations (001 through 005)
│   ├── seed.ts                     # Seeds synthetic sample data once
│   └── migrations/                 # Standalone PostgreSQL SQL files for reference
├── services/                       # Reusable business logic (kept separate from HTTP routes)
│   ├── auth.service.ts             # Password hashing (scrypt) & session token management
│   ├── emailVerifier.service.ts    # Regex syntax + disposable domain + DNS MX check
│   ├── fileValidation.service.ts   # Magic-bytes check for PDFs and PNG/JPEG/WebP images
│   ├── settings.helper.ts          # Read/write per-exporter key-value settings
│   ├── gemini.service.ts           # Lead classification & connection test via Gemini
│   ├── gmail.service.ts            # OAuth2 token refresh & real Gmail send
│   ├── discoveryProviders.service.ts # Google Places API (New), Hunter.io, 24h TTL purge
│   ├── tradeIntel.service.ts       # UN Comtrade v1, U.S. Census, 7-day cache, FIFO throttle
│   └── aiMatching.service.ts       # Gemini HS suggestions, product-to-buyer matching, trade summary
└── routes/                         # Express routers (HTTP layer)
    ├── auth.routes.ts              # /api/auth
    ├── dashboard.routes.ts         # /api/dashboard
    ├── products.routes.ts          # /api/exporter/products
    ├── rfqs.routes.ts              # /api/exporter/rfqs and /api/buyer/rfqs
    ├── marketplace.routes.ts       # /api/marketplace
    ├── discovery.routes.ts         # /api/discovery
    ├── trade.routes.ts             # /api/trade
    ├── leads.routes.ts             # /api/leads
    ├── classification.routes.ts    # /api/classification
    ├── verification.routes.ts      # /api/verification
    ├── outreach.routes.ts          # /api/outreach
    ├── campaigns.routes.ts         # /api/campaigns
    ├── exporter.routes.ts          # /api/exporter (profile)
    ├── buyer.routes.ts             # /api/buyer (dashboard & profile)
    └── settings.routes.ts          # /api/settings
```

### How Routes Are Mounted (`server/src/app.ts`)
```ts
// Public authentication endpoints
app.use('/api/auth', authRoutes);

// Exporter-only routes
const exporterOnly = requireRole('EXPORTER');
app.use('/api/dashboard', exporterOnly, dashboardRoutes);
app.use('/api/leads', exporterOnly, leadsRoutes);
app.use('/api/discovery', exporterOnly, discoveryRoutes);
app.use('/api/trade', exporterOnly, tradeRoutes);
app.use('/api/exporter/products', exporterOnly, productsRoutes);
app.use('/api/exporter/rfqs', exporterOnly, exporterRfqRoutes);
...

// Buyer-only routes
const buyerOnly = requireRole('BUYER');
app.use('/api/buyer/rfqs', buyerOnly, buyerRfqRoutes);
app.use('/api/buyer', buyerOnly, buyerRoutes);
```
At the very bottom of `app.ts`, a **global error handler** catches anything passed to `next(err)`, converts Multer file-size errors to `413`, runs `redactSecrets(message)` so no API key leaks into error text, and returns clean JSON `{ error, code }`.

---

## 5. How Registration and Login Work

- **Purpose:** Let users create separate Exporter or Buyer accounts, log in safely, stay logged in across page refreshes, and log out cleanly.
- **Important files:**
  - Frontend: `client/src/pages/auth/RegisterPage.tsx`, `LoginPage.tsx`, `PortalLandingPage.tsx`
  - Backend: `server/src/routes/auth.routes.ts`, `server/src/services/auth.service.ts`

### Password Hashing (`server/src/services/auth.service.ts`)
We **never** store plain-text passwords (and never use weak hashes like MD5/SHA-1). We use Node's built-in `scrypt` with a random 16-byte salt per user:

```ts
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}
```
When verifying a password during login, we compare the saved hash and the newly computed hash with `crypto.timingSafeEqual(expected, actual)` to prevent timing attacks.

### Registration Flow (`POST /api/auth/register`)
1. Protected by `authRateLimit(30, 15 * 60 * 1000)` (max 30 attempts per 15 min per IP).
2. Validates the JSON body using **Zod** (`registerSchema`).
3. Checks if the email already exists (`SELECT id FROM users WHERE LOWER(email) = ?`). If yes → `409 Conflict`.
4. Hashes the password with `hashPassword(d.password)`.
5. Inserts the row into `users` with `role` (`'EXPORTER'` or `'BUYER'`) and `is_active = 1`.
6. Inserts the matching profile row into **either** `exporter_profiles` (with `iec_code`, `gst_number`) **or** `buyer_profiles` (with `buyer_type`).
7. Calls `createSession()` to generate a random 32-byte token, saves its **SHA-256 hash** in `sessions`, and sends the raw token in an `HttpOnly; SameSite=Lax` cookie (`exportsphere_session`).

### Login Flow (`POST /api/auth/login`)
```ts
const userRow = await db.get<UserRow>('SELECT * FROM users WHERE LOWER(email) = ?', [email]);
const valid = userRow
  ? await verifyPassword(password, userRow.password_hash)
  : await verifyPassword(password, DUMMY_PASSWORD_HASH).then(() => false);
```
- **Notice `DUMMY_PASSWORD_HASH`:** Even when an email does not exist, we still run `scrypt` once so attackers cannot measure response time to discover registered emails!
- If `!userRow || !valid` → `401 Invalid email or password.`
- If `is_active !== 1` → `403 Account disabled.` (This also locks the legacy migration archive account.)
- If an Exporter tries logging in on the Buyer page (`expectedRole` mismatch) → `403 WRONG_ROLE_PORTAL` telling them to use the right portal.
- On success, creates a session row, sets the `HttpOnly` cookie, and returns `{ user, profile }`.

### Session Persistence & Logout
- On page refresh, `App.tsx` calls `GET /api/auth/me`. `attachUser` reads the cookie, hashes it with SHA-256, checks the `sessions` table joined with `users`, and confirms it isn't expired.
- On **Logout** (`POST /api/auth/logout`), the server deletes the row from `sessions` and clears the cookie (`Max-Age=0`).

---

## 6. How Buyer and Exporter Roles Are Separated

Role-Based Access Control (**RBAC**) is enforced on **both** layers:

1. **Backend (real security boundary) — `server/src/middleware/auth.middleware.ts`:**
   ```ts
   export function requireRole(...roles: UserRole[]) {
     return (req: Request, res: Response, next: NextFunction): void => {
       if (!req.user) {
         res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Authentication required...' });
         return;
       }
       if (!roles.includes(req.user.role)) {
         res.status(403).json({ code: 'FORBIDDEN_ROLE', error: `Access denied...` });
         return;
       }
       next();
     };
   }
   ```
   Even if a Buyer opens Postman or DevTools and sends `GET /api/leads`, `GET /api/trade/country-demand`, or `POST /api/exporter/products`, Express immediately returns **`403 Forbidden`**.

2. **Frontend (user experience) — `client/src/App.tsx`:**
   - Exporters see `<Sidebar />` and `/exporter/*` pages.
   - Buyers see `<BuyerSidebar />` and `/buyer/*` pages.
   - A `useEffect` in `App.tsx` automatically redirects an Exporter visiting `/buyer/*` back to `/exporter/dashboard` (and vice versa).

---

## 7. How the Database Stores Users, Products, Leads, and RFQs

- **Files:** `server/src/db/index.ts` (connection adapter) and `server/src/db/schema.ts` (migrations `001`–`005`).
- **Dual-database support:** Every SQL query in the codebase is written with `?` placeholders (SQLite style). If `DATABASE_URL` is set, `convertPlaceholdersToPg()` automatically rewrites `?` into `$1, $2, ...` for PostgreSQL while skipping quoted strings. Otherwise it uses Node's built-in `node:sqlite` at `server/data/exportbuyer.db` with `PRAGMA foreign_keys = ON`.
- **Safe migrations:** `schema_migrations` tracks applied versions (`001` to `005`) so existing data is never wiped when the server restarts.

### Core Tables & Relationships
```text
users (id PK, email UNIQUE, password_hash, full_name, role, is_active)
  ├── 1:1 ── exporter_profiles (user_id FK -> users.id)
  ├── 1:1 ── buyer_profiles    (user_id FK -> users.id)
  ├── 1:N ── sessions          (user_id FK -> users.id, token_hash, expires_at)
  ├── 1:N ── products          (exporter_id FK -> users.id, name, category, hs_code, price, moq, status)
  │            ├── 1:N ── product_images     (product_id FK -> products.id)
  │            └── 1:N ── product_favourites (buyer_id FK, product_id FK)
  ├── 1:N ── rfqs              (product_id FK, buyer_id FK, exporter_id FK, quantity, status, quoted_unit_price)
  ├── 1:N ── leads             (owner_id FK -> users.id, company_name, email, provenance, external_id, ...)
  ├── 1:N ── campaigns         (owner_id FK -> users.id)
  │            └── 1:N ── campaign_recipients (campaign_id FK, lead_id FK)
  ├── 1:N ── outreach_emails   (owner_id FK, lead_id FK, campaign_id FK)
  ├── 1:N ── exporter_settings (owner_id FK, key, value)
  └── 1:N ── discovery_searches (owner_id FK -> users.id)
               └── 1:N ── discovery_results (search_id FK, owner_id FK, expires_at, ai_score, ...)

Shared (non-tenant) tables:
  - discovery_catalog (18 synthetic .example demo buyers)
  - trade_intel_cache (cached official UN Comtrade & U.S. Census JSON responses)
  - schema_migrations (version history 001–005)
```

**Neat SQL detail in `leads` (Migration 004):**  
Real businesses from Google Places don't have emails, so `email` can be blank (`''`). A normal `UNIQUE(owner_id, email)` constraint would break if you saved two email-less leads! Instead we use a **partial unique index**:
```sql
CREATE UNIQUE INDEX idx_leads_owner_email_nonempty
  ON leads(owner_id, LOWER(email)) WHERE email != '';
CREATE UNIQUE INDEX idx_leads_owner_external
  ON leads(owner_id, external_source, external_id)
  WHERE external_source != '' AND external_id != '';
```
This prevents duplicate real emails and duplicate saved companies **while allowing multiple email-less leads**.

---

## 8. How Product Publishing Works

- **Purpose:** Let exporters build their catalogue privately as drafts, attach verified images/PDFs, and publish products when ready.
- **Important files:** `client/src/pages/ExporterProductsPage.tsx`, `server/src/routes/products.routes.ts`, `server/src/services/fileValidation.service.ts`

### Step-by-Step Flow
1. Exporter fills out the modal (name, category, optional `hs_code` with optional Gemini **Suggest HS**, description, price, currency, MOQ, availability).
2. `POST /api/exporter/products` validates with Zod and inserts with `exporter_id = req.user.id` and `status = 'draft'` (or chosen status):
   ```ts
   INSERT INTO products (
     exporter_id, name, category, hs_code, description, price, currency, moq, moq_unit,
     production_capacity, country_of_origin, availability, status, created_at, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
   ```
3. Exporter uploads up to 8 images (`POST /:id/images`) and/or a PDF catalogue (`POST /:id/catalogue`).
   - **Security check:** Multer restricts size and extension, AND `fileValidation.service.ts` reads the file's **magic bytes** (the first few raw bytes on disk — `%PDF-` for PDFs, `89 50 4E 47` for PNG, `FF D8 FF` for JPEG, `RIFF....WEBP` for WebP). If someone renames `virus.exe` to `catalog.pdf`, it is immediately rejected and deleted!
4. Clicking **Publish** calls `PATCH /api/exporter/products/:id/status` with `{ status: 'published' }`:
   ```ts
   UPDATE products SET status = ?, updated_at = ? WHERE id = ? AND exporter_id = ?
   ```
   Only `published` products appear in the Buyer Marketplace (`draft` and `archived` stay private).

---

## 9. How Buyers Discover Products & Submit RFQs

- **Purpose:** Let buyers browse published products, inspect the exporter's public profile, favourite items, and send quotation requests — then let the exporter respond.
- **Important files:**
  - Frontend: `client/src/pages/buyer/BuyerMarketplacePage.tsx`, `BuyerRfqsPage.tsx`, `client/src/pages/ExporterRfqsPage.tsx`
  - Backend: `server/src/routes/marketplace.routes.ts`, `server/src/routes/rfqs.routes.ts`

### Step-by-Step Flow
1. **Browse:** `GET /api/marketplace/products` (protected by `buyerOnly`) always starts with:
   ```ts
   const where = ["p.status = 'published'", 'u.is_active = 1'];
   ```
   It joins `products`, `users`, and `exporter_profiles`, so buyers see the exporter's company name, country, IEC code, and bio — never private CRM data or inactive accounts.
2. **Favourites:** Clicking the heart icon toggles a row in `product_favourites` keyed by `(buyer_id, product_id)`.
3. **Submit RFQ:** On a product card, the buyer fills quantity, destination country, preferred currency, delivery timeline, and message → `POST /api/buyer/rfqs`:
   - Re-checks that the product exists, is `published`, and its exporter `is_active = 1`.
   - Inserts into `rfqs` with `buyer_id = req.user.id`, `exporter_id = product.exporter_id`, and `status = 'Pending'`.
4. **Exporter responds:** The exporter opens **Buyer Inquiries** (`/exporter/rfqs`), sees only RFQs where `r.exporter_id = req.user.id`, and submits `POST /api/exporter/rfqs/:id/respond`:
   ```ts
   UPDATE rfqs
   SET status = ?, exporter_response = ?, quoted_unit_price = ?, quoted_currency = ?,
       responded_at = ?, updated_at = ?
   WHERE id = ? AND exporter_id = ?
   ```
5. The buyer refreshes **My RFQs** and sees the updated status (`Quoted` / `Responded` / `Declined`), quoted price, and message.

---

## 10. How AI Buyer Matching Works

- **Purpose:** Help exporters quickly rank which discovered companies are the best fit for one of their products, with a plain-English explanation.
- **Important files:** `server/src/services/aiMatching.service.ts`, `server/src/routes/discovery.routes.ts`, `client/src/pages/BuyerDiscoveryPage.tsx`

### Two Explicit Modes (`POST /api/discovery/match`)
1. **Gemini AI Mode (`mode: 'gemini'`):**
   - Checks `isGeminiConfigured()`. If `GEMINI_API_KEY` is missing → returns `412` (never fakes AI!).
   - Sends the exporter's selected product (name, category, HS code, MOQ, price) + up to 25 candidate companies to Gemini's `generateContent` endpoint with `responseMimeType: 'application/json'`.
   - Explicitly instructs Gemini: *"Base your score (0–100) and explanation strictly on the provided attributes. NEVER invent emails, phone numbers, or buyer names."*
   - Validates Gemini's JSON output with **Zod** (`matchScoreSchema`) before saving `ai_score`, `ai_explanation`, and `ai_provider = 'gemini'` into `discovery_results`.
   - Displayed with an **`AI Recommendation`** badge.
2. **Rule Preview Mode (`mode: 'rule-preview'`):**
   - Works **without** an API key!
   - `runRulePreviewMatch()` is a simple deterministic function: starts at `25`, adds points for keyword overlap between product and company/industry, B2B keywords (`wholesale`, `importer`, `distributor`, etc.), having a website/phone, and `OPERATIONAL` status (subtracts points if `CLOSED`).
   - Clearly labeled **`Rule Preview (Non-AI)`** so nobody mistakes it for real AI.

*(The same service also provides `POST /api/discovery/suggest-hs` for 2–6 digit HS code ideas and `POST /api/trade/summarize` for summarizing UN Comtrade tables.)*

---

## 11. How External APIs Are Integrated

All 5 Phase 3 APIs (plus Gmail) are kept strictly on the backend and read from `.env` via `server/src/config.ts`. See `API_ACTIVATION_GUIDE.md` for registration links and pricing.

| Provider | File | Auth Method | Key Safeguards |
| --- | --- | --- | --- |
| **Google Places API (New)** | `discoveryProviders.service.ts` | `X-Goog-Api-Key` header | Minimal `X-Goog-FieldMask`; 12s timeout; **24-hour TTL** auto-purged (`410 Gone` if expired); **Google Maps** attribution bar; **Save Place Ref** stores **only `place_id`** permanently (restricted fields like name/address/phone/website are fetched on demand via `GET /api/leads/:id/place-details` with `Cache-Control: no-store`). |
| **Hunter.io API v2** | `discoveryProviders.service.ts` | `X-API-KEY` header | Opt-in single-company click only (never bulk); 12s timeout; runs `verifyEmailAddress()` on any returned email and labels MX-passing results **`Domain MX Verified`** (never claims SMTP mailbox verification). |
| **Google Gemini AI** | `aiMatching.service.ts`, `gemini.service.ts` | `x-goog-api-key` header | 20s timeout; strict Zod validation on structured JSON outputs; `412` when unset. |
| **UN Comtrade API v1** | `tradeIntel.service.ts` | `Ocp-Apim-Subscription-Key` header *(or keyless 500-row public preview)* | 15s timeout; **concurrency-safe FIFO promise queue** (`throttleComtrade()`, 1.1s spacing for 1 req/sec limit); **7-day cache** in `trade_intel_cache` (30 days for `HS.json`); uses India code `partnerCode=699`; filters out World/breakdown rows to avoid double-counting. |
| **U.S. Census Trade API** | `tradeIntel.service.ts` | `key` query param | 12s timeout; `CTY_CODE=-` for total U.S. imports; handles `204 No Content`; 7-day cache; `412` when unset. |

### Protections Shared Across All Integrations
- **No secrets in frontend:** Zero API keys or auth headers in `client/src/` or `client/dist/`.
- **Error redaction:** `redactSecrets()` in `server/src/utils/helpers.ts` replaces any `?key=` or `?api_key=` with `[REDACTED]`.
- **Rate limiting:** `combinedRateLimit()` in `server/src/middleware/auth.middleware.ts` checks **both** per-user and per-IP counters (e.g., 30/hr user and 60/hr IP for `/live-search` and AI routes; 15–20/hr for `/settings/test-*`) and returns HTTP `429` with `Retry-After` and `X-RateLimit-*` headers.
- **Timeouts:** Every external `fetch()` call passes `AbortSignal.timeout(...)` (10–20 seconds) so a slow third-party server can never hang our backend.

---

## 12. How Multi-Tenant Security Works

"Multi-tenant" means many different exporters share one database, **yet each exporter only ever sees their own private data**.

**How ExportSphere guarantees this:**
1. **User ID comes from the server session, never from `req.body`:**  
   When creating a lead, product, or search, we use `req.user!.id` (set by `attachUser` from the verified DB session cookie) — never a `user_id` sent by the browser.
2. **Every tenant SQL query includes `owner_id = ?` (or `exporter_id = ?`):**
   ```ts
   // Example from discovery.routes.ts
   const search = await db.get<DiscoverySearchRow>(
     'SELECT * FROM discovery_searches WHERE id = ? AND owner_id = ?',
     [id, ownerId]
   );
   if (!search) {
     res.status(404).json({ error: 'Discovery search not found.' });
     return;
   }
   ```
   If Exporter B guesses Exporter A's lead ID or search ID, the query returns no row and the server responds **`404 Not Found`** (not `403`, so we don't even confirm that the ID exists!).
3. **Parameterized queries prevent SQL injection:**  
   User input is always passed as a `?` parameter array (`[email]`), never concatenated into a SQL string.
4. **Legacy data isolation:**  
   Pre-Phase-2 sample leads/campaigns were safely assigned to a disabled internal account (`legacy-migration@exportsphere.internal`, `is_active = 0`), so newly registered exporters start with a clean workspace and no existing data was lost.
5. **Safe HTML links & CSV export:**  
   `safeHttpUrl()` blocks `javascript:` URLs, and `exportLeadsToCsv()` prefixes cells starting with `=`, `+`, `-`, or `@` with `'` to block Excel formula injection.

---

## 13. How to Run the Project Locally

### Prerequisites
- **Node.js v22.5+ or v24+** (includes built-in `node:sqlite`, so no C++ compiler is needed on Windows).

### Steps (Windows PowerShell)
*(On Windows PowerShell 5.1, use `npm.cmd` instead of `npm` if PowerShell blocks `.ps1` scripts.)*

1. **Open the project folder & install dependencies (first time only):**
   ```powershell
   cd c:\Users\ssc\Desktop\ExportSphere
   npm.cmd run install:all
   ```
2. **Optional — create `.env` (works without any API keys too!):**
   ```powershell
   Copy-Item .env.example .env
   ```
   Add keys later by following `API_ACTIVATION_GUIDE.md`.
3. **Build both backend and frontend:**
   ```powershell
   npm.cmd run build
   ```
4. **Start the server:**
   ```powershell
   node server/dist/index.js
   ```
5. **Open in your browser:**  
   Go to **http://localhost:4000**

*(For active coding with hot reload, run `npm.cmd run dev` instead and open http://localhost:5173.)*

---

## 14. How to Demonstrate the Application (5–7 Minute Viva Script)

Use **two browser windows** (one normal window for the **Exporter**, one Incognito/Private window for the **Buyer** so their session cookies stay separate!).

### Step 1 — Portal Landing & Role Separation (45 sec)
- Open `http://localhost:4000` and show the ExportSphere landing page with separate **Exporter** and **Buyer** portals.
- Briefly mention: *"Even though both share one backend, they have separate profile tables, separate dashboards, and strict `requireRole` middleware."*

### Step 2 — Exporter Login & Product Publishing (1.5 min)
- In the **normal window**, sign in to the **Exporter** portal.
- Point out the **Dashboard** KPIs and charts (note that sample demo metrics and real metrics are separated).
- Open **Product Catalogue** (`/exporter/products`), click **Add New Product**, create a product (e.g., *Hand-Hammered Brass Singing Bowl*, optional HS code `830610`), upload a sample image/PDF if handy, and click **Publish**.
- Mention: *"Uploaded files are checked by magic bytes, not just filename extension, and drafts stay hidden from buyers until published."*

### Step 3 — Buyer Marketplace & RFQ Submission (1.5 min)
- Switch to the **Incognito window** and sign in to the **Buyer** portal.
- Open **Marketplace** (`/buyer/marketplace`). Show that the newly published product appears with the exporter's company profile. Click the heart icon to save a favourite.
- Click **Request Quote (RFQ)**, enter quantity, destination country, currency, timeline, and message, and submit.
- *(Optional quick security proof:)* Try navigating to `http://localhost:4000/exporter/leads` — show that the Buyer is immediately redirected back to `/buyer/dashboard`.

### Step 4 — Exporter Responds to RFQ (45 sec)
- Switch back to the **Exporter window** → open **Buyer Inquiries** (`/exporter/rfqs`).
- Open the incoming RFQ, enter a quoted unit price and response message, set status to **Quoted**, and submit.
- Flip briefly to the Buyer window → **My RFQs** to show the updated quote.

### Step 5 — Buyer Discovery, AI Matching & Trade Intelligence (1.5 min)
- Open **Buyer Discovery** (`/exporter/discovery`).
  - Show the **Live Discovery** tab (if `GOOGLE_PLACES_API_KEY` is configured, run a search like *singing bowls* in *Houston, Texas*; if not configured yet, point out the honest banner and explain that ExportSphere never fabricates buyers and uses `place_id`-only retention + 24h TTL per Google Maps Platform terms).
  - Switch to **Sample Catalog (Demo)** to show the segregated synthetic `.example` buyers, filter by *Texas / Houston*, and import one into **Lead Management**.
- Open **Trade Intelligence** (`/exporter/trade`), pick `830610` (*Bells & gongs*), and explain that it queries official UN Comtrade v1 statistics (and caches responses for 7 days).

### Step 6 — Settings, Email Verification & Security Wrap-Up (45 sec)
- Open **Email Verification** → mention **`Domain MX Verified`** (checks syntax + DNS MX, honestly distinguishes from SMTP mailbox verification).
- Open **Settings → Discovery & Trade APIs** → show that API keys are **never** entered or shown in the browser; they live only in server `.env`, and clicking **Test Connection** checks connectivity from the backend.

---

## Bonus: Common Faculty Viva Questions & Crisp Answers

1. **Why did you use `scrypt` instead of MD5 or SHA-256 for passwords?**  
   *MD5 and SHA-256 are fast, so attackers can brute-force billions of guesses per second. `scrypt` is intentionally memory-hard and slow, and each password gets a unique 16-byte random salt.*

2. **Why `HttpOnly` session cookies instead of storing a JWT in `localStorage`?**  
   *JavaScript cannot read an `HttpOnly` cookie, which protects sessions against XSS attacks. Storing the token's SHA-256 hash in the database also allows instant server-side logout/revocation.*

3. **How do you prevent SQL injection?**  
   *Every SQL query uses parameterized `?` placeholders (converted to `$1, $2` for PostgreSQL), so user input is treated strictly as data, never executable SQL.*

4. **How does your code support both SQLite and PostgreSQL without rewriting queries?**  
   *`server/src/db/index.ts` exposes one `DbClient` interface (`query`, `get`, `run`, `exec`) and automatically translates `?` placeholders to `$1, $2, ...` when `DATABASE_URL` points to PostgreSQL.*

5. **What stops Exporter A from viewing Exporter B's leads by changing the URL ID?**  
   *Every query filters by `WHERE id = ? AND owner_id = ?` using `req.user.id` from the server session cookie. A mismatched ID returns `404 Not Found`.*

6. **Why does your email badge say `Domain MX Verified` instead of `Verified`?**  
   *DNS MX lookup proves the company's domain accepts email, not that a specific inbox exists (we do not perform SMTP probing). Labeling it `Domain MX Verified` keeps the UI honest.*

7. **How do you comply with Google Maps Platform Terms of Service?**  
   *We show Google Maps attribution on non-map discovery cards, enforce a 24-hour TTL on cached `discovery_results` (purging expired rows and returning `410 Gone`), and store only the permitted `place_id` permanently in `leads` (loading full details on demand with `Cache-Control: no-store`).*

8. **What happens if someone clicks an AI or live discovery button without API keys?**  
   *The server returns HTTP `412 Precondition Failed` with a clear error message. For matching and classification, users can explicitly choose the non-AI `Rule Preview` option.*

9. **How do you validate uploaded images and PDFs?**  
   *First Multer checks MIME type, extension, and file size. Then `fileValidation.service.ts` inspects the file's magic bytes (`%PDF-`, PNG, JPEG, WebP signatures) and deletes invalid files from disk.*

10. **How do you protect against API abuse or slow external servers?**  
    *`combinedRateLimit()` enforces both per-user and per-IP hourly limits (`429 Too Many Requests`), every external `fetch()` uses `AbortSignal.timeout()`, and UN Comtrade calls pass through a concurrency-safe FIFO queue (`1.1s` spacing) plus a 7-day cache.*
