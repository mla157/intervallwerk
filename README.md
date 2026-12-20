# Intervallwerk

[![CI](https://github.com/mla157/intervallwerk/actions/workflows/ci.yml/badge.svg)](https://github.com/mla157/intervallwerk/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff5a1f.svg)](LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-131411.svg)](package.json)
[![Status: early MVP](https://img.shields.io/badge/status-early%20MVP-a96207.svg)](#roadmap-and-testing)

**Your intervals, in gear.** · *Dein Training. In Gang gebracht.*

Intervallwerk is a free, self-hosted, recovery-aware AI endurance coach for [Intervals.icu](https://intervals.icu). It closes the coaching loop: sync activities, wellness and calendar → assess readiness → plan up to 16 weeks ahead → review and approve → publish structured workouts to Intervals.icu → learn from what actually happened.

A deterministic training engine owns load math, recovery scoring and safety limits. An optional LLM (your own key or a local model) powers coach chat and structured proposals — it never calculates training load and never writes to Intervals.icu on its own.

**Status: early MVP / public preview (`v0.1.0`).** The coaching loop works against the seeded demo workspace and the test suite; syncing, publishing and live AI calls still need broader real-world testing. Nothing here is medical advice.

[Website](https://intervallwerk.de) · [Features](#features) · [Quick start](#quick-start) · [Screenshots & design](#design--brand) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

![Intervallwerk Today view — readiness cockpit, weather and today's plan](docs/screenshots/today.png)

## Features

- **16-week planner** — pick any horizon from 1 to 16 weeks (hard cap 16), with periodization around A/B/C events, recovery weeks, taper and a rolling weekly window. Plans stay local as drafts until you approve them.
- **Two-way goals** — event goals are read from your Intervals.icu calendar (`RACE_A/B/C`, up to 12 months ahead). Event goals you add on the Goals page are written back and can be edited or removed there; externally created races stay read-only. Performance and consistency goals stay local.
- **All sports, cycling flagship** — structured templates for cycling (deepest catalog), running, swimming, rowing, strength and generic endurance, plus scheduling for any other Intervals.icu activity type.
- **Manual approval, always** — there is no auto-publish mode. Workouts are rendered to native Intervals.icu workout text, validated and published only when you click **Approve & publish**; only app-owned events are ever updated or deleted.
- **Readiness & daily adaptation** — an explainable score from HRV, resting HR, sleep, load context and a quick check-in, with confidence levels and proposals to *keep / ease / swap / rest* within guardrails. Manual overrides are logged.
- **WeatherAdjustments** — deterministic, sport-aware heat, cold, wind, rain, snow/ice and storm rules using the Intervals.icu forecast or manual weather tags. Proposals only (advisory, warm-up, intensity cap, safer slot, indoor variant, shorten, downgrade, swap, rest); fixed sessions get an advisory only.
- **Real life built in** — fixed sessions (group rides, commutes, club swims) are locked and planned around, "Fit my time" re-renders a session for 30–120 minutes, every template has indoor/outdoor variants, and weekly roll-forward tops up drafts without publishing.
- **Feedback that shapes the plan** — planned vs actual comparison, weather summary and a 15-second post-workout survey. A pain flag feeds next-day readiness and blocks intensity; other feedback informs progression.
- **Coach chat with proposals** — ask about readiness, weather, goals or your plan. Change requests become before/after proposals that need your approval; without AI you still get deterministic summaries and command-based proposals.
- **Bring your own AI — or none** — use OpenCode Console, any OpenAI-compatible API, local Ollama, or OpenCode Go. No provider? Templates, readiness, weather rules, publishing, summaries and proposals still work.
- **Private & self-hosted** — single-athlete install, local SQLite, AES-256-GCM encrypted keys, JSON export, an audit log of every decision and write, and zero telemetry. MIT licensed.

## Quick start

### Docker Compose

Requirements: Docker Engine with Compose v2. A prebuilt multi-arch image (`linux/amd64`, `linux/arm64`) is published to GitHub Container Registry as `ghcr.io/mla157/intervallwerk`.

```sh
cp .env.example .env        # optional: APP_PORT, APP_SECRET, TZ, INTERVALLWERK_VERSION
docker compose pull app     # pulls ghcr.io/mla157/intervallwerk:latest
docker compose up -d
```

Open <http://localhost:3000> (or `http://localhost:<APP_PORT>`), then:

1. Create your admin password.
2. Connect Intervals.icu with your personal API key (see [Intervals.icu setup](#intervalsicu-setup)).
3. Choose an AI provider and model, or skip AI to use the deterministic engine (see [AI providers](#ai-providers)).
4. Follow the onboarding steps (sports, goals, availability, horizon) and generate your first plan.

Prefer building from source? `docker compose up -d --build` builds the image locally instead.

Compose runs a single `app` service (project/container `intervallwerk`) with the `intervallwerk-data` volume mounted at `/data`. Pin a release with `INTERVALLWERK_VERSION=0.1.0` in `.env`.

```sh
docker compose logs -f app                    # follow logs
docker compose ps                             # service status (health check included)
docker compose pull && docker compose up -d   # update to the newest image
docker compose down                           # stop (data stays in the intervallwerk-data volume)
```

**Homelab?** See [`docs/HOMELAB.md`](docs/HOMELAB.md) for a standalone Compose file, reverse proxy examples (Caddy, Traefik, nginx), backups, Ollama, ARM NAS notes, timezone and troubleshooting.

### Local development

Requirements: Node.js >= 22 (`node:sqlite` and `fetch` are built in).

```sh
npm ci
npm run seed:demo   # optional synthetic demo workspace (clears local data first)
npm run dev         # http://localhost:3000, data in apps/web/.data
```

Demo sign-in: `demo-password-123`. The demo workspace marks Intervals.icu as connected with a placeholder key, so planning, readiness, weather proposals, feedback and chat proposals work without credentials; real sync and publishing need your own key in Settings.

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js dev server on port 3000 |
| `npm run seed:demo` | Reset local data to the synthetic demo workspace |
| `npm test` | Unit tests (`@intervallwerk/core` + `@intervallwerk/integrations`) |
| `npm run typecheck` | TypeScript checks across all workspaces |
| `npm run build` / `npm run start` | Production build / serve it on port 3000 |

### Configuration

| Variable | Where | Purpose |
|---|---|---|
| `APP_PORT` | `.env` | Host port for the web UI (default `3000`). |
| `APP_SECRET` | `.env` → `app` | Optional secret for encrypting stored credentials (AES-256-GCM). If empty, the app generates one on first start and stores it in `DATA_DIR`. Generate with `openssl rand -hex 32`. |
| `TZ` | `.env` → `app` | Local timezone for "today", check-ins and the scheduler (IANA name; Compose defaults to `Europe/Berlin`). |
| `INTERVALLWERK_VERSION` | `.env` | Container image tag to pull (default `latest`; pin e.g. `0.1.0` for reproducible deployments). |
| `DATA_DIR` | compose (`app`) | SQLite and runtime data directory: `/data` in Docker, `.data` locally by default. |
| `ALLOW_LOCAL_AI` | compose (`app`) | Set to `true` to permit private/local AI base URLs such as Ollama. Blocked by default. |
| `ENABLE_SCHEDULER` | compose (`app`) | Optional; set to `false` to disable the in-process scheduler. |

## Design & brand

Intervallwerk uses a **Werkstatt** design system: graphite instrument panels on a warm paper canvas with signal-orange accents — German workshop precision meets cycling telemetry.

- **Logo — the interval W.** Four rounded efforts separated by recovery gaps, rising left to right. The Archivo wordmark pairs `Intervall` with an orange `werk`. Sources: `apps/web/src/components/Icons.tsx` (`LogoMark`), `Brand.tsx` and the favicon `apps/web/src/app/icon.svg`; standalone vectors and usage notes live in [`docs/brand/`](docs/brand/), along with the GitHub social card (`social-preview.png`).
- **Palette & type.** Warm paper `#F3F0E8`, carbon `#131411`, signal orange `#FF5A1F`, with semantic colours reserved for state. Archivo (display), Instrument Sans (text) and JetBrains Mono (data/labels) are self-hosted at build time via `next/font` — no runtime requests to Google. Tokens live in `apps/web/src/app/globals.css`.
- **In the app.** A graphite sidebar frames a paper canvas; Today's readiness panel is a dark "cockpit" card, while planning, goals, history, chat, settings and onboarding stay light, calm and approval-focused on desktop and mobile.
- **Screenshots** from the seeded demo workspace: [`today.png`](docs/screenshots/today.png), [`plan.png`](docs/screenshots/plan.png), [`goals.png`](docs/screenshots/goals.png), [`login.png`](docs/screenshots/login.png).

## AI providers

Configure provider, key and model in the app's AI settings (onboarding or Settings). Keys stay on the server and are sent only to the provider you configure.

| Provider | Base URL | Key | Notes |
|---|---|---|---|
| **OpenCode Console** (pay-as-you-go) | `https://opencode.ai/inference/openai/v1` | Console balance key | Direct OpenAI-compatible inference; no session header required. |
| **Generic OpenAI-compatible** | Provider's OpenAI-compatible URL (OpenAI, OpenRouter, Groq, a gateway, ...) | Provider key | Pick a model that supports JSON/tool use. |
| **Ollama (local)** | `http://localhost:11434/v1` locally; `http://host.docker.internal:11434/v1` in Docker | none | Set `ALLOW_LOCAL_AI=true` in the app environment. Expect slower or less consistent structured output. |
| **OpenCode Go** (optional) | Enter the URL of your header-injecting proxy in AI settings, or set `GO_PROXY_URL` (default `http://host.docker.internal:8080/v1` in Docker, `http://localhost:8080/v1` locally) | OpenCode Go key | OpenCode Go expects a stable `x-opencode-session` header and an honest client identifier; the proxy adds them. Suggested model `deepseek-v4.1-flash`. |

> **OpenCode Go caveat:** Go is intended for coding agents and traffic is monitored for abuse; allowances and rules may change. For zero ambiguity, choose **OpenCode Console** or **Ollama** — switching providers is a settings change.

**No AI? No problem.** All keys are stored server-side and encrypted at rest; the browser never receives them. If no provider is configured, or it fails, times out or returns invalid output, the deterministic engine takes over: templates plan the sessions, rules explain readiness and weather, chat falls back to summaries and command-based proposals, and manual publishing keeps working. AI is an enhancement, not a dependency.

## Intervals.icu setup

1. Sign in to Intervals.icu and open **Settings → Developer Settings** to copy your personal API key.
2. In Intervallwerk, paste it into the connection settings on the onboarding page or in Settings. The app authenticates with HTTP Basic (`API_KEY:<key>`) and uses athlete id `0`, which always refers to the key's owner.
3. Treat the key like a password: it is encrypted at rest and never shown in full again. Revoke it in Intervals.icu if it leaks, and **never paste API keys into issues, logs or screenshots**.

Caveats:

- **Strava-sourced activities are empty stubs through the API.** Connect Garmin, Wahoo, Zwift, Polar and other devices directly to Intervals.icu instead of routing through Strava. Garmin data may be restricted by current agreements; stub notices are surfaced where relevant.
- **Two-way event goals** use `RACE_A` / `RACE_B` / `RACE_C` calendar events. Adding a race on the Goals page writes a `RACE_*` event to Intervals.icu; app-added races can be edited or removed there, while externally created races stay read-only. Performance and consistency goals stay local.
- **Single athlete only.** Personal API keys are meant for your own data; multi-user hosting would require OAuth and is not supported.
- **Rate limits** apply (roughly 5,000 requests/day and 2,500 per 15 minutes for API-key callers). The app caches locally and backs off on `429` / `Retry-After`.

## Security, privacy & data

- **Local by design.** Activities, wellness, plans, chat history and settings live in a local SQLite database under `DATA_DIR` (`/data` in Docker, `.data` locally). No telemetry or analytics are sent anywhere.
- **Secrets encrypted at rest.** The Intervals.icu key and AI provider keys are encrypted with AES-256-GCM using a key derived from `APP_SECRET` (or a generated secret in `DATA_DIR`), redacted from logs, and never sent to the browser after saving.
- **Back up the data volume and `APP_SECRET` together.** Stop the app for a consistent snapshot: `docker compose stop app`, then `docker compose cp app:/data ./intervallwerk-data-backup`, then `docker compose start app`. A restored database needs the same `APP_SECRET` (or the generated secret inside the data directory) to decrypt saved keys.
- **Export, erase, disconnect.** Export all local data as JSON from Settings (secrets excluded), disconnect Intervals.icu with one click, or wipe everything with `docker compose down -v` and revoke the key in Intervals.icu.
- **Don't expose it directly to the public internet.** Run Intervallwerk on your LAN/VPN or behind an HTTPS reverse proxy that provides authentication. You are the operator of your instance and control its data; there is no hosted service.
- **Not medical advice.** Readiness, illness and weather guidance are heuristics, not diagnosis or treatment. AI can make mistakes — review every plan, adjustment and message before publishing, and consult a qualified professional when appropriate.

## WeatherAdjustments caveats

- Forecasts come from forecast locations configured in **Intervals.icu** (OpenWeather via Intervals.icu); pick the training location in the app's weather settings. Without one the app shows a notice instead of guessing.
- Intervals.icu's forecast schema is incomplete, so responses are parsed defensively and only days inside the usable forecast window are evaluated. Missing feels-like temperature lowers confidence and falls back conservatively.
- When no forecast is available (or the API errors), use one-tap **manual weather tags** (hot, very hot, cold/freezing, windy, rain, storm/lightning, ice, poor air): the same deterministic rules apply, and overrides expire at the end of the local day and are logged.
- Weather can only keep, ease, relocate, shorten or downgrade a session — never upgrade it or add load. Readiness and weather combine with the **most restrictive** outcome winning; fixed sessions are never moved or edited and only receive an advisory.
- Forecast changes for published sessions are **proposals** resolved by manual approval; if the forecast improves, an advisory clears, while a published change is reverted only through another approval.
- Thresholds are coaching heuristics, not medical advice. Lightning and ice rules are deliberately conservative; you remain responsible for your own safety decisions.

## Architecture

```mermaid
flowchart LR
  B["Browser"] --> APP["Next.js app<br/>UI · API · in-process scheduler"]
  APP --> DB[("SQLite<br/>DATA_DIR / intervallwerk-data")]
  APP --> ICU["Intervals.icu REST API"]
  APP -->|"OpenCode Console · OpenAI-compatible · OpenCode Go"| EXT["AI provider APIs"]
  APP -->|"ALLOW_LOCAL_AI=true"| OL["Ollama / local model"]
```

Repository layout (root workspace `intervallwerk`; packages `@intervallwerk/core`, `@intervallwerk/integrations`, `@intervallwerk/web`):

```text
apps/web/                 Next.js App Router UI, server actions, API routes and in-process scheduler
packages/core/            Deterministic engine: readiness, 16-week planner, load model, workout catalog/renderer, weather rules
packages/integrations/    Intervals.icu client, weather parsing and AI provider layer
Dockerfile                Multi-stage Next.js standalone image
docker-compose.yml        Single app service with the intervallwerk-data volume
.env.example              Compose environment template (app settings, no secrets)
site/                     Static landing page for intervallwerk.de (deployed to GitHub Pages)
docs/                     Brand assets, screenshots, release notes and the homelab guide (docs/HOMELAB.md)
PLAN.md                   Product & build plan: architecture, guardrails, roadmap, decisions
MARKET_RESEARCH.md        Competitor scan, feature-gap register and follow-up backlog
```

## Roadmap and testing

- `v0.1.0` is an early MVP / public preview — see [`CHANGELOG.md`](CHANGELOG.md) for what is included and what is still rough, and [`PLAN.md`](PLAN.md) for delivery phases, guardrails and decisions. Follow-up ideas live in [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md).
- CI runs typecheck, unit tests, the production build, Docker Compose config validation and a Docker image build on every push and pull request.
- `v0.1.0` passed typecheck, 95 unit tests (50 core + 45 integrations), the production build, a fresh-install browser pass and a seeded desktop + mobile browser pass. Live Intervals.icu sync/publishing and live AI provider calls still need broader real-world testing.

## Contributing, security & community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request; bugs and feature requests use the issue templates.
- Questions, ideas and show-and-tell are welcome in [GitHub Discussions](https://github.com/mla157/intervallwerk/discussions).
- Report security issues privately as described in [`SECURITY.md`](SECURITY.md) — never open a public issue containing API keys, tokens or personal health data.
- Participation is governed by our [`Code of Conduct`](CODE_OF_CONDUCT.md); version history is in [`CHANGELOG.md`](CHANGELOG.md).

## License

Released under the [MIT License](LICENSE).

Intervallwerk is an independent project and is **not affiliated with, sponsored or endorsed by Intervals.icu**. "Intervals.icu" is used only to describe compatibility and integration. Other product names and trademarks belong to their respective owners.
