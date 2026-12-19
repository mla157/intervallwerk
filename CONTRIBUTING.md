# Contributing to Intervallwerk

Thanks for your interest in Intervallwerk! It is an early-stage, self-hosted endurance coaching project for [Intervals.icu](https://intervals.icu). Contributions of all sizes are welcome: bug reports, docs and copy fixes, UI polish, workout templates, tests and code.

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md). By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).

## Guiding rules (please don't break these)

1. **Manual approval only.** Nothing is ever written to Intervals.icu without an explicit click from the athlete. There is no auto-publish mode. This includes planned workouts, weather adjustments, readiness adaptations, roll-forward and coach chat proposals.
2. **The deterministic engine owns training logic.** Load math, readiness scoring, periodization, guardrails and weather rules live in `packages/core` and stay deterministic and testable. AI is optional and never calculates training load.
3. **AI proposes, the athlete decides.** The LLM can summarize, explain and suggest structured proposals. It never writes to Intervals.icu directly and must not bypass locked/fixed sessions, the 16-week cap, date-clash checks or weather/readiness restrictions.
4. **Single athlete, self-hosted, private by default.** No telemetry, no analytics, no cloud dependency, no multi-tenant features. Secrets are encrypted at rest and never logged or sent to the browser.
5. **All sports, cycling flagship.** Keep templates and planner changes sport-aware and respect the existing Intervals.icu type handling.
6. **Respect the brand.** Intervallwerk is an independent project, not affiliated with or endorsed by Intervals.icu. "Intervals.icu" is only used to describe compatibility. Brand assets live in `docs/brand/`.
7. **Never commit secrets or personal data.** No `.env`, `APP_SECRET`, API keys, `apps/web/.data`, database dumps, real screenshots or athlete data. Use the seeded demo workspace or synthetic fixtures.

## Development setup

Requirements:

- Node.js >= 22 (CI and the Docker image use Node 24; the app relies on built-in `node:sqlite` and `fetch`).
- npm with workspaces — `npm ci` installs the locked tree.
- Optional: Docker Engine with Compose v2 for container testing.

```sh
git clone https://github.com/mla157/intervallwerk.git
cd intervallwerk
npm ci
npm run seed:demo         # creates synthetic demo data in apps/web/.data (clears it first)
npm run dev               # http://localhost:3000 — sign in with demo-password-123
```

The demo workspace marks Intervals.icu as connected with a placeholder key, so you can exercise planning, readiness, weather proposals, feedback and chat proposals without credentials. Never use a real API key in automated tests, fixtures, issues or screenshots.

| Command | What it does |
|---|---|
| `npm run dev` | Next.js dev server on port 3000 (data in `apps/web/.data`) |
| `npm run seed:demo` | Reset local data to the synthetic demo workspace |
| `npm run typecheck` | `tsc --noEmit` across all workspaces |
| `npm test` | Unit tests for `@intervallwerk/core` and `@intervallwerk/integrations` |
| `npm run build` | Production build of `apps/web` |
| `npm run start` | Serve the production build on port 3000 |

## Repository map

```text
apps/web/                    Next.js App Router UI, server actions, API routes and in-process scheduler
apps/web/src/app/globals.css Werkstatt design tokens and all component styles
apps/web/src/components/     Brand lockup, logo mark, navigation, icons, chat composer/scroller
apps/web/src/actions/        Server actions ('use server') used by forms
apps/web/src/lib/            SQLite access, auth, crypto, Intervals sync, planning, weather, chat, readiness
packages/core/               Deterministic engine and workout catalog (no I/O, unit tested)
packages/integrations/       Intervals.icu client, weather normalisation, AI provider layer
scripts/seed-demo.ts         Demo workspace seeder
docs/                        Brand assets, screenshots, release notes
PLAN.md, MARKET_RESEARCH.md, CHANGELOG.md, CONTRIBUTING.md, SECURITY.md
```

### Where should my change go?

| Change | Start here |
|---|---|
| Workout template / rendering | `packages/core/src/catalog.ts` (+ planner validation and tests) |
| Periodization, phases, 16-week horizon, session selection | `packages/core/src/planner.ts` (+ tests) |
| Readiness score, drivers, guardrails | `packages/core/src/readiness.ts` (+ tests); persistence in `apps/web/src/lib/readiness-service.ts` |
| Heat/cold/wind/rain/ice/storm rules | `packages/core/src/weather.ts` (+ tests); wiring in `apps/web/src/lib/weather-service.ts` |
| AI provider requests, model or structured output | `packages/integrations/src/ai.ts` (+ tests); settings in `apps/web/src/components/AiProviderFields.tsx`, `apps/web/src/lib/ai-service.ts` |
| Intervals.icu API calls, sync, goals | `packages/integrations/src/intervals.ts` and `apps/web/src/lib/intervals-service.ts` |
| Pages, forms and flows | `apps/web/src/app/**`, server actions in `apps/web/src/actions/*`, business logic in `apps/web/src/lib/*` |
| Styling and layout | `apps/web/src/app/globals.css` + the relevant page/component |
| Docs, screenshots, brand | `README.md`, `PLAN.md`, `CHANGELOG.md`, `docs/` |

