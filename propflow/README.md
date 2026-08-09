# 🏡 PropFlow — Real Estate Social Automation SaaS

List once. Post everywhere. PropFlow is a full-stack SaaS app for real estate
agents and brokerages that manages property listings and publishes them to
**Facebook, Instagram, X (Twitter) and LinkedIn simultaneously**, using
ready-made listing templates with platform-tailored captions.

## Quick start

```bash
cd propflow
npm install
npm start
# open http://localhost:3000
```

Demo accounts for all three roles are seeded on first boot (password `demo1234`):

| Role | Email | What they do |
|---|---|---|
| 🏢 Agency | `demo@propflow.io` | Lists many properties, automates social posting, works leads |
| 🔑 Owner | `owner@propflow.io` | Sells their own property, sees who's interested in real time |
| 🔍 Buyer | `buyer@propflow.io` | Browses the marketplace, favorites, inquires, gets recommendations |

## Real-time intent engine 🧠

Every interaction is captured as a behavioral event — property views, **dwell
time** on a listing, searches (filtered searches score higher), favorites,
inquiries, listing creation, social posting. A scoring engine computes each
user's live intent profile on demand:

- **Score (0–100) & temperature** (hot/warm/cool/cold) from weighted signals
  with exponential recency decay (3-day half-life) — a favorite today matters
  more than ten views last week.
- **Classification**: buying / selling / marketing / browsing, from the
  dominant behavior mix with the user's role as fallback.
- **Predictions**: budget range (median of engaged listings, favorites and
  inquiries weighted double), preferred areas/types/beds, purchase timeframe,
  conversion likelihood, and a concrete *next best action* for the agent.
- **Recommendations**: content-based matching of marketplace inventory
  against the predicted profile, with a match %.
- **Live Leads dashboard** (agencies & owners): everyone engaging with your
  listings, ranked by live intent score, auto-refreshing — the moment a buyer
  favorites your listing or sends an inquiry their score and next-best-action
  update.

Buyers see their own profile under **My Insights**, so the analysis is
transparent.

## Features

- **Three roles** — agencies (multi-listing + marketing suite), owners
  (for-sale-by-owner + leads) and buyers (marketplace, favorites, inquiries,
  personal insights), with role-aware navigation.
- **Marketplace** — all active listings from every agency and owner, with
  full-text and price/beds/type filtered search, favorites and inquiries.
- **Multi-tenant auth** — signup/login with bcrypt-hashed passwords and
  httpOnly session cookies; every user gets an isolated workspace.
- **Property management** — full CRUD for listings: price, beds/baths/sqft,
  type, status (For Sale / Open House / Pending / Sold), photos, features,
  open-house times.
- **6 listing templates** — Just Listed (Modern), Luxury Showcase, Open House
  Alert, Price Drop, Just Sold, and Minimal Clean. Each renders a branded
  visual card *and* auto-generates captions tuned per platform (tone,
  hashtags, emoji, character limits — e.g. X is kept under 280 chars,
  Instagram gets a hashtag block).
- **Simultaneous posting** — select any combination of connected platforms
  and one click publishes to all of them in parallel (`Promise.all` across
  platform adapters), with per-platform success/failure tracking and retry.
- **Scheduling** — queue a post for a future date/time; a background
  scheduler publishes it automatically.
- **Post history** — every publish with per-platform status, live post links
  and error messages.
- **Dashboard** — listings, connected accounts, published/scheduled counts
  and recent activity.

## Social integrations: demo vs. live mode

Out of the box every platform runs in **demo mode**: publishing is simulated
(realistic latency + fake post URLs) so the entire pipeline — composer,
simultaneous fan-out, scheduling, history, retries — works without any API
keys.

To publish for real, set the relevant environment variables and restart; the
adapter for each platform switches to **live mode** automatically:

| Platform | Env vars | API used |
|---|---|---|
| Facebook | `FB_PAGE_ID`, `FB_PAGE_TOKEN` | Graph API page photos/feed |
| Instagram | `IG_USER_ID`, `IG_ACCESS_TOKEN` | Graph API media container → publish |
| X / Twitter | `TWITTER_BEARER_TOKEN` (OAuth2 user context) | `POST /2/tweets` |
| LinkedIn | `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN` | `ugcPosts` |

Mixed mode is fine — e.g. live Facebook + demo LinkedIn.

## Architecture

```
propflow/
├── server.js            Express app: static frontend + /api + scheduler
├── src/
│   ├── db.js            SQLite schema (better-sqlite3, WAL)
│   ├── auth.js          Sessions, bcrypt, auth middleware
│   ├── routes.js        REST API (auth, properties, accounts, templates, posts)
│   ├── templates.js     Template definitions + per-platform caption builders
│   ├── social.js        Platform adapters + simultaneous publisher
│   ├── intent.js        Real-time intent scoring, predictions, recommendations, leads
│   ├── scheduler.js     Background job for scheduled posts
│   └── seed.js          Demo workspace seeding
└── public/              Single-page app (vanilla JS, no build step)
    ├── index.html
    ├── app.js
    └── styles.css
```

### Key API endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` / `login` / `logout` | Authentication |
| `GET/POST/PUT/DELETE` | `/api/properties[/:id]` | Listing CRUD |
| `GET/POST/DELETE` | `/api/accounts[/connect]` | Social account connections |
| `GET` | `/api/templates` | Template catalog |
| `POST` | `/api/templates/preview` | Generate per-platform captions |
| `POST` | `/api/posts` | Publish now (parallel) or schedule |
| `POST` | `/api/posts/:id/publish` | Retry failed targets |
| `GET` | `/api/dashboard` | Workspace stats |
| `GET` | `/api/market` | Browse/search all active listings (records intent signals) |
| `POST` | `/api/market/:id/inquire` | Send an inquiry to the lister |
| `GET/POST/DELETE` | `/api/favorites[/:propertyId]` | Saved properties |
| `GET` | `/api/inquiries` | Inquiries received (your listings) and sent |
| `POST` | `/api/events` | Behavioral signal ingestion (views, dwell time) |
| `GET` | `/api/intent/me` | Your live intent profile + recommendations |
| `GET` | `/api/leads` | Live leads with intent profiles (agency/owner) |
