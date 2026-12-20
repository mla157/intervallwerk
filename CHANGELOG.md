# Changelog

All notable changes to Intervallwerk are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). Before `1.0.0`, minor releases may include breaking changes; they will be called out in the release notes.

## [Unreleased]

### Added

- Published multi-arch container images (`linux/amd64`, `linux/arm64`) to GitHub Container Registry as `ghcr.io/mla157/intervallwerk` (`0.1.0`, `0.1`, `latest`), built and smoke-tested by the `Publish container image` workflow. `docker compose pull app && docker compose up -d` now runs the prebuilt image; `--build` still builds locally.
- [`docs/HOMELAB.md`](docs/HOMELAB.md): standalone Compose file, reverse proxy examples (Caddy, Traefik, nginx), backups, Ollama, ARM NAS notes, timezone and troubleshooting.
- Docker Compose: fixed project name `intervallwerk`, container health check, configurable `TZ` (default `Europe/Berlin`), `INTERVALLWERK_VERSION` image pin and `INTERVALLWERK_VERSION`/`TZ` entries in `.env.example`. CI now starts the built image and probes `/api/health`, `/setup` and `/icon.svg` before the Docker job passes.

### Planned

- Broader real-world validation of Intervals.icu sync/publishing and live AI provider calls
- Accessibility audit, automated end-to-end tests and additional planner/template depth
- Further recovery, race-day and coaching features from [`PLAN.md`](PLAN.md) and [`MARKET_RESEARCH.md`](MARKET_RESEARCH.md)

## [0.1.0] - 2026-12-19

First public preview (early MVP) of Intervallwerk.

### Added

- **16-week planner** — detailed horizons from 1 to 16 weeks with a hard 16-week cap, periodization around A/B/C events and performance goals, recovery weeks, taper, variety guard and weekly roll-forward drafts.
- **Readiness and daily adaptation** — explainable readiness score from HRV, resting HR, sleep, check-ins and load context, confidence levels, manual override and quick check-in; proposes *keep / ease / swap / rest* within guardrails.
- **WeatherAdjustments** — deterministic, sport-aware heat, cold, wind, rain, snow/ice and storm rules driven by the Intervals.icu forecast or manual weather tags; proposals only, never auto-published; fixed sessions receive advisory notes only.
- **Two-way event goals** — reads `RACE_A/B/C` events from the Intervals.icu calendar (up to 12 months ahead) and lets app-owned event goals be added, edited and removed from the Goals page; performance and consistency goals remain coach-only local targets.
- **All-sport catalog with cycling as flagship** — structured templates for cycling, running, swimming, rowing, strength and generic endurance/cross-training, plus scheduling support for any other Intervals.icu activity type.
- **Manual-approval publishing** — native Intervals.icu workout text rendering and validation, individual and bulk draft publishing only after explicit approval, unpublish/edit flows, locked sessions and fixed sessions.
- **Fit-my-time and indoor/outdoor variants** — re-render the same stimulus for 30/45/60/75/90/105/120 minutes or a trainer/outdoor setup.
- **Post-workout feedback** — planned-vs-actual comparison, actual weather summary and a 15-second survey; pain flags feed next-day readiness and restrict intensity.
- **Coach chat with proposals** — context-aware chat that can only prepare proposals for approval, plus a deterministic summary/command mode when no AI provider is configured.
- **Audit log and explainability** — local audit trail for plans, overrides, weather decisions, chat proposals, approvals and Intervals.icu writes; AI usage counters in Settings.
- **Bring-your-own AI or none** — OpenCode Go via the optional companion `go-proxy` project, OpenCode Console (pay-as-you-go), any OpenAI-compatible endpoint, or local Ollama; deterministic operation without AI.
- **Self-hosted foundation** — single-admin account, AES-256-GCM encrypted secrets, local SQLite data, JSON export, health endpoint, in-process scheduler, multi-stage Dockerfile, single-service Docker Compose, demo workspace seeder and MIT license.
- **Intervallwerk brand and Werkstatt UI** — the "interval W" logo, Archivo/Instrument Sans/JetBrains Mono typography, warm paper and graphite palette with signal orange, graphite sidebar, dark readiness cockpit, split-screen auth pages, rebuilt Today/Plan/Goals/History/Coach/Settings/Onboarding/Audit screens, chat suggestion chips and auto-scroll, responsive mobile layout, screenshots and standalone brand vectors.
- **Launch infrastructure** — GitHub Actions CI (typecheck, unit tests, production build, Compose config validation, Docker image build), Dependabot, issue and pull-request templates, Discussions, contributing/security/conduct guides and release notes.

### Changed

- Renamed the project from its working title to **Intervallwerk**; workspace packages are now `@intervallwerk/core`, `@intervallwerk/integrations` and `@intervallwerk/web`.
- Container, volume (`intervallwerk-data`), health/export identifiers, export filename, user-agent strings and documentation now use Intervallwerk naming.
- Newly created Intervals.icu events use `intervallwerk:` (workouts) and `intervallwerk-goal:` (event goals) external-ID prefixes. Legacy `ai-coach:` / `ai-coach-goal:` IDs remain recognized as app-owned for compatibility.
- Docker image and CI use Node 24; project engines remain `>= 22`.

### Removed

- The bundled `go-proxy` folder and its Compose service. The header-injecting OpenCode Go proxy is now an optional, separately maintained companion project; this repository only keeps an optional `docker-compose.go-proxy.yml` override that attaches the app to an externally provided Docker network named `go-proxy`.

### Known limitations

- Syncing, publishing and live AI provider calls have been exercised against the seeded demo workspace and test doubles, not yet broadly against real Intervals.icu accounts or live provider keys.
- The Docker image build and Compose config validation run in CI; the Compose stack was not executed in the maintainer's local environment (no Docker CLI available there).
- The in-process scheduler has not yet been observed across real day boundaries in production.
- AI is used for chat, explanations and structured change proposals; weekly session selection and coaching copy remain deterministic template/rule output.
- Single athlete only; no OAuth, multi-user support, hosted service or telemetry.
- Not medical advice.

[Unreleased]: https://github.com/mla157/intervallwerk/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/mla157/intervallwerk/releases/tag/v0.1.0
