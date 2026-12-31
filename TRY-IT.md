# Try Research Desk

A private competitor-research tool for one-product e-commerce brands in any niche, built for US, UK, DE, CA, AU, and NZ markets. It runs only on your PC at `http://127.0.0.1:5317` and uses free public data sources only.

## 1. Install Node.js

Research Desk needs **Node.js 24.15 or newer**.

1. Go to [https://nodejs.org](https://nodejs.org).
2. Download the **LTS** **Windows Installer (.msi)**.
3. Run it with the default options.

## 2. Unzip the folder

Right-click the zip → **Extract All...** and pick your user folder, `C:\Users\<you>`, as the place. You get `C:\Users\<you>\Research Desk`. Don't use Documents (Windows can block programs from writing there), and don't run it from inside the zip preview.

## 3. Double-click `start.cmd`

1. Open the unzipped folder and double-click **`start.cmd`**.
2. If Windows SmartScreen shows a warning, click **More info** → **Run anyway** (only do this if you got the zip from someone you trust).
3. On the first run, it takes about a minute to install its parts, then opens Research Desk in your browser.
4. **Keep the black window open** while you use the app. Closing it stops Research Desk.

## 4. Optional desktop icon

To add a desktop shortcut, right-click **`start.cmd`** → **Send to** → **Desktop (create shortcut)**.

(If you prefer a terminal, you can also run `npm run shortcut` inside the app folder.)

## 5. A 5-minute first tour

1. On **Search**, type a competitor's store domain (for example `brand.com`) and click **Search**.
2. Read the shop report: products, launches per month, prices, traffic rank and apps. Click **Read offers** and **Read policies** to fill those two cards. Review counts appear after the next check (**Check again**).
3. Search your own store (if you have one) and click **Mark as My store**.
4. Open 3–5 competitors and click **Track daily** on each. Click **+ Compare** on a shop, then on a second one: Compare opens with both side by side (up to 4).
5. In the left sidebar, check **Watch** (changes across tracked shops), **Compare**, **Discover** (find stores), and **How it works** (full guide).

## Where your data lives

- Your database (`research.db`) and saved images (`uploads\`) stay in the **`data\`** folder inside the app folder.
- Once a day while the app is open, a backup copy is saved to **`C:\Users\<you>\Research Desk backups`** (the newest 14 days are kept).
- Nothing is uploaded anywhere.

## Stop and update

- **Stop:** Close the black window, or press `Ctrl+C` inside it.
- **Update:** Stop the app first. Extract the new zip into the same place, `C:\Users\<you>`, and choose **Replace the files** when Windows asks. Then double-click **`start.cmd`** again. Your `data\` folder is kept because the zip does not include one, and `start.cmd` updates any changed parts automatically.

## Sending feedback

Send a message to the person who shared the zip with:
- What you tried to do
- What you expected to happen
- What happened instead (plus a screenshot if helpful)
- The version number at the top of `CHANGELOG.md`

## Known limits

- Windows only for now (`start.cmd`).
- Daily checks only run while the black window is open.
- Meta and TikTok ad libraries open as links in your browser; they are not scraped into the app.
