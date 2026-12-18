# ExportSphere — Product Catalogue & Product Form Upgrade Report

**Date:** December 18, 2026  
**Scope:** Exporter Product Catalogue dashboard, Add/Edit Product modal, Marketplace Preview modal, additive backend schema/API support, and Buyer Marketplace detail parity.  
**Live Server:** `http://localhost:4000` (rebuilt and restarted with migration `009` applied)  
**Pre-migration DB Backup:** `C:\Users\ssc\.gemini\antigravity\brain\7b6f0768-0fae-45b6-a9cc-99a9b1b229bd\scratch\exportbuyer.pre-products.db` (405,504 bytes)

---

## 1. Summary of Changes

### A. Database (Strictly Additive Migration `009`)
- Added **`009_product_catalogue_fields`** in `server/src/db/schema.ts` and standalone PostgreSQL file `server/src/db/migrations/009_product_catalogue_fields.postgres.sql`.
- Added four optional text columns to `products` (no tables dropped or rebuilt; all existing product IDs and values preserved):
  - `price_range TEXT NOT NULL DEFAULT ''` — optional volume pricing range (e.g. `USD 24–29.50 for 50–250 pcs`).
  - `payment_terms TEXT NOT NULL DEFAULT ''` — optional commercial/payment terms (e.g. `30% advance, 70% against B/L`).
  - `capacity_unit TEXT NOT NULL DEFAULT ''` — optional unit for `production_capacity` (e.g. `sets / month`).
  - `lead_time TEXT NOT NULL DEFAULT ''` — optional estimated production lead time (e.g. `2–3 weeks`).
- Existing `product_images.sort_order` column was reused for image reordering without any additional schema change.

### B. Backend & Shared Types
- **`server/src/types.ts` & `client/src/types/index.ts`**: Added optional `price_range`, `payment_terms`, `capacity_unit`, and `lead_time` to `ProductRow` and `ExporterProduct` (inherited by `MarketplaceProduct`).
- **`server/src/routes/products.routes.ts`**:
  - Updated `productSchema` (and partial `productUpdateSchema`):
    - Enforced **positive numeric unit price** (`> 0`, max `10,000,000`).
    - Added **HS code format validation** when non-empty (`/^\d{2,6}$/`, 2–6 digits).
    - Added optional `price_range`, `payment_terms`, `capacity_unit`, and `lead_time` fields with `''` defaults.
    - Preserved existing MOQ (`>= 1` integer), currency enum, availability enum, and status enum validation.
  - Updated `POST /api/exporter/products`, `PUT /api/exporter/products/:id`, and `formatProduct()` to persist and return the four new fields without discarding omitted fields on partial updates.
  - Added **`PUT /api/exporter/products/:id/images/reorder`** accepting `{ imageIds: number[] }`:
    - Strictly scoped to `exporter_id = req.user.id` (`404` for other exporters).
    - Rejects empty arrays or image IDs that do not belong to the product (`400`).
    - Updates `product_images.sort_order` sequentially and returns the newly ordered image list.
  - **Preserved all existing upload security validations**:
    - Images (`POST /:id/images`): PNG/JPEG/WebP only, max **5 MB** per file, max **8 images** per product, magic-byte validation (`detectImageMimeFromMagicBytes`), automatic cleanup of rejected files.
    - Catalogue PDF (`POST /:id/catalogue`): `.pdf` / `application/pdf` only, max **15 MB**, `%PDF-` header magic-byte validation (`hasPdfMagicBytes`), automatic cleanup of old/rejected files.
- **`server/src/routes/marketplace.routes.ts`**:
  - Updated `formatPublicProduct()` to include `hs_code`, `price_range`, `payment_terms`, `capacity_unit`, and `lead_time` so authenticated buyers see the same public specifications shown in the exporter preview.
  - Kept `exporter.email`, phone, and GST excluded from public marketplace payloads, and preserved draft/archived `404` gating on products, images, and PDFs.

