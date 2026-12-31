# Research Desk

![Node.js 24.15+](https://img.shields.io/badge/Node.js-24.15%2B-0f172a?style=flat-square&logo=nodedotjs&logoColor=10b981)
![Hono](https://img.shields.io/badge/API-Hono-0f172a?style=flat-square)
![React 19](https://img.shields.io/badge/UI-React%2019%20%2B%20Vite-0f172a?style=flat-square&logo=react&logoColor=10b981)
![SQLite](https://img.shields.io/badge/DB-SQLite%20local-0f172a?style=flat-square)
![Privacy](https://img.shields.io/badge/Runs-127.0.0.1%20only-10b981?style=flat-square)

**Free, private competitor research for one-product e-commerce brands.** Type a competitor's store address and see what they sell, what they charge, how they build the offer, what their policies promise and what changed this week.

It runs on your own PC at `http://127.0.0.1:5317`. No account, no subscription, no paid data, and your research stays on your machine.

Built for any niche, with a focus on the US, UK, Germany, Canada, Australia and New Zealand. Just trying it out? Read [TRY-IT.md](TRY-IT.md).

![Animated walkthrough of Research Desk tearing down a sample product page, calculating ad profit, mapping niche gaps, scrubbing weekly changes, and browsing the local app](docs/images/tour.gif)

**[Watch the full-HD walkthrough (`docs/media/demo.mp4`)](docs/media/demo.mp4)** · **[Open the live interactive showcase](https://moha279.github.io/researchDesk/)** (or open `docs/index.html` locally)

> **Sample data note:** `moonfern.example` and sibling stores shown below are invented demo data. Screenshots of the running app show its working in-app UI title, *BrandPilot*.

## What you can find out

| Your question | Where to look |
|---|---|
| What does this store sell, and how big is it? | **Search**: products, launches per month, prices, traffic rank, apps and pixels, homepage history |
| How strong is the brand? | **Scorecard**: a 0–100 momentum score around the hero product |
| How do they raise the order value? | **Read offers**: bundles, subscribe and save, gifts, guarantees, price per unit |
| Can I afford to advertise this? | **Offer margin and break-even CPA**: profit, margin, break-even CPA and ROAS from your own costs |
| What do they promise buyers? | **Read policies**: free-shipping threshold, delivery times, returns, guarantee, countries shipped to |
| Which landing pages do their ads use? | **Read funnels**: landing pages, advertorials, listicles and quizzes from the public sitemap |
| Why does this product page work? | **Product tools**: a teardown and score for any product URL |
| What is in their formula? | **What's inside**: supplement labels side by side |
| Where is the gap in my niche? | **Gap finder** and **Price map** |
| What changed this week? | **Watch**: new products, price moves, offer, policy and app changes |
| What is starting to rise? | **Trends**: new product-name words, Wikipedia views, openFDA reports, Google and Pinterest Trends links |
| Who else is out there? | **Discover**: stores in the Tranco top 1M that match your words, with store age |

It also gives you:

- **My shops**: every store you have looked up, in one filterable table.
- **Compare**: 2 to 4 shops side by side, including offers and policies.
- **Saved**: a swipe file for ads, shops, products and quotes, with screenshots, tags, ratings, notes and folders. Risky health claims are flagged.
- **Customer words**: collect desires, pains, objections and results in your customers' own words.
- **Brand Playbook**: a 7-stage launch checklist, market card advisor, hero-product validator, sourcing planner, and launch-readiness brief.
- **Connect AI (local MCP)**: connect Claude Code or another local AI client over `/mcp` or stdio with scoped, revocable codes (`Research` or `Research and save`).
- **English or Arabic (RTL)**: switch languages in Settings to flip the full layout.
- **Ask Claude**: copies a ready-made prompt with the data on the page, for you to paste into Claude. The app sends nothing itself.
- **How it works**: a built-in guide, plus an ⓘ on each section that says how to read the numbers.

## Showcase

| Fact teardown vs. store noise | Live shop report (`moonfern.example` demo) |
|---|---|
| ![Moonfern sample store teardown showing verified hang-tags](docs/images/landing-teardown.webp) | ![Live shop report showing momentum score, traffic rank chart, and launches per month](docs/images/app-shop-report.webp) |
| **Live Watch feed (weekly changes)** | **Live Gap finder (price and trust map)** |
| ![Watch feed tracking policy, offer, launch, price, and funnel changes](docs/images/app-watch.webp) | ![Price and trust scatter map comparing demo stores](docs/images/app-gaps.webp) |

<details>
<summary>More screenshots (interactive showcase &amp; app views)</summary>

| Interactive hero | Ad profit calculator |
|---|---|
| ![Interactive landing page hero](docs/images/landing-hero.webp) | ![Ad profit calculator sliders and break-even breakdown](docs/images/landing-calculator.webp) |
| **Plan prices (app view)** | **Product &amp; price gap matrix** |
| ![Plan prices page in the app with sleep capsules example](docs/images/plan-prices.webp) | ![Interactive product form and price band matrix](docs/images/landing-gaps.webp) |
| **Weekly change scrubber** | **My shops table (app view)** |
| ![Weekly change scrubber flipping store change hang-tags](docs/images/landing-watch.webp) | ![Filterable My shops table with momentum scores and store age](docs/images/app-shops.webp) |

</details>

## Local-first data pipeline

```mermaid
flowchart LR
  subgraph Public["Free public sources (robots.txt respected)"]
    S["Store pages &amp; product feeds"]
    R["Review widgets (Judge.me, Okendo, Trustpilot)"]
    T["Tranco top 1M &amp; domain records"]
    W["Wayback Machine, Wikipedia, openFDA &amp; ECB FX"]
  end

  subgraph PC["Your PC only (127.0.0.1:5317)"]
    API["Hono API &amp; readers (Node.js 24.15+)"]
    DB[("SQLite data/research.db &amp; uploads/")]
    BK["Daily backup (14 days kept)"]
    UI["React + Vite web UI"]
    MCP["Optional local MCP endpoint (/mcp)"]
  end

  Public -->|Public read-only fetch| API
  API --> DB
  DB --> BK
  API --> UI
  API --> MCP
```

## Quick start

You need [Node.js](https://nodejs.org) 24.15 or newer. `start.cmd` and `npm run shortcut` are Windows-only; on macOS or Linux run `npm install && npm start`.

1. Double-click `start.cmd`. The first run installs the parts, then opens the app in your browser.
2. Keep the black window open while you work. Close it, or press Ctrl+C, to stop.
3. Optional: run `npm run shortcut` once to put a **Research Desk** icon on your desktop.

From a terminal:

```bash
npm install
npm start
```

### Your first five minutes

1. On **Search**, type a competitor's domain, for example `brand.com`.
2. Click **Read offers**, **Read policies** and **Read funnels**.
3. Look up your own store and click **Mark as My store**, so competitors are compared with you.
4. Click **Track daily** on 3 to 5 competitors, then check **Watch** after a few days.

## Where the data comes from

Only free, public sources: store pages and product feeds, the Tranco traffic ranking, review platforms (such as Judge.me, Okendo and Trustpilot widgets), the Wayback Machine, Wikipedia view counts, openFDA, domain registration records and European Central Bank exchange rates.

The rules the app follows:

- It respects `robots.txt`.
- It does not scrape the Meta, TikTok or Trustpilot websites. The ad libraries open as links, already searched.
- Only review platforms count as reviews. On-page testimonials, timers, stock counters and "sold" numbers are marketing, not proof.

## How to read the numbers

Traffic rank, scores and momentum are **signals, not sales figures**. No public source shows a competitor's revenue or ad spend, so use these to decide what to look at closer.

## Your data and backups

- Everything is in `data/`: `research.db` (the database) and `uploads/` (screenshots). It is never committed to git.
- Once a day while the app is open, a copy goes to `C:\Users\<you>\Research Desk backups` (14 days are kept). `HOW-TO-RESTORE.txt` in that folder explains restoring.
- The backups are not in Documents, because Windows Controlled folder access can block writing there.
- The app listens on `127.0.0.1` only, so other computers cannot open it.

## For development

Node runs the TypeScript server directly. The API is [Hono](https://hono.dev), the UI is React built with Vite, and the database is SQLite.

| Command | What it does |
|---|---|
| `npm run dev` | API with restart on change, plus live-reloading UI at `http://127.0.0.1:5318` |
| `npm test` | All tests, offline: stores, archives and exchange rates are faked |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Build the UI |
| `npm run pack-trial` | Build `research-desk-trial-<version>.zip` from committed files |

| Folder | Contents |
|---|---|
| `src/server/` | API, store readers and daily checks |
| `src/shared/` | Pure logic and types used by server and UI |
| `src/web/` | React UI, one view per page |
| `test/` | Tests and saved page fixtures |
| `docs/` | Interactive showcase (`index.html`), curated screenshots (`images/`), and walkthrough video (`media/`) |

Contribution guidelines and test commands are in [`CONTRIBUTING.md`](CONTRIBUTING.md). Version history is in [CHANGELOG.md](CHANGELOG.md).

## Limits

- Daily checks run only while the app is open.
- Ads are not shown inside the app. That needs a Meta developer account, and Meta shares only EU and UK ads this way.

## Security

See [`SECURITY.md`](SECURITY.md) for reporting vulnerabilities privately.

## License

Research Desk source code is licensed under the [MIT License](LICENSE). Third-party showcase assets in `docs/site/vendor/` (`gsap.min.js` and `ScrollTrigger.min.js`, GSAP 3.15.1 under the GSAP Standard "No Charge" License — see [`docs/site/vendor/README.txt`](docs/site/vendor/README.txt); `matter.min.js` under MIT) and `docs/site/fonts/` (Archivo under [SIL OFL 1.1](docs/site/fonts/LICENSE)) are excluded from the root MIT License where noted.
