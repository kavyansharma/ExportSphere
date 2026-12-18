# ExportSphere — Buyer Inquiries (RFQ) UI/UX Upgrade Report

**Date:** 2026-12-18  
**Scope:** Upgraded the existing Exporter Buyer Inquiries (RFQ) module into a full B2B export inquiry management workspace, with strictly additive migration `008` and full Buyer Portal compatibility.  
**Live Server:** `http://localhost:4000`  
**Built Assets:** `/assets/index-DpImxIkJ.js`, `/assets/index-vrZBjBFj.css`

---

## 1. Files Modified / Added

| File | Type | Purpose |
|---|---|---|
| `server/src/db/schema.ts` | Modified *(additive)* | Added migration `008_rfq_workspace_upgrade` (5 optional columns on `rfqs` + `rfq_events` table). Never drops or rebuilds `rfqs` or changes its existing `CHECK` constraint. |
| `server/src/db/migrations/008_rfq_workspace_upgrade.postgres.sql` | New | Matching standalone PostgreSQL additive migration. |
| `server/src/routes/rfqs.routes.ts` | Modified *(additive/compatible)* | Joined `buyer_phone`, `buyer_website`, `product_moq`, `product_moq_unit`, `product_hs_code`; added `GET /api/exporter/rfqs/:id` (with `events`) and `PATCH /api/exporter/rfqs/:id/read`; expanded `POST /api/exporter/rfqs/:id/respond` with optional structured quote fields, required price when `status === 'Quoted'`, `rfq_events` logging, and honest `emailDelivered: false`; logged `rfq_events` on buyer create and close. |
| `client/src/types/index.ts` | Modified | Added `RfqEvent` and optional structured quote / `exporter_read_at` / buyer contact / product spec fields to `BuyerRfq` and `ExporterRfq`. |
| `client/src/pages/ExporterRfqsPage.tsx` | Modified | 5 responsive KPI cards, structured filter/search/sort toolbar with quick status pills, 11-column responsive inquiry table with unread indicators, skeleton loading, and two distinct empty states. |
| `client/src/components/rfqs/RfqDetailDrawer.tsx` | New | Slide-over Inquiry Details Drawer with buyer/company info, linked catalogue product card, specs, buyer message, structured quotation form, **Final Quotation Preview** step, and real status history / previous responses timeline. |
| `client/src/pages/buyer/BuyerRfqsPage.tsx` | Modified | Rendered optional `quoted_price_unit`, `quoted_moq`, `estimated_delivery`, and `additional_terms` inside the buyer's response card when provided by the exporter. |
| `client/src/components/layout/Topbar.tsx` | Modified | Hid the contextual `Add Lead` button while viewing the `rfqs` page (since RFQs are submitted by buyers from the Marketplace). |
| `client/src/App.tsx` | Modified | Passed `onNavigate={navigateExporter}` and `onDataChanged={bumpRefresh}` into `ExporterRfqsPage`. |

---

## 2. Database Migration (`008_rfq_workspace_upgrade`)

A backup was saved to `scratch/exportbuyer.pre-rfq.db` before restarting the server.

- **`rfqs` (additive columns only):**
  - `quoted_price_unit TEXT NOT NULL DEFAULT ''`
  - `quoted_moq TEXT NOT NULL DEFAULT ''`
  - `estimated_delivery TEXT NOT NULL DEFAULT ''`
  - `additional_terms TEXT NOT NULL DEFAULT ''`
  - `exporter_read_at TEXT`
- **`rfq_events` (new table):** `id`, `rfq_id` (`REFERENCES rfqs(id) ON DELETE CASCADE`), `actor_role`, `event_type`, `status`, `summary`, `response_body`, `quoted_unit_price`, `quoted_currency`, `quoted_price_unit`, `created_at` (+ index `idx_rfq_events_rfq`).

**Status Compatibility Note:** The existing `rfqs` table enforces `CHECK (status IN ('Pending', 'Responded', 'Quoted', 'Closed', 'Declined'))`. To preserve 100% compatibility with the database constraint, the Buyer Portal (`PATCH /api/buyer/rfqs/:id/close`), and existing regression tests, **no incompatible status value was added**. In the Exporter UI, the existing `Closed` status is labeled **Completed** (and `Completed (Closed)` in dropdowns), while the stored database value remains `Closed`. `Declined` is also preserved for existing records.

---

## 3. Improvements Implemented

1. **Dashboard Summary (5 KPI cards):**
   - `Total Inquiries` (with unread count), `Pending Quotes`, `Quotes Sent`, `Buyer Responded` (maps to existing `Responded` DB status with explicit subtext/tooltip), and `Completed` (maps to existing `Closed` DB status).
   - Computed from the exporter's full `GET /api/exporter/rfqs` dataset so counts stay accurate while filters are active. Clicking any KPI filters the table.
2. **Inquiry Toolbar:**
   - Search by buyer name, company, product, buyer country, or destination country (with inline clear `X`).
   - Dropdown filters for Status, Product, and Destination Country.
   - Date sort (`Newest first` / `Oldest first`), Reset button, quick status pills (`All`, `Pending`, `Quoted`, `Responded`, `Completed`), and live filtered count.
