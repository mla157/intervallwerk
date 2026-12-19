# Security policy

Intervallwerk is an early-stage, single-athlete, self-hosted project. We take reports about credential handling, authentication and the manual-approval guardrails seriously.

## Supported versions

Only the latest release on `main` (currently `0.1.x`) receives security fixes. There are no backports for older previews.

## Reporting a vulnerability

**Do not open a public issue, discussion or pull request for a security problem.**

Use GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/mla157/intervallwerk/security) of this repository.
2. Click **Report a vulnerability**.
3. Describe the issue, affected version or commit, impact and reproduction steps.

Please do not include real Intervals.icu API keys, AI provider keys, session cookies or personal health data. Use synthetic values or the seeded demo workspace (`npm run seed:demo`). If a real key may have been exposed, revoke it in Intervals.icu or with your AI provider first.

This is a volunteer-maintained project, so reports are handled on a best-effort basis. We will acknowledge valid reports, work on a fix and credit reporters in the release notes unless you prefer otherwise. Please allow time for a fix before public disclosure.

## In scope

- Authentication and session handling for the single-admin app, secret encryption (AES-256-GCM), and secret redaction in logs and exports.
- SSRF protections for configurable AI base URLs, the local-AI gate (`ALLOW_LOCAL_AI`), and connection/auth checks.
- Bypassing the manual-approval invariant: any path that writes to Intervals.icu without explicit user approval, or modifies locked, fixed or externally owned events.
- Chat prompt-injection paths that could cause unauthorized proposals, exfiltration of stored secrets or writes without approval.
- Web vulnerabilities (XSS, CSRF, injection) in the Next.js app and its server actions.
- Container hardening issues in the provided Dockerfile and Compose files.

## Out of scope / known by design

- Running the app without authentication on a public network. Intervallwerk is designed for a private LAN/VPN or behind your own authenticating HTTPS reverse proxy; do not expose it directly to the public internet.
- Someone with access to the server's data directory and `APP_SECRET` being able to decrypt stored keys.
- Support questions, third-party provider outages or terms (Intervals.icu, OpenCode, OpenAI, Ollama, …), and issues in the separate companion `go-proxy` project (report those in its own repository when it is published).
- Findings that require a compromised browser, a malicious extension or physical access to the host.
- Automated scanner reports without a concrete, reproducible impact.
- Missing hardening headers that have no demonstrated exploit — suggestions for those are welcome as regular issues.

## Safe harbour and privacy

Good-faith research that respects users' privacy and data, avoids service disruption and does not access other people's accounts or data is welcome. Intervallwerk stores training and health data locally: never test against an instance you do not own or have explicit permission to test, and avoid sharing real athlete data in reports.

## Security practices for contributors and operators

- Never commit `.env` files, `APP_SECRET`, `apps/web/.data` or API keys. Keep `.data` directories out of backups shared publicly.
- CI runs repository code only, with read-only default permissions; no repository secrets are required for builds.
- If you suspect exposure, rotate `APP_SECRET` and revoke stored Intervals.icu/AI provider keys. See the security and backup notes in [README.md](README.md#security-privacy-and-data).
- This project provides coaching heuristics, not medical advice or a clinical device.
