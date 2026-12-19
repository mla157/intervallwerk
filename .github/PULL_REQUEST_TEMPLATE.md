## Summary

<!-- What does this PR change, and why? Link related issues: "Closes #123". -->

## Area

- [ ] Core engine (`packages/core`: planner, readiness, weather rules, catalog)
- [ ] Integrations (`packages/integrations`: Intervals.icu, AI providers, weather parsing)
- [ ] Web app UI / UX (`apps/web`)
- [ ] Documentation / launch / CI
- [ ] Companion `go-proxy` integration (separate project)

## How was this tested?

<!-- Commands you ran and manual browser steps. Use the seeded demo workspace (`npm run seed:demo`) or synthetic data — never real API keys or personal health data. -->

## Screenshots (UI changes)

<!-- Desktop and/or mobile screenshots from the demo workspace. -->

## Checklist

- [ ] `npm run typecheck`, `npm test` and `npm run build` pass locally (or CI is green)
- [ ] No auto-publish path was added: every write to Intervals.icu still requires explicit manual approval
- [ ] AI still cannot calculate training load, bypass guardrails, or write to Intervals.icu directly; deterministic rules remain authoritative
- [ ] User-facing changes are noted in `CHANGELOG.md` under `Unreleased`
- [ ] No API keys, tokens, `APP_SECRET`, `.env` files, `.data` folders or personal health data are included
- [ ] Docs/README updated when behaviour, configuration or setup changed
- [ ] I agree my contributions are licensed under the repository's MIT License