3. **Inquiry Table (11 responsive columns):**
   - Ordered as: **Buyer & Company** (unread indigo dot + bold name + `New` badge when `!exporter_read_at`), **Buyer Type**, **Buyer Country**, **Requested Product**, **Quantity & Unit**, **Destination**, **Delivery Timeline**, **Received Date**, **Status**, **Quoted Price** (currency + price + unit when available), and **Action** (`View Details`).
4. **Inquiry Details Drawer (`RfqDetailDrawer.tsx`):**
   - Slide-over drawer (`max-w-2xl`, `Escape` key closes, backdrop click closes).
   - Loads `GET /api/exporter/rfqs/:id` and automatically calls `PATCH /api/exporter/rfqs/:id/read` on unread inquiries (also marking the matching `rfq_received` notification as read).
   - Displays complete buyer & company information (name, `mailto:` email, phone, website, buyer type, location), linked catalogue product card (with category, HS code, base price, MOQ, and `Open Catalogue →` button), requested quantity/destination/currency/timeline, buyer's original message, and **Status History & Previous Responses** timeline (backed by real `rfq_events`, with an honest fallback to `created_at` / `responded_at` / `exporter_response` for pre-008 records).
5. **Quotation Workflow & Final Preview:**
   - Includes **Status**, **Quoted Price** (required when `Quoted`), **Currency selector**, **Price Unit** (with `<datalist>` presets: `piece`, `unit`, `set`, `pair`, `kg`, `carton`, `dozen`, `meter`), **Minimum Order Quantity**, **Estimated Delivery Time**, **Additional Terms**, and **Message to Buyer** (required).
   - Inline validation for required fields and numeric price checks.
   - **Final Quotation & Response Preview** step prior to submission, displaying every field as the buyer will see it plus an explicit notice that submitting records the response in-app and notifies the buyer **without** sending an email via Gmail.
   - Success toast fires only after the backend returns `200` and honestly states *"no email was sent via Gmail"*.
6. **UI Polish & Contextual Actions:**
   - Removed the unrelated `Add Lead` topbar button on `/exporter/rfqs`.
   - Added a 4-row animated skeleton loader while fetching.
   - Added two distinct empty states: (a) **No inquiries yet** explaining the 3-step workflow (Publish in Product Catalogue → Buyer browses Marketplace → Buyer clicks Request Quotation) with a **Go to Product Catalogue** button; (b) **No filter matches** with a **Reset Filters** button.

---

## 4. Build & Test Results

| Check / Suite | Result | Details |
|---|---|---|
| Backend build (`npm.cmd run build --prefix server`) | **PASS** | 0 errors |
| Frontend build (`npm.cmd run build --prefix client`) | **PASS** | 0 errors (`index-DpImxIkJ.js`, `index-vrZBjBFj.css`) |
| `qa-auth-components.mjs` | **7/7 PASS** | All rendered auth & portal UI component checks passed |
| `qa-rfq-upgrade-audit.mjs` *(new)* | **9/9 PASS** | Migration `008` applied; buyer RFQ creation & exporter retrieval with full profile + unread state; `PATCH /:id/read`; invalid input rejection (`400` for missing/negative price, blank message, unsupported status `Completed`); structured quote save (`emailDelivered: false`); buyer visibility of structured quote terms; 3-event status history on follow-up update to `Closed`; cross-exporter `404` & buyer `403` isolation; existing RFQ count preserved (`1`) |
| `qa-auth-rbac-audit.mjs` | **53/53 PASS** | Auth, RBAC, session security, SPA routes |
| `qa-phase2-audit.mjs` | **59/60 PASS** | 1 expected failure: preserved user's real published product (`products: 1`) |
| `qa-phase3-audit.mjs` | **27/27 PASS** | Discovery, HS search, AI matching, trade cache, isolation |
| `qa-phase3-hardening-audit.mjs` | **13/13 PASS** | Bundle attribution/labels, TTL, timeouts, rate limits |
| `qa-phase4-audit.mjs` | **9/9 PASS** | Verification tokens, password reset, session revocation, notifications |
| `qa-video-upgrade-audit.mjs` | **8/8 PASS** | Migration `007`, dashboard, research, leads, AI, outreach, trade |
| `final-live-e2e.mjs` (`http://localhost:4000`) | **12/12 PASS** | Live server serves `/assets/index-DpImxIkJ.js` & `/assets/index-vrZBjBFj.css` (`200`); all DB counts preserved |
| Live Chrome visual/console automation | **NOT EXECUTED** | Chrome remote debugging unavailable (`DevToolsActivePort` missing) |

---

## 5. Remaining Limitations

1. **No Gmail email delivery on RFQ responses:** Submitting an RFQ quote records it in PostgreSQL/SQLite and creates an in-app notification for the buyer (`emailDelivered: false`). Email notification delivery is not triggered because Gmail OAuth2 is unconfigured and the RFQ route is in-app only.
2. **Existing `rfqs.status` enum (`Closed` vs `Completed`):** `Completed` maps visually to the existing `Closed` database status so the SQLite/PostgreSQL `CHECK` constraint and Buyer Portal stay intact without rebuilding `rfqs`. Similarly, the `Buyer Responded` KPI card reflects the existing `Responded` database status (there is currently no separate buyer reply-thread endpoint beyond initial submission and `Close RFQ`).
3. **Live Chrome browser automation:** Not executed due to missing `DevToolsActivePort` in this environment.
