# ExportSphere — External API Activation Guide

This guide explains how to obtain API keys for ExportSphere's Phase 3 integrations, configure them securely on **Windows**, restart the application, and verify each connection in the UI.

> **Security Rule:** Never paste real API keys into chat messages, screenshots, Git commits, or any file under `client/`. ExportSphere reads all keys strictly on the **server** from `.env` (already excluded by `.gitignore`) and never sends them to the browser.

---

## Quick Overview

| Provider | Env Variable | Required? | Billing Required? | Free Tier (Summary) |
| --- | --- | --- | --- | --- |
| **Google Places API (New)** | `GOOGLE_PLACES_API_KEY` | Required for **Live Discovery** | **Yes** (Google Cloud billing account) | 1,000 free calls/mo global (7,000/mo India-localized) on Enterprise SKU |
| **UN Comtrade API v1** | `UN_COMTRADE_API_KEY` | Recommended (optional) | **No** | 500 calls/day, 1 req/sec (anonymous 500-row preview works without a key) |
| **U.S. Census Trade API** | `US_CENSUS_API_KEY` | Optional (**U.S. Monthly Trend**) | **No** | Free public API (instant key signup) |
| **Hunter.io API v2** | `HUNTER_API_KEY` | Optional (**Find Email** button) | **No** (for Free plan) | 50 credits/month (resets monthly; no rollover) |
| **Google Gemini API** | `GEMINI_API_KEY` *(+ `GEMINI_MODEL`)* | Optional (required for **AI features**) | **No** for free tier; **Yes** for paid tier | \$0 free tier (lower RPM; data may be used by Google — use paid tier for confidential production data) |

*(Note: You can activate providers one at a time. Any provider left blank stays cleanly disabled and returns an honest "not configured" message without fabricating data. Live Gmail outreach uses `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER_EMAIL` — see `.env.example`.)*

---

## 1. Google Places API (New) — Live Buyer Discovery

Used by **Buyer Discovery → Live Discovery** and **Lead Detail Drawer → Load Live Details (Google Maps)**.

- **Official Console URL:** https://console.cloud.google.com/google/maps-apis/
- **API Pricing Docs:** https://developers.google.com/maps/billing-and-pricing/pricing
- **Exact `.env` variable:** `GOOGLE_PLACES_API_KEY`
- **How ExportSphere authenticates:** `X-Goog-Api-Key` HTTP header (server-side only).

### Step-by-Step Setup
1. Open https://console.cloud.google.com/ and create or select a Google Cloud project (e.g., `exportsphere-prod`).
2. Link a **Billing Account** under **Billing** (required before production Places API calls succeed).
3. Go to **APIs & Services → Library**, search for **Places API (New)** (make sure it is the **(New)** API, not the legacy Places API), and click **Enable**.
4. Go to **APIs & Services → Credentials → + Create Credentials → API key**.
5. Click the newly created key to **restrict it**:
   - Under **API restrictions**, select **Restrict key** and choose **Places API (New)** only.
   - Under **Application restrictions**, optionally restrict to your server's static IP address in production (leave unrestricted or restrict to your current IP for local Windows testing — do **not** use HTTP referrer restriction because calls come from the Node.js backend, not the browser).
6. *(Strongly recommended)* Go to **Billing → Budgets & alerts** and set a low monthly budget alert (e.g., \$5–\$10) to avoid surprise charges.
7. Copy the key directly into your local `.env` file (see Section 6).

### Billing, Limits & Costs
- **Billing required:** **Yes** (a credit/debit card or billing account is required on Google Cloud).
- **SKU used by ExportSphere:** Because ExportSphere requests `websiteUri` and `internationalPhoneNumber`, live searches are billed under **Text Search Enterprise** (not Pro). The **Test Connection** button requests `places.id` only (IDs-only SKU, lowest cost).
- **Free monthly cap & paid rates** *(verify against the official pricing page above for your billing region)*:
  - **Global standard pricing:** **1,000 free requests/month** per SKU (up to 20 places per search), then **\$35.00 per 1,000 requests** (0–100,000 tier, with volume discounts above 100,000).
  - **India-localized pricing** *(if your Google Cloud billing account qualifies for India-localized rates)*: **7,000 free requests/month**, then **\$10.50 per 1,000 requests**.
- **Data retention note:** Per Google Maps Platform terms, ExportSphere caches search results for **24 hours max** and stores **only** the `place_id` permanently when you click **Save Place Ref**.

---

## 2. UN Comtrade API v1 — Global Trade Intelligence

Used by **Trade Intelligence** for official country-wise merchandise import demand by HS code and optional India partner share (`partnerCode=699`).

- **Official Portal URL:** https://comtradedeveloper.un.org/ *(account management is also transitioning to https://comtradeplus.un.org/ → **My Comtrade** → **My API portal**)*
- **API Documentation:** https://uncomtrade.org/docs/un-comtrade-api/
- **Exact `.env` variable:** `UN_COMTRADE_API_KEY`
- **How ExportSphere authenticates:** `Ocp-Apim-Subscription-Key` HTTP header (server-side only).

