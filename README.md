# ScoutStay

**Visual short-term stay comparison & explainable trip decision engine — zero database required.**

[![Next.js](https://img.shields.io/badge/Next.js-16.3-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.1-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Unit Tests](https://img.shields.io/badge/Node_Tests-54_passing-15803D?style=flat-square)](#commands)
[![No Database](https://img.shields.io/badge/Storage-Client_%2B_URL_Share-EA580C?style=flat-square)](#quick-start)

[Workflows](#two-workflows-at-a-glance) · [Screenshots](#ui-preview) · [Architecture](#architecture--fallbacks) · [Scoring & Confidence](#scoring--confidence-gating) · [Quick Start](#quick-start) · [Project Map](#project-map)

---

## Two Workflows at a Glance

| Mode | Route | Input | Visual Output |
| :--- | :--- | :--- | :--- |
| **Airbnb Comparison** | `/compare` (`#sample`) | 2–5 Airbnb links, dates, guests | Shared vs. unique amenities, total stay price, photos, OSM map, transit & highlights |
| **Decision Briefing** | `/brief` | Trip profile + 2–5 stays (any platform) | Ranked `0–100` manifest, `Book / Maybe / Avoid` verdict, travel matrix, `.md` export |

---

## UI Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/home-overview.png" alt="ScoutStay Home and Walkthrough" />
      <p align="center"><b>1. Landing & Walkthrough (<code>/</code>)</b> — Direct entry to both workflows</p>
    </td>
    <td width="50%">
      <img src="docs/images/brief-summary.png" alt="ScoutStay Decision Brief Executive Summary" />
      <p align="center"><b>2. Decision Brief (<code>/brief</code>)</b> — Ranked manifest & verdict</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/images/compare-amenities.png" alt="Unique vs Shared Amenities Comparison" />
      <p align="center"><b>3. Amenity Diff (<code>/compare</code>)</b> — Shared vs. property-only features</p>
    </td>
    <td width="50%">
      <img src="docs/images/compare-price.png" alt="Total Stay Price Cards" />
      <p align="center"><b>4. Total Stay Price (<code>/compare</code>)</b> — Date- & guest-matched totals</p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/compare-map.png" alt="Interactive OpenStreetMap and Neighborhood Highlights" width="88%" />
  <br />
  <b>5. Interactive Map &amp; Neighborhood Signals</b> — OpenStreetMap pins, nearest airport, bus/train proximity, and local highlights
</p>

---

## Architecture & Fallbacks

ScoutStay separates **scraped**, **manually entered**, **real-world (OSM / Google)**, and **estimated** signals. Every external API key is optional — missing keys automatically degrade to deterministic fallbacks.

<p align="center">
  <img src="docs/images/architecture-pipeline.png" alt="ScoutStay Architecture and Fallback Pipeline" width="100%" />
</p>

| Integration | Used For | Automatic Fallback (No Key) |
| :--- | :--- | :--- |
| **Firecrawl** (`FIRECRAWL_API_KEY`) | Airbnb amenity modal, price, photos, rules | Manual entry or built-in `#sample` dataset |
| **OpenStreetMap** *(Free / built-in)* | Geocoding, nearby places, bus/train meters, airports | Manual address & coordinates |
| **Google Routes** (`GOOGLE_MAPS_API_KEY`) | Real driving ETA & km | Haversine distance + typical speed estimate |
| **OpenAI** (`OPENAI_API_KEY`) | Grounded listing highlights & narrative brief | Listing-card parser & deterministic brief |

---

## Scoring & Confidence Gating

### Traveler Priority Weights

Each traveler profile shifts category importance automatically (customizable via sliders and 5 presets in [`src/lib/scoring.ts`](src/lib/scoring.ts)):

<p align="center">
  <img src="docs/images/traveler-scoring-weights.png" alt="Default Scoring Weights by Traveler Profile" width="95%" />
</p>

### Signal Completeness & Verdict Rules

ScoutStay refuses to issue a confident recommendation when listing inputs are too sparse (`< 40%` completeness → `Insufficient`; `Low` confidence → `NeedsInfo`):

<p align="center">
  <img src="docs/images/data-confidence-gating.png" alt="Data Completeness Weights and Verdict Gating" width="100%" />
</p>

---

## Quick Start

**Requirements:** Node.js `20.9+`

```bash
npm ci
cp .env.example .env.local   # Optional: add API keys
npm run dev                  # Open http://localhost:3000
```

> **Try immediately without API keys:** Visit [`http://localhost:3000/compare#sample`](http://localhost:3000/compare#sample) or click **Use sample trip** on `/brief`.

### Commands

| Command | Action |
| :--- | :--- |
| `npm test` | Run 54 dependency-free Node unit tests (`tests/*.test.mts`) |
| `npm run lint` | Run ESLint and Next.js checks |
| `npm run build` | Build production bundle (`next build --webpack`) |
| `npm start` | Serve production build |

### Optional Environment Variables

| Variable | Purpose | Client-Exposed? |
| :--- | :--- | :--- |
| `FIRECRAWL_API_KEY` | Server-side Airbnb listing import | Never (`server-only`) |
| `GOOGLE_MAPS_API_KEY` | Google Routes driving duration & distance | Never (`server-only`) |
| `OPENAI_API_KEY` | Grounded AI highlights & narrative brief | Never (`server-only`) |

---

## Project Map

| Path | Role |
| :--- | :--- |
| `src/app/` | Pages (`/`, `/compare`, `/brief`) and 6 API routes (`scrape-listing`, `ai-brief`, `nearby-transit`, `nearby-airports`, `airport-route`, `travel-times`) |
| `src/components/` | Trip intake, Firecrawl review, photo/price/amenity diffs, Leaflet map, and decision workspace |
| `src/hooks/` | Client-side transit, neighborhood, and airport intelligence orchestration |
| `src/lib/` | Browser extraction scripts, normalizers, RAG evidence matching, weighted scorer, sharing, and `.md` export |
| `tests/` | Unit tests for extractors, pricing, distances, highlights, rate limiting, and share payloads |

<details>
<summary><b>Production, Storage &amp; Security Notes</b></summary>

- **Short share links** store a compressed snapshot of each shared brief or comparison. Anyone with the link can open it. Snapshots include trip details and saved places and have no automatic expiry. Development uses the ignored `.next-dev/shares` folder by default. For production, connect an Upstash Redis store and set `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) on the server. Without a working store, sharing falls back to the original self-contained URL. Existing links still work.
- **OpenStreetMap rate limits:** Public Nominatim/Overpass endpoints suit development and light traffic; use self-hosted or commercial providers and shared rate-limit storage for high-traffic production.
- **Estimates disclosure:** Transit, walking, and cycling durations use straight-line distance and typical speeds (not live transit schedules).
- **Hardening:** Costly API routes are rate-limited, AI payloads are bounded, API keys stay server-side, and global security headers are configured in `next.config.ts`. Run `npm audit --omit=dev` during dependency maintenance.

</details>
