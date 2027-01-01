# Try Research Desk

A private competitor-research tool for one-product e-commerce brands in any niche, built for US, UK, DE, CA, AU, and NZ markets. It runs only on your computer at `http://127.0.0.1:5317` and uses free public data sources only.

## 1. Install Node.js

Research Desk needs **Node.js 24.15 or newer**.

1. Go to [https://nodejs.org](https://nodejs.org).
2. Download the **LTS** installer for your computer (Windows `.msi`, macOS `.pkg`, or Linux package).
3. Run it with the default options.

## 2. Start the app

### On Windows (trial zip)

1. Right-click the zip → **Extract All...** and pick your user folder, `C:\Users\<you>`, so you get `C:\Users\<you>\Research Desk`. Don't use Documents (Windows can block programs from writing there), and don't run it from inside the zip preview.
2. Double-click **`start.cmd`**.
3. If Windows SmartScreen shows a warning, click **More info** → **Run anyway** (only do this if you got the zip from someone you trust).
4. On the first run, it takes about a minute to install its parts, then opens Research Desk in your browser.
5. **Keep the terminal window open** while you use the app. Closing it stops Research Desk.

### From a terminal (Windows, macOS, or Linux)

1. Inside the app folder, run `npm install` (first time only, or after updating).
2. Run `npm start`. It builds the app and serves it at `http://127.0.0.1:5317`.

## 3. Optional desktop icon (Windows)

Right-click **`start.cmd`** → **Send to** → **Desktop (create shortcut)**, or run `npm run shortcut` inside the app folder.

## 4. A 5-minute first tour

1. On **Search**, type a competitor's store domain (for example `brand.com`) and click **Search**.
2. Read the shop report: products, launches per month, prices, traffic rank, and apps. Click **Read offers**, **Read policies**, and **Read landing pages** to fill those cards. Review counts appear after the next check (**Check again**).
3. Search your own store (if you have one) and click **Mark as My store**.
4. Open 3–5 competitors and click **Track daily** on each. Click **+ Compare** on a shop, then on a second one to compare up to 4 side by side.
5. Explore the sidebar: **Watch** (changes across tracked shops), **Compare**, **Discover** (find stores), **Playbook** (step-by-step launch guide and calculators), **Settings** (English / Arabic RTL switch, theme, backups, and **Connect AI** for optional local MCP access), and **How it works**.

## Where your data lives

- Your database (`research.db`) and saved images (`uploads\`) stay in the **`data\`** folder inside the app folder.
- Once a day while the app is open, a backup copy is saved to **`C:\Users\<you>\Research Desk backups`** on Windows (or `~/Research Desk backups` on macOS/Linux). The newest 14 days are kept.
- Nothing is uploaded anywhere unless you choose to open an external link or connect a local AI client under **Settings → Connect AI**.

## Stop and update

- **Stop:** Close the terminal window, or press `Ctrl+C` inside it.
- **Update (trial zip):** Stop the app first. Extract the new zip into the same place and choose **Replace the files**. Then start the app again. Your `data\` folder is kept because the zip does not include one.

## Sending feedback

Open an issue at [https://github.com/Moha279/researchDesk/issues](https://github.com/Moha279/researchDesk/issues) with:
- What you tried to do
- What you expected to happen
- What happened instead (plus a screenshot if helpful)
- The version number at the top of `CHANGELOG.md`

## Known limits

- Daily checks only run while the app window stays open.
- Meta, TikTok, and Google ad libraries open as links in your browser; they are not scraped into the app.
- On Windows, the double-click launcher is `start.cmd`; on macOS and Linux, use `npm start`.
