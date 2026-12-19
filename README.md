# Intervallwerk

[![CI](https://github.com/mla157/intervallwerk/actions/workflows/ci.yml/badge.svg)](https://github.com/mla157/intervallwerk/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff5a1f.svg)](LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-131411.svg)](package.json)
[![Status: early MVP](https://img.shields.io/badge/status-early%20MVP-a96207.svg)](#roadmap-and-testing)

**Your intervals, in gear.** · *Dein Training. In Gang gebracht.*

Intervallwerk is a single-athlete, self-hosted, recovery-aware AI endurance coach on top of [Intervals.icu](https://intervals.icu). It closes the coaching loop: sync activities, wellness and calendar → assess readiness → plan the next weeks (up to 16 weeks) → review and approve → publish structured workouts to Intervals.icu → review what actually happened. A deterministic training engine owns load math, recovery scoring and safety limits; an optional LLM (your own key or a local model) powers the coach chat, interprets questions and can add a structured change proposal — it never calculates training load and never writes to Intervals.icu on its own.

**Status: early MVP / public preview (`v0.1.0`).** The coaching loop works against the seeded demo workspace and the unit/integration suite. Syncing, publishing and live AI provider calls have not yet been broadly battle-tested against real accounts, and some items in [`PLAN.md`](PLAN.md) may arrive in later phases. Nothing in this app is medical advice.

[Features](#features-mvp-scope) · [Quick start](#quick-start-docker-compose) · [Screenshots](#design--brand) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

**Why "Intervallwerk"?** The name combines German *Intervall* (interval) and *Werk* (work, workshop, gear). It reads as "interval work" in English, and *Werk* also evokes a workshop where training is built and put into gear — hence the tagline *Your intervals, in gear.*

![Intervallwerk Today view — readiness cockpit, weather and today's plan](docs/screenshots/today.png)

## Design & brand

Intervallwerk uses a **Werkstatt** design system: graphite instrument panels on a warm paper canvas with signal-orange accents, pairing German workshop precision with cycling telemetry.

- **Logo — the interval W.** Four rounded efforts separated by recovery gaps, rising left to right. The mark works from the 16px favicon (`apps/web/src/app/icon.svg`) to the sign-in panel and is paired with the Archivo wordmark (`Intervall` + orange `werk`). Source: `apps/web/src/components/Icons.tsx` (`LogoMark`) and `apps/web/src/components/Brand.tsx`; standalone vectors: `docs/brand/logo-mark.svg` (orange tile), `logo-mark-dark.svg` (graphite tile) and `logo-mark-glyph.svg` (glyph only); GitHub social preview: `docs/brand/social-preview.png`.
- **Palette.** Warm paper `#F3F0E8`, carbon `#131411`, signal orange `#FF5A1F` as the primary accent, with semantic green / amber / red / petrol / violet reserved for state. Tokens are defined once in `apps/web/src/app/globals.css`.
- **Type.** Archivo for display headings and numerals, Instrument Sans for body text, JetBrains Mono for labels, metrics and metadata. All three are self-hosted at build time via `next/font/google` — no runtime requests to Google.
- **Layout.** A graphite sidebar (navigation, manual-publish reminder, live connection pills) frames a paper canvas; the Today readiness panel is a dark "cockpit" card with a grid motif, while planning, goals, history, chat, settings and onboarding use light surfaces with clear manual-approval cues and a responsive mobile layout.
- **Screenshots.** `docs/screenshots/today.png`, `plan.png`, `goals.png` and `login.png` are captured from the seeded demo workspace.

## Features (MVP scope)

- **16-week planner** — detailed horizons of 1–16 weeks (hard cap 16), default rolling 2 weeks of concrete workouts plus a 16-week block/phase overview. Plans periodize around A/B/C events and performance goals; if your A event is further than 16 weeks away, the window stops at 16 weeks and rolls forward.
- **Two-way event goals** — race/event goals are read from your Intervals.icu calendar (`RACE_A`, `RACE_B`, `RACE_C` events, synced up to 12 months ahead) and shown on the Goals page. Event goals you add there are written back to Intervals.icu and can be edited or removed from the page while they remain app-owned; races created elsewhere stay read-only. Performance and consistency goals remain coach-only local goals.
- **All sports, cycling flagship** — structured templates for cycling (deepest catalog), running, swimming, rowing, strength and generic endurance/cross-training. Any other Intervals.icu activity type can still be scheduled and load-managed.
- **Manual-approval write-back** — workouts are rendered to native Intervals.icu workout text, validated, previewed and published only when you click **Approve & publish**. There is no auto-publish mode; only app-owned events are updated or deleted, and external/athlete-created events are treated as read-only constraints.
- **Readiness & daily adaptation** — an explainable readiness score from HRV, resting HR, sleep, subjective data and load context, with confidence levels and a quick check-in fallback. It proposes *keep / ease / swap / rest* within hard guardrails; your override is logged.
- **Weekly roll-forward** — drafts the next week and tops up the rolling horizon (default plan day Sunday evening, configurable), respecting locked weeks, fixed sessions and the 16-week cap. Drafting never writes to Intervals.icu.
- **WeatherAdjustments** — combines your Intervals.icu forecast with manual weather tags and deterministic, sport-aware heat, cold, wind, rain, snow/ice and storm rules. Proposals cover advisory, extended warm-up, intensity cap, cooler/safer time slot, indoor variant, shortened session, downgraded endurance, day swap or rest — always proposals, never auto-published. Fixed sessions only receive an advisory.
- **Fixed sessions** — group rides, commutes, club swims and other anchors are locked, counted toward load and hard-day budgets, and the rest of the week is planned around them.
- **Time and indoor/outdoor variants** — every template scales to the time you actually have ("Fit my time" 30/45/60/90 min variants) and renders for trainer/Zwift or outdoor roads.
- **Post-workout feedback** — planned vs actual comparison, actual weather summary and a 15-second survey (completion, RPE, feel, pain/niggle flag, note); a pain flag feeds next-day readiness and blocks intensity, while other feedback is stored for progression review and coach context.
- **Coach chat** — context-aware chat that can only propose changes; proposals appear as before/after diff cards and need your approval and manual publish.
- **Audit log & explainability** — every plan, adaptation, override, approval and calendar write is recorded: what changed, why, and on which data and rules it was based; AI token usage is tracked in Settings.
- **Bring your own AI — or none** — OpenCode Go via the optional companion `go-proxy` (a separate project, not included in this repository), OpenCode Console (pay-as-you-go), any OpenAI-compatible API, or local Ollama. Without an AI provider, planning, readiness, weather rules, manual publishing, chat summaries and command-based proposals still work.
- **Single-admin self-hosting** — encrypted secret storage, local SQLite, data export and connection secrets never leave the server, Docker Compose, MIT license, no telemetry.

## Quick start (Docker Compose)

Requirements: Docker Engine with Compose v2. Node.js is only needed for local development.

```sh
cp .env.example .env        # optional: set APP_SECRET and APP_PORT
docker compose up -d --build
```

Then open <http://localhost:3000> (or `http://localhost:<APP_PORT>`):

1. Create your admin password.
2. Connect Intervals.icu with your personal API key (see [Intervals.icu setup](#intervalsicu-setup)).
3. Choose an AI provider and model, or skip AI to use the deterministic engine (see [AI providers](#ai-providers)). For **OpenCode Go**, start the optional companion proxy first and include `docker-compose.go-proxy.yml` (see [OpenCode Go via the companion go-proxy](#opencode-go-via-the-companion-go-proxy-optional)); OpenCode Console, generic OpenAI-compatible providers and Ollama work without it.
4. Follow the onboarding steps (sports, goals, availability, plan horizon) and generate your first plan.

Useful commands:

```sh
docker compose logs -f app   # follow logs
docker compose ps            # service status
docker compose up -d --build # rebuild and restart after pulling changes
docker compose down          # stop (data stays in the intervallwerk-data volume)
```

Compose runs a single **`app`** service (container `intervallwerk`):

- **`app`** — Next.js UI, API routes and in-process scheduler. Published on `${APP_PORT:-3000}:3000`, with the `intervallwerk-data` volume at `/data` (`DATA_DIR=/data`) and `GO_PROXY_URL` defaulting to `http://host.docker.internal:8080/v1`. `extra_hosts: host.docker.internal:host-gateway` lets that name resolve on Linux too; on Docker Desktop it reaches the host-loopback proxy directly, while on Linux a shared Docker network with the proxy is the reliable path (see below).
- **No proxy is bundled.** The optional OpenCode Go companion proxy (`go-proxy`) is a separate, generic project with its own repository, Dockerfile, Docker Compose and tests; it is not included in this repository. This repo's Compose has no `go-proxy` service, container or network, and the app does not `depends_on` it. `docker-compose.go-proxy.yml` is an optional override that attaches the app to a companion-provided Docker network named `go-proxy`.

The app's `/health` endpoint reports app id `intervallwerk`.

### Configuration

`.env.example` contains app settings only. The optional companion proxy has its own environment variables and `.env`/Compose setup (see [OpenCode Go via the companion go-proxy](#opencode-go-via-the-companion-go-proxy-optional) and the companion project's README).

| Variable | Where | Purpose |
|---|---|---|
| `APP_PORT` | `.env` | Host port for the web UI (default `3000`). |
| `APP_SECRET` | `.env` → `app` | Optional secret for encrypting stored credentials (AES-256-GCM). If empty, the app generates one on first start and stores it in `DATA_DIR`. Generate with `openssl rand -hex 32`. |
| `DATA_DIR` | compose (`app`) | SQLite and runtime data directory: `/data` in Docker, `.data` by default locally. |
| `GO_PROXY_URL` | compose (`app`), optional `.env` override | Base URL the app uses for OpenCode Go through the companion proxy. Compose defaults to `http://host.docker.internal:8080/v1`; local dev defaults to `http://localhost:8080/v1` when unset. |
| `ALLOW_LOCAL_AI` | compose (`app`) | Set to `true` to permit private/local AI base URLs such as Ollama. Blocked by default. |
| `ENABLE_SCHEDULER` | compose (`app`) | Optional; set to `false` to disable the in-process scheduler. |

Proxy settings such as `HOST`, `PORT`, `UPSTREAM`, `GO_SESSION_ID`, `PROXY_USER_AGENT`, `MAX_BODY_BYTES` and `UPSTREAM_TIMEOUT_MS` belong to the companion proxy project, not to this repository. For OpenCode Console through the proxy, set the proxy's `UPSTREAM=https://opencode.ai/inference/openai/v1`.

### Local development

Requirements: Node.js >= 22 (the app uses the built-in `node:sqlite` and `fetch`).

```sh
npm install
npm run dev                # Next.js dev server on http://localhost:3000, data in .data/
```

In local development the OpenCode Go provider defaults to `GO_PROXY_URL` or `http://localhost:8080/v1`; start the companion proxy from its own checkout (`npm start`) only if you want that provider. All other providers — OpenCode Console, generic OpenAI-compatible, Ollama — work without the proxy.

```sh
npm test            # unit tests (core + integrations)
npm run typecheck   # TypeScript checks across all workspaces
npm run build       # production build of apps/web
npm run start       # serve the production build on http://localhost:3000
```

The companion proxy has its own test suite in its repository (`npm test` / `npm run check`).

Optional demo workspace (no Intervals.icu or AI keys needed — synthetic athlete, 4-week draft plan, readiness snapshot and a heat-wave forecast; **clears local data first**):

```sh
npm run seed:demo   # writes apps/web/.data (or DATA_DIR) and prints the demo login password
npm run dev         # sign in with password demo-password-123
```

The demo workspace marks Intervals.icu as connected with a placeholder key, so draft generation, readiness, weather proposals, feedback and chat proposals work locally; syncing or publishing to Intervals.icu requires a real key in Settings.

## OpenCode Go via the companion go-proxy (optional)

**What it is.** OpenCode Go expects a stable session header and a client that identifies itself honestly. `go-proxy` is a generic, dependency-free Node >= 22 header-injecting reverse proxy for OpenCode Go and OpenAI-compatible upstreams. It is maintained as a **separate companion project** in its own repository (own README, Dockerfile, `docker-compose.yml` and tests) and is **not part of this repository, not bundled in this repo's Docker Compose, and not required** for any other AI provider. Run it from your own checkout of that project.

**What it does.**

- Forwards `/v1/...` to `UPSTREAM` (default `https://opencode.ai/inference/go/openai/v1`).
- Preserves the caller's `Authorization` header per request — the proxy never stores keys.
- Sets `x-opencode-session` from `GO_SESSION_ID` (default `ses_go_proxy_01`) and replaces `User-Agent` with `PROXY_USER_AGENT` (default `go-proxy/1.0`).
- Exposes `/health`, enforces body-size and timeout limits, and logs no request bodies or headers.

**Start it.** From the companion project's checkout:

```sh
# Bare Node: defaults HOST=127.0.0.1, PORT=8080
npm start        # or: node server.js

# Docker Compose: publishes 127.0.0.1:8080:8080; creates the Docker network "go-proxy"
docker compose up -d --build
```

Proxy defaults: `HOST=127.0.0.1` (bare Node), `PORT=8080`, `UPSTREAM=https://opencode.ai/inference/go/openai/v1`, `GO_SESSION_ID=ses_go_proxy_01`, `PROXY_USER_AGENT=go-proxy/1.0`; `MAX_BODY_BYTES` and `UPSTREAM_TIMEOUT_MS` tune the limits.

**How Intervallwerk reaches it.**

- **Docker Compose, any OS (recommended):** start the companion proxy first (its Compose file creates a fixed-name Docker network `go-proxy`), then start Intervallwerk with the optional override file included in this repo:

  ```sh
  # 1) In the companion go-proxy checkout:
  docker compose up -d --build

  # 2) In this repository:
  docker compose -f docker-compose.yml -f docker-compose.go-proxy.yml up -d --build
  ```

  The override attaches `app` to the companion's external `go-proxy` network and sets `GO_PROXY_URL=http://go-proxy:8080/v1`. Plain `docker compose up -d --build` (without the override) stays a single-service app deployment with no proxy dependency.
- **Docker Desktop (Windows/macOS), without the override:** `GO_PROXY_URL` defaults to `http://host.docker.internal:8080/v1`, which reaches the host-loopback port published by the companion's Compose file. In the AI settings, leave the base URL blank to use `GO_PROXY_URL`, or enter a URL to override it.
- **Local dev:** `GO_PROXY_URL` or `http://localhost:8080/v1` when unset; start the companion proxy from its checkout.
- **OpenCode Console through the proxy:** set the proxy's `UPSTREAM=https://opencode.ai/inference/openai/v1` instead of the Go upstream.
- Keep `GO_SESSION_ID` constant so routing and prompt cache stay warm. It is not an API key.

**Security model.** Bare Node binds to `127.0.0.1` by default, and the proxy's Docker Compose publishes only `127.0.0.1:8080:8080`. API keys pass through per request in the `Authorization` header and are never baked into images or stored by the proxy; request bodies and headers are not logged. Intervallwerk itself still encrypts the saved key at rest.

> **OpenCode Go caveat:** Go is intended for coding agents, and OpenCode monitors Go traffic for abuse; plan allowances and rules may change. Using it for coaching chat is at your discretion. For zero ambiguity, choose **OpenCode Console** (pay-as-you-go) or **Ollama** — switching providers is just a settings change.

## Intervals.icu setup

1. Sign in to Intervals.icu and open **Settings → Developer Settings** to copy your personal API key (create one if needed).
2. In Intervallwerk, paste the key into the Intervals.icu connection settings (onboarding or Settings page) and connect. The app authenticates with HTTP Basic (`API_KEY:<key>`) and uses athlete id `0`, which always refers to the key's owner.
3. Treat the key like a password. It is encrypted at rest and never shown in full again after saving; revoke it in Intervals.icu if it leaks. **Never paste API keys into issues, logs or screenshots.**

Caveats to know before connecting:

- **Strava-sourced activities are empty stubs through the API.** Connect your devices/platforms (Garmin, Wahoo, Zwift, Polar, ...) directly to Intervals.icu instead of routing them through Strava.
- **Garmin data may be restricted** depending on current Garmin/Intervals.icu agreements; activity `source` metadata and stub notices are surfaced where relevant.
- **Two-way event goals:** race/event goals on the Goals page are read from Intervals.icu calendar events (`RACE_A` / `RACE_B` / `RACE_C`). Adding an event goal writes a `RACE_*` event to Intervals.icu; app-added goals can be edited or removed from the page. Externally created races are read-only in the app (edit them in Intervals.icu). Performance/consistency goals stay local.
- **Single athlete only.** Personal API keys are meant for your own data. A multi-user or hosted service would require OAuth and is not supported.
- **Rate limits** apply (about 5,000 requests/day and 2,500 per 15 minutes for API-key callers). The app caches locally and backs off on `429`/`Retry-After`.

## AI providers

Configure the provider, key and model in the app's AI settings (onboarding or Settings page). Keys are sent only from the server, never to the browser.

| Provider | Base URL | Key | Notes |
|---|---|---|---|
| **OpenCode Go** (default with the companion proxy) | `http://host.docker.internal:8080/v1` in Docker (the compose `GO_PROXY_URL` default, or your `GO_PROXY_URL` override; blank in the UI uses it); `http://localhost:8080/v1` in local dev | OpenCode Go key | Requires the optional companion `go-proxy` project, which adds `x-opencode-session` and an honest client User-Agent. Suggested default model `deepseek-v4.1-flash`. Keep `GO_SESSION_ID` constant. |
| **OpenCode Console** (pay-as-you-go) | `https://opencode.ai/inference/openai/v1` | OpenCode Console balance key | Direct connection, no proxy needed, no session header, no Go usage-policy ambiguity. Can also run through the companion proxy by setting its `UPSTREAM`. |
| **Generic OpenAI-compatible** | Provider's OpenAI-compatible URL (OpenAI, OpenRouter, Groq, a gateway, ...) | Provider key | Choose a model that supports JSON/tool use. |
| **Ollama (local)** | `http://localhost:11434/v1` for local dev; `http://host.docker.internal:11434/v1` from the Docker app | none | Set `ALLOW_LOCAL_AI=true` in the `app` environment. Compose already maps `host.docker.internal` to the host gateway (`extra_hosts`), so this works on Linux too. Expect slower or less consistent structured output. |

**Keys and fallback.** All AI keys are stored server-side and encrypted at rest; the browser never receives the stored key. If no AI provider is configured, or the provider fails/times out/returns invalid output, the deterministic engine takes over: templates plan the sessions, rules explain readiness and weather, and manual publishing keeps working. AI is an enhancement, not a dependency.

## Security, privacy and data

- **Local by design.** Your activities, wellness, plans, chat history and settings live in a local SQLite database under `DATA_DIR` (`/data` in Docker, `.data` locally). No telemetry or analytics are sent anywhere.
- **Secrets encrypted at rest.** The Intervals.icu API key and AI provider keys are encrypted with AES-256-GCM using a key derived from `APP_SECRET` (or a generated secret stored in `DATA_DIR`), and are redacted from logs. After saving, the UI only indicates that a key is stored and never displays it again.
- **Back up the data volume and the secret together.** The data lives in the `intervallwerk-data` volume. Stop the `app` service for a consistent snapshot, for example:

  ```sh
  docker compose stop app
  docker compose cp app:/data ./intervallwerk-data-backup
  docker compose start app
  ```

  Keep `APP_SECRET` somewhere safe and separate from backups. If you set `APP_SECRET` yourself, a restored database needs the same value to decrypt saved API keys; if you left it empty, the generated secret lives inside the data directory and is included in a volume backup.
- **Export and disconnect.** The app provides a full local JSON export (without secrets; app id `intervallwerk`, filename `intervallwerk-export-YYYY-MM-DD.json`) and a one-click Intervals.icu disconnect in Settings. To erase everything, stop the app and remove the data directory or Docker volume (`docker compose down -v`). Revoke the Intervals.icu key in Intervals.icu as well when disconnecting for good.
- **Do not expose the app directly to the public internet.** Run it on your LAN/VPN, or put it behind an HTTPS reverse proxy that provides authentication. You are the operator of your self-hosted instance and control its data; there is no hosted service.
- **Not medical advice.** Readiness, illness and weather guidance are heuristics, not diagnosis or treatment. AI can make mistakes — review every plan, adjustment and message before publishing. Every Intervals.icu write requires explicit manual approval, and there is no auto-publish mode. Consult a qualified professional when appropriate.

## WeatherAdjustments caveats

- Forecasts come from the forecast location(s) you configure in **Intervals.icu** (OpenWeather via Intervals.icu); select the training location in the app's weather settings. Without a forecast location the app shows a notice instead of guessing.
- Intervals.icu's published weather-forecast schema is incomplete, so the app parses forecast responses defensively, tolerates missing or partial fields, and only evaluates days that are actually inside the usable forecast window. If feels-like temperature is missing it falls back conservatively and lowers confidence.
- When no forecast is available (or the API errors), planning is never blocked: enter one-tap **manual weather tags** (hot, very hot, cold/freezing, windy, rain, storm/lightning, ice, poor air) and the same deterministic rule engine evaluates them. Manual overrides expire at the end of the local day and are logged.
- Weather can only keep, ease, relocate, shorten or downgrade a session — never upgrade it or add load. Readiness and weather are combined with the **most restrictive** outcome winning. Fixed sessions are never moved or edited and receive an advisory only.
- Forecast changes for published sessions are **proposals** with explanations, resolved by manual approval. If the forecast improves, an advisory clears, but a published change is only reverted through another approval.
- Thresholds are coaching heuristics, not medical advice. Lightning and ice rules are deliberately conservative; you remain responsible for your own safety decisions.

## Architecture

```mermaid
flowchart LR
  B["Browser"] --> APP["Next.js app<br/>UI · API · in-process scheduler"]
  APP --> DB[("SQLite<br/>DATA_DIR / intervallwerk-data")]
  APP --> ICU["Intervals.icu REST API"]
  APP -->|"OpenCode Go (optional)"| GP["Companion go-proxy<br/>(separate project)"]
  GP --> OCG["opencode.ai inference gateway"]
  APP -->|"OpenCode Console · OpenAI-compatible"| EXT["AI provider APIs"]
  APP -->|"ALLOW_LOCAL_AI=true"| OL["Ollama / local model"]
```

The companion go-proxy lives in its own separate project/repository and is never started by this repo's Docker Compose. The app's `/health` endpoint reports app id `intervallwerk`.

Repository layout (root workspace package `intervallwerk`; workspaces `@intervallwerk/core`, `@intervallwerk/integrations`, `@intervallwerk/web`):

```text
apps/web/                 Next.js App Router UI, server actions, API routes and in-process scheduler
packages/core/            Deterministic engine: readiness, 16-week planner, load model, workout catalog/renderer, weather rules
packages/integrations/    Intervals.icu client, weather parsing, AI provider layer and go-proxy client
Dockerfile                Multi-stage Next.js standalone image for the app
docker-compose.yml        single app service, intervallwerk-data volume
docker-compose.go-proxy.yml  Optional override: attaches app to the companion's external go-proxy network
.env.example              Compose environment template (app settings, no secrets)
docs/screenshots/         Demo-workspace screenshots referenced from this README
PLAN.md                   Product & build plan: architecture, guardrails, roadmap, decisions, disclaimers
MARKET_RESEARCH.md        Competitor scan, feature-gap register and follow-up backlog
```

Not in this repository: the optional companion proxy `go-proxy`, a separate project with its own git repository, README, Dockerfile, Docker Compose file and tests.

## Roadmap and testing

- **Status:** `v0.1.0` is an early MVP / public preview. See [`CHANGELOG.md`](CHANGELOG.md) for what is included and what is still rough.
- Delivery phases (Phase 0–5), exit criteria and the release checklist live in [`PLAN.md`](PLAN.md) §8–§9; locked decisions and defaults are in §11.
- Follow-up ideas (v1.1+ candidate features, competitor gaps and prioritization) are collected in [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md).
- Commands: `npm ci`, `npm test`, `npm run typecheck`, `npm run build`, `npm run start`. CI runs typecheck, unit tests, the production build and a Docker image build on every push and pull request.
- The companion proxy has its own tests in its own project (`npm test` / `npm run check`).

Release checks: `v0.1.0` passed typecheck, 95 unit tests (50 core + 45 integrations), the production build, a standalone fresh-install browser pass and a seeded functional/browser pass on desktop and mobile. Docker Compose and live Intervals.icu/AI credentials were not executed in the maintainer's local environment; CI builds the Docker image.

## Contributing, security & community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request; bugs and feature requests use the issue templates.
- Questions, ideas and show-and-tell are welcome in [GitHub Discussions](https://github.com/mla157/intervallwerk/discussions).
- Report security issues privately as described in [`SECURITY.md`](SECURITY.md) — never open a public issue containing API keys, tokens or personal health data.
- Version history is in [`CHANGELOG.md`](CHANGELOG.md); participation is governed by our [`Code of Conduct`](CODE_OF_CONDUCT.md).

## License

Released under the [MIT License](LICENSE).

Intervallwerk is an independent project and is **not affiliated with, sponsored or endorsed by Intervals.icu**. "Intervals.icu" is used only to describe compatibility and integration. Other product names and trademarks belong to their respective owners.