### C. Frontend
- **`client/src/pages/ExporterProductsPage.tsx`** (Upgraded Dashboard):
  - **4 clickable KPI cards** (`Total Products`, `Published Products`, `Draft Products`, `Archived Products`) calculated from the exporter's full catalogue list (`GET /api/exporter/products`) so counts remain accurate while filters are active.
  - **Toolbar** with uniform `h-10` controls: search (name, description, category, HS code), Category filter (includes custom categories from existing products), Publication Status filter, Availability filter, Sort (`Newest`, `Oldest`, `Price: Low to High`, `Price: High to Low`, `Name: A–Z`), Reset button, and `Add Product` CTA.
  - **Responsive product card grid** (`1 / 2 / 3` columns) featuring cover image or placeholder, status and availability badges, explicit **Buyer Marketplace visibility indicator** (`Visible in Marketplace` vs `Hidden (Draft)` / `Hidden (Archived)`), image count, category and HS code chip, unit price (+ optional price range), MOQ (+ optional lead time), origin, PDF attachment status, linked RFQ count, and **Edit**, **Preview**, **Publish / Archive**, **Delete**, and **Find Buyers for This Product** actions.
  - Added skeleton loader, error state with retry, and two distinct empty states (empty catalogue vs. no filter matches).
- **`client/src/components/products/ProductFormModal.tsx`** (New, extracted from `ExporterProductsPage`):
  - Uses existing scrollable `Modal` (`size="xl"`) with sticky footer showing live `Unsaved changes` / `All changes saved` indicator.
  - **Unsaved changes guard**: prompts with `ConfirmDialog` before closing via `X`, `Cancel`, backdrop click, or `Escape` when edits exist (and ignores outer `Escape` while the discard dialog is open).
  - Organized into **5 clearly separated sections**:
    1. *Basic Information* (Name, Category preserving custom values, HS Code + AI HS suggestion, Description with character counter).
    2. *Pricing & Order Details* (Unit Price, Currency, MOQ, MOQ Unit with datalist, optional Price Range, optional Payment Terms).
    3. *Production & Availability* (Production Capacity preserving legacy text, Capacity Unit, Country of Origin, Availability, Estimated Production Lead Time).
    4. *Product Media* (multiple image upload with real `XMLHttpRequest` `0–100%` progress bar, client-side type/size/count checks, `Primary` badge, **Move Left / Move Right** reordering via `PUT /:id/images/reorder`, delete; PDF catalogue upload with `0–100%` progress bar, filename, file size, Preview, Download, Replace, and Remove; clear save-first guidance for brand-new products).
    5. *Marketplace Publishing* (3 selectable cards for `Draft`, `Published`, and `Archived` stating explicitly that only `Published` products appear in the Buyer Marketplace).
  - Inline required-field indicators (`*`) and validation messages for every validated field, plus clear server and upload error banners.
- **`client/src/components/products/ProductPreviewModal.tsx`** (New):
  - Displays a Buyer Marketplace-faithful preview using the same fields and visibility rules as `BuyerMarketplacePage` (including an amber `Preview only — Draft/Archived products are NOT visible to buyers` banner or emerald `Visible in Buyer Marketplace` banner).
  - Shows image gallery with thumbnails, badges, HS code, pricing, volume range, specs, payment terms, lead time, PDF link with size, and the public exporter card from `GET /api/exporter/profile` (never showing private email).
- **`client/src/pages/buyer/BuyerMarketplacePage.tsx`**:
  - Updated the buyer-facing Product Detail Modal to render `hs_code`, `price_range`, `payment_terms`, `capacity_unit`, `lead_time`, and catalogue PDF filename/size when present.

---

## 2. Build & Test Results

### Production Builds & Component Tests
| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd run build --prefix server` (`tsc -p tsconfig.json`) | **PASS** | 0 errors |
| `npm.cmd run build --prefix client` (`tsc -b && vite build`) | **PASS** | `dist/assets/index-BJ8hyY4h.js` (1,169.70 kB), `dist/assets/index-Bha0fRSF.css` (79.16 kB); fixed 2 TS errors during build (`HsCodeSuggestion.hsCode` and `uploadWithProgress` error narrowing) |
| `qa-auth-components.mjs` | **PASS (7/7)** | All auth & Phase 2 UI render checks passed |

### Product Catalogue Audit (`qa-product-catalogue-audit.mjs` against `http://localhost:4000`)
| # | Test Case | Result |
| --- | --- | --- |
| 1 | Migration `009` applied & existing `Bowl Set` (`id: 2`) preserved | **PASS** |
| 2 | Register temporary test accounts (`expA`, `expB`, `buyer`) | **PASS** |
| 3 | Reject invalid product inputs (blank name, short description, `price: 0`, `price: -12`, `moq: 0`, `moq: 2.5`, invalid HS code `83A610` / `1234567`, invalid currency `XYZ`) | **PASS** |
| 4 | Create draft product with all new optional fields | **PASS** |
| 5 | Draft product is hidden from Buyer Marketplace (`404` detail, omitted from list) | **PASS** |
| 6 | Partial `PUT` edit preserves existing optional & HS code fields | **PASS** |
| 7 | Image upload (2 valid PNGs), `PUT /images/reorder`, foreign ID `400`, fake-PNG magic-byte `400`, and delete | **PASS** |
| 8 | PDF upload, fake-PDF magic-byte `400`, draft media blocked for buyer (`404`) & allowed for owner (`200`) | **PASS** |
| 9 | Publish product, verify Buyer Marketplace visibility of all fields, no `email` leak, buyer media access (`200`) | **PASS** |
| 10 | Buyer submits RFQ against published product (`POST /api/buyer/rfqs`) & `inquiry_count` increments | **PASS** |
| 11 | Archive product hides it from Buyer Marketplace (`404`) | **PASS** |
| 12 | Cross-exporter isolation (`expB` receives `404` on GET/PUT/PATCH status/PUT reorder/image GET/DELETE) | **PASS** |
| 13 | Cleanup of temp users/product/files & exact baseline DB counts preserved | **PASS** |

