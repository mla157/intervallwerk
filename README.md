# Intervals AI Coach

A single-athlete, self-hosted AI endurance coach on top of [Intervals.icu](https://intervals.icu). It closes the coaching loop: sync activities, wellness and calendar → assess readiness → plan the next weeks (up to 16 weeks) → review and approve → publish structured workouts to Intervals.icu → review what actually happened. A deterministic training engine owns load math, recovery scoring and safety limits; an optional LLM (your own key or a local model) powers the coach chat, interprets questions and can add a structured change proposal — it never calculates training load and never writes to Intervals.icu on its own.

**Status: early MVP under active development.** The list below describes the MVP scope defined in [`PLAN.md`](PLAN.md); some features may still be incomplete, change, or arrive in a later phase. Nothing in this app is medical advice.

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
- **Bring your own AI — or none** — OpenCode Go via the internal `go-proxy` sidecar, OpenCode Console (pay-as-you-go), any OpenAI-compatible API, or local Ollama. Without an AI provider, planning, readiness, weather rules, manual publishing, chat summaries and command-based proposals still work.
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
3. Choose an AI provider and model, or skip AI to use the deterministic engine (see [AI providers](#ai-providers)).
4. Follow the onboarding steps (sports, goals, availability, plan horizon) and generate your first plan.

Useful commands:

```sh
docker compose logs -f app go-proxy   # follow logs
docker compose ps                     # service status (including go-proxy health)
docker compose up -d --build          # rebuild and restart after pulling changes
docker compose down                   # stop (data stays in the ai-coach-data volume)
```

Compose runs two services on an internal bridge network:

- **`app`** — Next.js UI, API routes and in-process scheduler. Published on `${APP_PORT:-3000}`, with the `ai-coach-data` volume at `/data` (`DATA_DIR=/data`) and `GO_PROXY_URL=http://go-proxy:8080/v1`.
- **`go-proxy`** — dependency-free Node sidecar that injects the OpenCode session header. It publishes **no host port**; only `app` can reach it over the `ai-coach` network.

### Configuration

| Variable | Where | Purpose |
|---|---|---|
| `APP_PORT` | `.env` | Host port for the web UI (default `3000`). |
| `APP_SECRET` | `.env` → `app` | Optional secret for encrypting stored credentials (AES-256-GCM). If empty, the app generates one on first start and stores it in `DATA_DIR`. Generate with `openssl rand -hex 32`. |
| `GO_SESSION_ID` | `.env` → `go-proxy` | Stable per-install identifier sent as `x-opencode-session` (default `ses_intervals_ai_coach_01`). Not an API key. |
| `OPENCODE_GO_UPSTREAM` | `.env` → `go-proxy` | Upstream for the sidecar. Default `https://opencode.ai/inference/go/openai/v1`; OpenCode Console is `https://opencode.ai/inference/openai/v1`. |
| `DATA_DIR` | compose (`app`) | SQLite and runtime data directory: `/data` in Docker, `.data` by default locally. |
| `GO_PROXY_URL` | compose (`app`) | Base URL the app uses for OpenCode Go. Compose sets `http://go-proxy:8080/v1`; the app defaults to `http://localhost:8080/v1` when unset. |
| `ALLOW_LOCAL_AI` | compose (`app`) | Set to `true` to permit private/local AI base URLs such as Ollama. Blocked by default. |
| `ENABLE_SCHEDULER` | compose (`app`) | Optional; set to `false` to disable the in-process scheduler. |

### Local development

Requirements: Node.js >= 22 (the app uses the built-in `node:sqlite` and `fetch`).

```sh
npm install
npm run dev                # Next.js dev server on http://localhost:3000, data in .data/
node go-proxy/server.js    # optional, another terminal: OpenCode Go sidecar on :8080
```

In local development the OpenCode Go provider defaults to `GO_PROXY_URL` or `http://localhost:8080/v1`; start `go-proxy` yourself if you want that provider. All other providers work without it.

```sh
npm test            # unit tests (core + integrations)
npm run typecheck   # TypeScript checks across all workspaces
npm run build       # production build of apps/web
npm run start       # serve the production build on http://localhost:3000
node --check go-proxy/server.js
```

Optional demo workspace (no Intervals.icu or AI keys needed — synthetic athlete, 4-week draft plan, readiness snapshot and a heat-wave forecast; **clears local data first**):

```sh
npm run seed:demo   # writes apps/web/.data (or DATA_DIR) and prints the demo login password
npm run dev         # sign in with password demo-password-123
```

The demo workspace marks Intervals.icu as connected with a placeholder key, so draft generation, readiness, weather proposals, feedback and chat proposals work locally; syncing or publishing to Intervals.icu requires a real key in Settings.

## Intervals.icu setup

1. Sign in to Intervals.icu and open **Settings → Developer Settings** to copy your personal API key (create one if needed).
2. In Intervals AI Coach, paste the key into the Intervals.icu connection settings (onboarding or Settings page) and connect. The app authenticates with HTTP Basic (`API_KEY:<key>`) and uses athlete id `0`, which always refers to the key's owner.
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
| **OpenCode Go** (default with the sidecar) | `http://go-proxy:8080/v1` in Docker; blank in the UI to use `GO_PROXY_URL` / `http://localhost:8080/v1` locally | OpenCode Go key | Suggested default model `deepseek-v4.1-flash`. The sidecar adds `x-opencode-session` and an honest client User-Agent. |
| **OpenCode Console** (pay-as-you-go) | `https://opencode.ai/inference/openai/v1` | OpenCode Console balance key | Direct connection, no session header, no Go usage-policy ambiguity. |
| **Generic OpenAI-compatible** | Provider's OpenAI-compatible URL (OpenAI, OpenRouter, Groq, a gateway, ...) | Provider key | Choose a model that supports JSON/tool use. |
| **Ollama (local)** | `http://localhost:11434/v1` for local dev; `http://host.docker.internal:11434/v1` from the Docker app | none | Set `ALLOW_LOCAL_AI=true` in the `app` environment. On Linux add `extra_hosts: ["host.docker.internal:host-gateway"]` to the `app` service. Expect slower or less consistent structured output. |

**Why `go-proxy` exists.** OpenCode Go expects a stable session header and a client that identifies itself. `go-proxy` is a small, dependency-free Node reverse proxy that forwards `/v1/...` paths to the upstream, preserves your `Authorization` header per request, replaces `User-Agent` with `intervals-ai-coach-proxy/0.1` and adds `x-opencode-session: <GO_SESSION_ID>`. It runs only on the internal Docker network, never stores keys (they are not baked into the image or compose file), enforces body-size and timeout limits, and logs no request bodies or headers. Keep `GO_SESSION_ID` constant so routing and prompt cache stay warm.

> **OpenCode Go caveat:** Go is intended for coding agents, and OpenCode monitors Go traffic for abuse; plan allowances and rules may change. Using it for coaching chat is at your discretion. For zero ambiguity, choose **OpenCode Console** (pay-as-you-go) or another provider — switching providers is just a settings change, and `OPENCODE_GO_UPSTREAM` can point the sidecar at the Console upstream if you prefer.

**Keys and fallback.** All AI keys are stored server-side and encrypted at rest; the browser never receives the stored key. If no AI provider is configured, or the provider fails/times out/returns invalid output, the deterministic engine takes over: templates plan the sessions, rules explain readiness and weather, and manual publishing keeps working. AI is an enhancement, not a dependency.

## Security, privacy and data

- **Local by design.** Your activities, wellness, plans, chat history and settings live in a local SQLite database under `DATA_DIR` (`/data` in Docker, `.data` locally). No telemetry or analytics are sent anywhere.
- **Secrets encrypted at rest.** The Intervals.icu API key and AI provider keys are encrypted with AES-256-GCM using a key derived from `APP_SECRET` (or a generated secret stored in `DATA_DIR`), and are redacted from logs. After saving, the UI only indicates that a key is stored and never displays it again.
- **Back up the data volume and the secret together.** Stop the `app` service for a consistent snapshot, for example:

  ```sh
  docker compose stop app
  docker compose cp app:/data ./ai-coach-data-backup
  docker compose start app
  ```

  Keep `APP_SECRET` somewhere safe and separate from backups. If you set `APP_SECRET` yourself, a restored database needs the same value to decrypt saved API keys; if you left it empty, the generated secret lives inside the data directory and is included in a volume backup.
- **Export and disconnect.** The app provides a full local JSON export (without secrets) and a one-click Intervals.icu disconnect in Settings. To erase everything, stop the app and remove the data directory or Docker volume (`docker compose down -v`). Revoke the Intervals.icu key in Intervals.icu as well when disconnecting for good.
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
  APP --> DB[("SQLite<br/>DATA_DIR / ai-coach-data")]
  APP --> ICU["Intervals.icu REST API"]
  APP -->|"OpenCode Go (default)"| GP["go-proxy sidecar"]
  GP --> OCG["opencode.ai inference gateway"]
  APP -->|"OpenCode Console · OpenAI-compatible"| EXT["AI provider APIs"]
  APP -->|"ALLOW_LOCAL_AI=true"| OL["Ollama / local model"]
```

Repository layout:

```text
apps/web/                 Next.js App Router UI, server actions, API routes and in-process scheduler
packages/core/            Deterministic engine: readiness, 16-week planner, load model, workout catalog/renderer, weather rules
packages/integrations/    Intervals.icu client, weather parsing, AI provider layer and go-proxy client
go-proxy/                 Dependency-free OpenCode Go header-injection sidecar (server.js + Dockerfile)
Dockerfile                Multi-stage Next.js standalone image for the app
docker-compose.yml        app + go-proxy services, ai-coach-data volume, internal ai-coach network
.env.example              Compose environment template (no secrets)
PLAN.md                   Product & build plan: architecture, guardrails, roadmap, decisions, disclaimers
MARKET_RESEARCH.md        Competitor scan, feature-gap register and follow-up backlog
```

## Roadmap and testing

- Delivery phases (Phase 0–5), exit criteria and the release checklist live in [`PLAN.md`](PLAN.md) §8–§9; locked decisions and defaults are in §11.
- Follow-up ideas (v1.1+ candidate features, competitor gaps and prioritization) are collected in [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md).
- Commands: `npm test`, `npm run typecheck`, `npm run build`, `npm run start`, and `node --check go-proxy/server.js` for the proxy.

## License

Released under the [MIT License](LICENSE).

Intervals AI Coach is an independent project and is **not affiliated with, sponsored or endorsed by Intervals.icu**. "Intervals.icu" is used only to describe compatibility. Other product names and trademarks belong to their respective owners.
