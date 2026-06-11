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

A demo workspace is seeded on first boot:

> **Email:** `demo@propflow.io` · **Password:** `demo1234`

It comes with 4 sample properties, 3 connected social accounts and is ready
to publish immediately.

## Features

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