## UI and design notes

- Intervallwerk uses the **Werkstatt** design system: warm paper canvas, graphite instrument panels, signal-orange accent, semantic green/amber/red/petrol/violet for state only. Tokens live at the top of `apps/web/src/app/globals.css` — use existing variables and classes (`.card`, `.btn`, `.badge`, `.notice`, `.form-grid`, `.table`, `.empty`, …) rather than one-off colours.
- Type is Archivo (display), Instrument Sans (body) and JetBrains Mono (labels/data), self-hosted via `next/font` in `apps/web/src/app/layout.tsx`.
- The logo mark comes from `apps/web/src/components/Icons.tsx` (`LogoMark`) and the lockup from `Brand.tsx`; standalone vectors and usage notes are in `docs/brand/`.
- UI changes must work on desktop and around 390px mobile width, keep keyboard focus visible, respect `prefers-reduced-motion`, and avoid adding UI/icon libraries — icons are inline SVG components.
- Keep interface copy in English. German brand flavour (the name, tagline, workshop metaphors) is welcome.
- When updating screenshots in `docs/screenshots/`, capture them from the freshly seeded demo workspace and check for any personal data.

## Testing and quality

Before opening a pull request:

```sh
npm run typecheck
npm test
npm run build
```

- Add or update unit tests for behavioural changes in `packages/core` or `packages/integrations`.
- For server-action or UI changes, verify the flow in a browser against `npm run seed:demo` (open the affected page, exercise the happy path and one failure/edge case).
- Never test against someone else's instance with real credentials. Use the demo workspace or synthetic fixtures.
- CI (`.github/workflows/ci.yml`) runs typecheck, unit tests, the production build and a Docker image build + Compose config validation on Ubuntu with Node 24. No repository secrets are required.

## Code style

- TypeScript strict mode; 2-space indentation; single quotes in TS/TSX; semicolons; match surrounding naming and file patterns.
- Next.js App Router with server actions; keep secrets and I/O on the server. Server-only modules must not be imported into client components.
- Prefer small, focused modules over new dependencies. New runtime dependencies need a clear justification (bundle size, maintenance, licence, security).
- Comments should explain non-obvious guardrails or data contracts, not restate code.
- No ESLint/Prettier configuration exists at the moment — keep diffs consistent with nearby code.
- Next.js 16: when touching App Router APIs, read `apps/web/AGENTS.md` and the bundled docs in `node_modules/next/dist/docs/` first. `next dev` may regenerate `apps/web/AGENTS.md` and `apps/web/next-env.d.ts`; avoid committing incidental dev-only churn.

## Commit and pull request workflow

1. Open an issue or Discussion first for larger features, architecture changes or anything that touches planning, publishing or security invariants.
2. Branch from `main` and keep pull requests focused on one problem.
3. Use conventional-ish commit messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`).
4. Add user-visible changes to `CHANGELOG.md` under `## [Unreleased]`.
5. Fill in the pull request template, including how you tested and demo-workspace screenshots for UI changes.
6. Make sure CI is green. Maintainers may squash-merge and lightly edit commit messages or copy for consistency.

AI-assisted contributions are welcome — please review, test and understand what you submit, and don't paste secrets or private data into external tools. You remain responsible for the correctness and licensing of your contribution.

## Reporting bugs, ideas and security issues

- **Bugs and feature requests:** use the [issue templates](https://github.com/mla157/intervallwerk/issues/new/choose). Mention version/commit, environment and a redacted reproduction.
- **Questions, setups and ideas:** use [GitHub Discussions](https://github.com/mla157/intervallwerk/discussions).
- **Security or credential-handling problems:** follow [SECURITY.md](SECURITY.md) and report privately. Never open a public issue with API keys, tokens or personal health data.

## Release process (maintainers)

1. Update `CHANGELOG.md` and version references, and check README/PLAN if behaviour or setup changed.
2. Run `npm run typecheck`, `npm test`, `npm run build` and a demo-workspace browser pass on desktop and mobile.
3. Confirm the `docker` CI job (Compose config validation + image build) is green.
4. Tag the release (`git tag -a vX.Y.Z -m "Intervallwerk vX.Y.Z"`), push `main` and the tag.
5. Publish a GitHub Release using `docs/releases/` notes, verify the CI badge and Docker job, and update screenshots/brand assets if the UI changed.
6. The optional companion `go-proxy` is versioned in its own repository and is not part of this release.