### Step-by-Step Setup
1. Register or sign in at https://comtradedeveloper.un.org/ (or https://comtradeplus.un.org/).
2. Open **Products** (or **My API portal**) and subscribe to the free **`comtrade - v1`** public API product.
3. Wait for automatic approval (usually instant).
4. Open your **Profile / Subscriptions** page, click **Show** next to your **Primary key**, and copy it into `.env`.

### Billing, Limits & Costs
- **Billing required:** **No** (free registration).
- **Free subscription limits:** **500 calls/day**, **1 request/second** (ExportSphere enforces a concurrency-safe 1.1s throttle and caches responses for **7 days**).
- **Without a key:** ExportSphere automatically falls back to the official UN Comtrade anonymous preview endpoint (capped at **500 rows/request**) when online.
- **Paid costs:** \$0 for the standard free tier (paid institutional subscriptions are only needed for bulk/high-volume extraction).

---

## 3. U.S. Census International Trade API — U.S. Monthly Trend

Used by the optional **U.S. Monthly Trend** button inside **Trade Intelligence**.

- **Official Key Signup URL:** https://api.census.gov/data/key_signup.html
- **API Documentation:** https://www.census.gov/data/developers/data-sets/international-trade.html
- **Exact `.env` variable:** `US_CENSUS_API_KEY`

### Step-by-Step Setup
1. Open https://api.census.gov/data/key_signup.html.
2. Enter your organization name and email address, agree to the Terms of Service, and click **Submit Key Request**.
3. Open the confirmation email from the U.S. Census Bureau and click the **activation link** (the key will not work until activated).
4. Copy the 40-character key into `.env`.

### Billing, Limits & Costs
- **Billing required:** **No**.
- **Free limits & paid costs:** **\$0** (free public U.S. government data API). ExportSphere caches responses for **7 days** and caps per-user/per-IP usage at 60/120 calls per hour.

---

## 4. Hunter.io API v2 — Opt-In Domain Email Enrichment

Used **only** when you explicitly click **Find Email** on a single company card in **Buyer Discovery → Live Discovery** (never auto-run in bulk).

- **Official Registration URL:** https://hunter.io/users/sign_up
- **API Key Page URL:** https://hunter.io/api-keys
- **Pricing Page:** https://hunter.io/pricing
- **Exact `.env` variable:** `HUNTER_API_KEY`
- **How ExportSphere authenticates:** `X-API-KEY` HTTP header (server-side only).

### Step-by-Step Setup
1. Sign up or log in at https://hunter.io/users/sign_up and verify your email address.
2. Open https://hunter.io/api-keys.
3. Click **+ New key** (or copy your existing API key) and paste it into `.env`.

### Billing, Limits & Costs
- **Billing required:** **No** for the perpetual Free plan.
- **Free plan limits:** **50 credits/month** (resets monthly; credits do not roll over).
  - Domain Search typically uses **1 credit per 1–10 emails found**. Searches that return no emails, and ExportSphere's **Test Connection** (`/v2/account`), cost **0 credits**.
  - API rate limit: **15 requests/second**, **500 requests/minute**.