**Total:** **13/13 PASS**

### Full Regression Suites (against live `http://localhost:4000`)
| Suite | Result | Notes |
| --- | --- | --- |
| `qa-auth-rbac-audit.mjs` (`QA_BASE=http://localhost:4000`) | **PASS (53/53)** | 0 failed |
| `qa-phase2-audit.mjs` (`QA_BASE=http://localhost:4000`) | **59/60** | 1 expected failure: `"Marketplace starts with 0 published products"` because the user's real preserved `Bowl Set` product (`products: 1`) is published |
| `qa-phase3-audit.mjs` | **PASS (27/27)** | 0 failed |
| `qa-phase3-hardening-audit.mjs` | **PASS (13/13)** | 0 failed |
| `qa-phase4-audit.mjs` | **PASS (9/9)** | 0 failed |
| `qa-video-upgrade-audit.mjs` (`QA_BASE=http://localhost:4000`) | **PASS (8/8)** | 0 failed |
| `qa-campaign-form-verify.mjs` | **PASS (8/8)** | 0 failed |
| `qa-rfq-upgrade-audit.mjs` | **PASS (9/9)** | 0 failed |
| `final-live-e2e.mjs` | **PASS (12/12)** | 0 failed |

### Database Integrity Verification
Verified read-only after all suites completed:
- `users: 3`, `products: 1`, `product_images: 0`, `rfqs: 1`, `leads: 22`, `campaigns: 3`, `outreach_emails: 16`, `schema_migrations: 9`.
- Existing **`Bowl Set`** (`id: 2`) preserved untouched: `category: 'Singing Bowls'`, `price: 1.03`, `currency: 'USD'`, `moq: 10 pieces`, `production_capacity: '5000'`, `availability: 'In Stock'`, `status: 'published'`.

### Tests NOT Executed
- **Live Chrome browser automation / visual screenshot rendering:** **NOT EXECUTED** (Chrome remote debugging `DevToolsActivePort` is unavailable in this environment). Responsive layouts, drag/click interactions, upload progress bar animation, and modal scrolling should be visually confirmed directly at `http://localhost:4000`.
- **Live Gemini AI HS Code suggestion:** **NOT EXECUTED** against the external Gemini API because `GEMINI_API_KEY` is not configured in `.env`; the endpoint honestly returns `412` and the form displays an inline amber message without fabricating suggestions.

---

## 3. Remaining Limitations & Notes
1. **New-product media upload order:** Because images and PDFs attach to a product ID on the backend, brand-new products must be saved once before uploading files; clicking **Create Product** keeps the modal open so media can be uploaded immediately.
2. **Drag-and-drop image reordering:** Image reordering uses accessible **Move Left / Move Right** arrow buttons rather than pointer drag-and-drop, avoiding extra dependencies while persisting exact `sort_order` on the backend.
3. **Price range & capacity unit format:** `price_range`, `payment_terms`, and `lead_time` are stored as flexible text fields to support varied export terms (e.g. Incoterms and tiered brackets) rather than rigid numeric ranges.
4. **Client bundle size warning:** Vite reports a single JS chunk of 1,169.70 kB (pre-existing across the app, unchanged by this upgrade); route-level code splitting can be added later if desired.
