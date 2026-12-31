# Contributing

1. Fork the repository and create a branch from `main`.
2. Run checks before opening a pull request:
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
3. Open a pull request against `main` describing the change and test results.

## Safety Rules

- Never commit `data/`, `test-data/`, `.env`, local databases, or personal store exports.
- Use synthetic demo data (`*.example`) in tests, docs, and screenshots.
- Respect `robots.txt`; do not add scraping for Meta, TikTok, or Trustpilot web pages.
- Report security issues through [`SECURITY.md`](SECURITY.md), not public issues.