- **Paid plans** *(check https://hunter.io/pricing for current rates; annual billing is discounted ~30%)*:
  - **Starter:** \$49/month (\$34/mo billed yearly) — 2,000 credits/month
  - **Growth:** \$149/month (\$104/mo billed yearly) — 10,000 credits/month
  - **Scale:** \$299/month (\$209/mo billed yearly) — 25,000 credits/month

---

## 5. Google Gemini API — AI Matching, HS Suggestions & Summaries

Used by **Buyer Discovery → Run AI Match (Gemini)**, **Product Catalogue → Suggest HS (AI)**, **Trade Intelligence → Generate AI Summary**, and **AI Classification**.

- **Official API Key URL:** https://aistudio.google.com/apikey
- **Pricing Docs:** https://ai.google.dev/gemini-api/docs/pricing
- **Exact `.env` variables:**
  - `GEMINI_API_KEY`
  - `GEMINI_MODEL` *(optional; defaults to `gemini-2.5-flash`)*
- **How ExportSphere authenticates:** `x-goog-api-key` HTTP header (server-side only).

### Step-by-Step Setup
1. Open https://aistudio.google.com/apikey and sign in with your Google account.
2. Click **Create API key** (in a new or existing Google Cloud project).
3. Copy the key directly into `.env`.
4. *(For confidential production data)* Link a Google Cloud billing account in AI Studio to switch from the free tier to the **paid tier** (see privacy note below).

### Billing, Limits & Costs
- **Billing required:** **No** for the free tier; **Yes** for the paid tier.
- **Free tier (`gemini-2.5-flash`):** **\$0**, dynamically rate-limited (typically ~5–15 requests/minute and ~1,500 requests/day; check AI Studio for your project's exact limits).
  - **Privacy note:** On Google AI Studio's **free tier**, prompts and responses may be reviewed/used by Google to improve its models. Use the **paid tier** in production if you send confidential product or buyer data.
- **Paid tier (`gemini-2.5-flash`):** **\$0.30 per 1M input tokens**, **\$2.50 per 1M output tokens** (\$0.03 per 1M cached input tokens).

---

## 6. How to Add Credentials Securely on Windows

Run these commands in **Windows PowerShell** from the project root (`c:\Users\ssc\Desktop\ExportSphere`):

1. **Create `.env` from `.env.example`** (if `.env` does not already exist):
   ```powershell
   cd c:\Users\ssc\Desktop\ExportSphere
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```

2. **Restrict file permissions so only your Windows user account can read `.env`** (recommended on shared machines):
   ```powershell
   icacls .env /inheritance:r /grant:r "$($env:USERNAME):(R,W)"
   ```

3. **Open `.env` in Notepad** (do not put keys in `client/.env` or paste them into terminal history):
   ```powershell
   notepad .env
   ```

4. **Paste your keys after the `=` signs** with **no quotes** and **no extra spaces** (leave any unused provider blank):
   ```env
   GOOGLE_PLACES_API_KEY=paste_google_places_key_here
   UN_COMTRADE_API_KEY=paste_un_comtrade_key_here
   US_CENSUS_API_KEY=paste_us_census_key_here
   HUNTER_API_KEY=paste_hunter_key_here
   GEMINI_API_KEY=paste_gemini_key_here
   GEMINI_MODEL=gemini-2.5-flash
   ```
   Save (`Ctrl+S`) and close Notepad.

5. **Confirm `.env` is ignored by Git** (if this folder is a Git repo):
   ```powershell
   git status
   ```
   `.env` must **not** appear under untracked files. *(Note: `server/src/config.ts` loads the root `.env` first, then `server/.env` if present. Keeping a single `.env` in the root avoids confusion.)*

---

## 7. How to Restart ExportSphere on Windows

ExportSphere loads `.env` **only at server startup**, so you must restart the backend after editing `.env`. You do **not** need to rebuild the frontend (`client/dist`) when changing API keys.

1. **Stop the currently running server on port 4000** (in PowerShell):
   - If you started it in an open terminal window, press `Ctrl+C`.
   - Or stop the background process listening on port `4000`:
     ```powershell
     $conn = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
     if ($conn) { Stop-Process -Id $conn.OwningProcess -Force }
     ```

2. **Start ExportSphere again:**
   ```powershell
   cd c:\Users\ssc\Desktop\ExportSphere
   node server/dist/index.js
   ```
   *(If you run via npm scripts on Windows PowerShell 5.1, use `npm.cmd run start` instead of `npm` to avoid PowerShell script execution policy prompts.)*

3. Confirm you see:
   ```text
   [db] Using local SQLite database at C:\Users\ssc\Desktop\ExportSphere\server\data\exportbuyer.db
   [server] ExportSphere API listening on http://localhost:4000
   ```

---

## 8. How to Test Each Connection in ExportSphere

1. Open http://localhost:4000 and sign in with an **Exporter** account (Buyer accounts cannot access Settings or API tests).
2. Click **Settings** in the left sidebar.
3. Open **Discovery & Trade APIs** and verify the status badge changes from **Not Configured** / **Preview Only (No Key)** to **Configured (env)**, then click **Test Connection** on each:
   - **Google Places API (New)** → Expected: *"Connected successfully to Google Places API (New)."* (Uses `places.id` only.)
   - **UN Comtrade API v1** → Expected: *"Connected to UN Comtrade API v1 (subscription key)."* *(Or "public preview" if left blank.)*
   - **U.S. Census International Trade API** → Expected: *"Connected successfully to U.S. Census International Trade API."*
   - **Hunter.io (Optional)** → Expected: *"Connected to Hunter.io (Free (X/50 searches used))."* *(Costs 0 credits.)*
4. Open **Settings → Gemini API** (Gemini has its own dedicated tab):
   - Confirm the badge reads **Connected (env)** and click **Test Connection**.
   - Expected: *"Connected successfully to Gemini model \"gemini-2.5-flash\"."*

### Common Troubleshooting
- **Still says "Not Configured":** Confirm the file is named `.env` (not `.env.txt` — Notepad sometimes adds `.txt` if created via Save As), confirm exact uppercase variable names, and restart the server.
- **HTTP 401 / 403:** Key is invalid, not yet activated (U.S. Census requires clicking the email link), billing is not enabled (Google Places), or the wrong API is enabled (must be **Places API (New)**, not legacy Places API). Also confirm no HTTP referrer restriction is set on a server-side Google key.
- **HTTP 429 (Rate Limited):** Either the external provider's quota was hit, or ExportSphere's built-in **Test Connection** rate limit was hit (`15/hr` for Gemini/Gmail, `20/hr` for Discovery/Trade providers per user). Wait for the `Retry-After` window and retry.
