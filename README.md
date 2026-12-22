# Marmalade (Health-connect)

A local-first editorial biometric ledger that connects **Oura Ring** and **Google Health** (Pixel Watch / Fitbit / Google Health Connect) insights to surface:
- Where both platforms **converge** and **diverge** (correlation `r`, mean bias `Oura − Google`, diverged-day counts)
- What **Oura provides uniquely** (Readiness Score, Skin Temp Δ, Daytime Stress & Restorative Time, Sleep Latency, Cardiovascular Age, Tags)
- What **Google Health provides uniquely** (Cardio Load, Active Zone Minutes, Body Composition, Blood Pressure, Floors Climbed, Hydration)

## Run locally

```bash
git clone https://github.com/Jupitarian/Health-connect.git
cd Health-connect
npm install
npm run dev
```

Open `http://localhost:5173` on your machine, then click **Connect data** in the header.

## Connecting real data

### 1. Live Oura API v2 (OAuth2)
Oura deprecated Personal Access Tokens in December 2025, so OAuth 2.0 is required.

1. Register an application at `https://cloud.ouraring.com/oauth/applications`.
2. Add Redirect URI:
   - `http://localhost:5173/callback/oura` (default)
   - `http://localhost:5173/callback` (also supported)
3. Enable scopes: `daily`, `heartrate`, `spo2`, `workout`, `tag`, `stress`, and `heart_health` (`daily_cardiovascular_age` requires `heart_health`).
4. In Marmalade → **Connect data** → **01 · Live Oura API v2**, enter your Client ID and Client Secret (used only by Vite's local `/api/oura` dev proxy — never committed or sent elsewhere), click **Sign in with Oura**, and then **Sync last 30 days**.

> **Notes:** Gen3+ rings require an active Oura Membership or the API returns `403`. Oura refresh tokens are single-use; Marmalade immediately persists each rotated refresh token in `localStorage`.

### 2. Live Google Health API (v4 OAuth2)
Google Health API v4 replaced the legacy Fitbit Web API (turned off November 2, 2026).

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and enable the **Google Health API**.
2. Configure the **OAuth consent screen**:
   - User Type: **External**
   - Publishing status: **Testing** (avoids paid verification for personal use; refresh tokens expire every 7 days)
   - Add your personal Gmail account under **Test users** (the Google Health mobile app does not support Workspace accounts)
3. Create an **OAuth 2.0 Client ID** (type: **Web application**) and add Authorized redirect URI:
   - `http://localhost:5173/callback/google`
4. Request the read-only scopes:
   - `https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly`
   - `https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly`
   - `https://www.googleapis.com/auth/googlehealth.sleep.readonly`
   - `https://www.googleapis.com/auth/googlehealth.nutrition.readonly`
5. In Marmalade → **Connect data** → **02 · Live Google Health API**, enter your Client ID and Client Secret (used only by Vite's local `/api/google-oauth` and `/api/google-health` dev proxies), keep the default `google-wearables` data source family to isolate Pixel Watch / Fitbit data from Oura writes (`weight`, `body-fat`, and `hydration-log` automatically query `all-sources`), click **Sign in with Google Health**, and then **Sync last 30 days**.

### 3. Offline file imports (no server required)
- **Oura Ring**: `.json` or `.csv` (flat daily rows or Oura API v2 `{ data: [...] }` collections).
- **Google Health Connect**: `.zip`, `.json`, or `.csv` export. Any record from `com.ouraring.oura` is automatically excluded so your ring is never compared against itself.
- Imported data is persisted in your browser's `localStorage` until you click **Reset to 30-day sample archive**.

## Deploying to Cloudflare Pages

1. In [Cloudflare Dashboard](https://dash.cloudflare.com/), go to **Workers & Pages → Create → Pages → Connect to Git** and select `Jupitarian/Health-connect`.
2. Use these build settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Cloudflare automatically deploys:
   - `public/_redirects` (`/* /index.html 200`) so `/callback/oura` and `/callback/google` resolve to the app.
   - `functions/api/oura/[[path]].ts`, `functions/api/google-oauth/[[path]].ts`, and `functions/api/google-health/[[path]].ts` to proxy API requests with `cache-control: no-store`.
4. Add your live domain's redirect URIs (keep `http://localhost:5173/...` for local dev):
   - **Oura Portal:** `https://<your-app>.pages.dev/callback/oura`
   - **Google Cloud Console:** Authorized JS origin `https://<your-app>.pages.dev` and Authorized redirect URI `https://<your-app>.pages.dev/callback/google`
5. *(Recommended)* Put **Cloudflare Zero Trust → Access → Applications** (free tier) in front of your `*.pages.dev` URL with an allow rule for your personal Gmail so the app and `/api/*` proxies remain private.

> Note: Synced metrics and tokens still live in each browser's `localStorage`, so signing in on a new device requires authenticating and syncing once on that device.

## Scripts

- `npm run dev` — Start Vite dev server on port `5173` with `/api/oura`, `/api/google-oauth`, and `/api/google-health` CORS proxies
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm test` — Run Vitest unit tests (parsers, deduplication, OAuth URLs, Google Health v4 normalizers, analytics)
- `npm run build` — Production build

## Privacy

Marmalade is a personal, local-first web application designed to run directly on your own computer.

- **No backend database or tracking:** Marmalade has no hosted server, analytics, cookies, or third-party telemetry.
- **Local storage only:** Synced Oura and Google Health metrics, OAuth client configuration, and OAuth tokens are stored exclusively in your browser's `localStorage` on your device.
- **Direct API communication:** During local development, requests pass only through Vite's local dev proxies (`/api/oura`, `/api/google-oauth`, `/api/google-health`) directly to Oura (`api.ouraring.com`) and Google (`oauth2.googleapis.com`, `health.googleapis.com`).
- **Read-only access:** Marmalade only requests read-only scopes and never writes back to Oura or Google Health.
- **Full user control:** Click **Disconnect Oura**, **Disconnect Google**, or **Reset to 30-day sample archive** (or clear your browser's `localStorage`) at any time to delete stored tokens and health data.

## Terms

Marmalade is provided as-is for personal data exploration and educational use.

- **Not medical advice:** Metrics, correlations, and divergence indicators are informational summaries only and are not intended to diagnose, treat, cure, or prevent any medical condition.
- **Credentials & security:** Do not commit `.env` files, Client Secrets, or exported personal health records to public repositories.
- **Third-party APIs:** Your use of Oura API v2 and Google Health API v4 remains subject to Oura's and Google's respective developer terms and privacy policies.
