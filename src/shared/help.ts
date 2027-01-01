import type { TeardownGroup } from './teardown.ts';

/** The help cards behind every ⓘ, and the How it works page (help icons spec). */

export type HelpPage =
  | 'Playbook'
  | 'Search'
  | 'Shop page'
  | 'My shops'
  | 'Price map'
  | 'Product tools'
  | 'Page check'
  | "What's inside"
  | 'Gaps'
  | 'Discover'
  | 'Watch'
  | 'Trends'
  | 'Customer words'
  | 'Compare'
  | 'Saved'
  | 'Settings'
  | 'all';

export interface HelpText {
  title: string;
  /** What it is: 1–2 sentences, at most 40 words. */
  what: string;
  /** How to read it: 1–3 points, each at most 30 words. */
  read: string[];
  /** What to do with it, at most 30 words. */
  tip?: string;
  page: HelpPage;
}

/** Display order on the How it works page; 'all' is shown last as "Everywhere". */
export const HELP_PAGES: HelpPage[] = [
  'Playbook', 'Search', 'Shop page', 'My shops', 'Price map', 'Product tools', 'Page check', "What's inside",
  'Gaps', 'Discover', 'Watch', 'Trends', 'Customer words', 'Compare', 'Saved', 'Settings', 'all',
];

export const HELP = {
  // ---------- everywhere ----------
  'ask-claude': {
    title: 'Copy question for Claude',
    what: 'Copies a ready-made question with the data on this page, so you can paste it into Claude and ask for an expert reading.',
    read: ['Click, then paste into a Claude chat. The app only copies text: nothing is sent anywhere by the app.'],
    tip: 'Add your own question at the end, for example "what would you test first on my store?".',
    page: 'all',
  },
  'copy-report': {
    title: 'Copy report',
    what: 'Copies this page as plain text, ready to paste into notes, a doc or a message.',
    read: ['Nothing is sent anywhere; it only goes to your clipboard.'],
    page: 'all',
  },
  niche: {
    title: 'Niche',
    what: 'The market a store belongs to, for example "liver support" or "dog joints". You set it yourself on each shop page.',
    read: [
      'Pick a niche on Gaps, What’s inside, Watch or Trends to compare like with like.',
      '"All niches" mixes every store, including stores with no niche set.',
    ],
    tip: 'Keep one niche per main product type, so you compare like with like.',
    page: 'all',
  },
  backup: {
    title: 'Backup',
    what: 'BrandPilot keeps all your data on this computer. It saves a backup copy of the database once a day while the app runs.',
    read: [
      '"Last backup" shows when the newest copy was made, and the folder path sits right below it.',
      'Back up now makes a copy at once. If a backup fails, a red alert stays in the sidebar.',
    ],
    page: 'all',
  },

  // ---------- settings ----------
  settings: {
    title: 'Settings',
    what: 'App-wide choices in one place: language, light or dark screen mode, AI connections, the guided tour, database backups and niches.',
    read: [
      'Language and screen mode are saved in this browser and apply right away.',
      'AI codes, backups and niches stay on this computer in your local database.',
    ],
    page: 'Settings',
  },
  about: {
    title: 'About BrandPilot',
    what: 'A short summary of what BrandPilot is, what you can do with it, and where your research is kept.',
    read: [
      'Traffic rank and scores help you compare stores. They are not sales numbers.',
      'How it works opens the full guide, with the research steps and every help text.',
    ],
    page: 'Settings',
  },
  'settings-general': {
    title: 'General',
    what: 'Controls the app language, light or dark colours, and lets you replay the 30-second guided tour.',
    read: [
      'Same as Windows follows your system light or dark setting automatically.',
      'Replay the tour takes you to Search and highlights the main shortcuts.',
    ],
    page: 'Settings',
  },
  'connect-ai': {
    title: 'Connect AI',
    what: 'Creates named codes so AI tools such as Claude Code can connect to BrandPilot. Each code is shown once and stored only as a fingerprint. Disconnect stops it at once.',
    read: [
      'Research reads your data and looks up stores, pages and demand, adding each report. Research and save also saves items, changes shop options, adds folders or niches, and runs backups.',
      'Only agents on this PC can connect; a chat website cannot. The company behind the agent receives the research it reads, and the code if you paste the prompt.',
      'Limit: codes control AI tools that connect this way, and do not stop other programs on this PC.',
    ],
    tip: 'Start with a Research code. Create a Research and save code only when you want the AI to save for you.',
    page: 'Settings',
  },

  guide: {
    title: 'How it works',
    what: 'A suggested research path for a one-product brand, and every help text in the app in one list.',
    read: ['Follow the 7 steps in order the first time.', 'The texts below are the same as behind each ⓘ.'],
    page: 'all',
  },

  // ---------- search ----------
  'search-page': {
    title: 'Search a competitor',
    what: 'The start page. Type a store’s website to open its shop report, or a brand or product name to search the free ad libraries.',
    read: [
      'A website (brand.com) gives products, launches, apps, reviews and traffic rank.',
      'A name gives links to each ad library, already searched.',
      'Start by picking one country in Brand Playbook, inspect 3–5 competitors here, then check for at least 50% margin.',
    ],
    tip: 'Start with brands you see in ads for your product. Their website is usually in the ad.',
    page: 'Search',
  },
  'search-ads': {
    title: 'Ads for a name',
    what: 'Links to the free ad libraries (Meta, TikTok, Google), already searched for this name. They open in your browser.',
    read: ['The app does not read the ad sites itself; you look at the ads there.', 'Shops you looked up before with the same name are listed below.'],
    tip: 'Ads running for months are usually the ones that make money. Note their hook and offer.',
    page: 'Search',
  },
  'recent-shops': {
    title: 'Recent shops',
    what: 'The stores you looked up most recently, with their product count, traffic rank and when they were last checked.',
    read: ['A lower rank number means more visitors. "No rank" means not in the top 1 million sites.'],
    page: 'Search',
  },

  // ---------- shop page ----------
  'shop-page': {
    title: 'Shop report',
    what: 'Everything public about one store: products, launches, prices, apps, reviews, offers and traffic, read from the store’s own public product list and free sources.',
    read: [
      '"Checked" shows when the data was read. Check again reads it fresh.',
      'Every number says where it comes from below it or in its ⓘ.',
    ],
    tip: 'Scan this store loads offers, policies and landing pages one after another. Then go from tab to tab.',
    page: 'Shop page',
  },
  'how-they-sell': {
    title: 'How they sell',
    what: 'A short summary of three reads: their offers, their shipping and return rules, and their landing pages (funnels).',
    read: ['"Not read yet" means the app has not looked, not that the store has none.', 'This card shows after the first read. Press Scan this store to fill in all three, or open a tab to read one.'],
    page: 'Shop page',
  },
  'store-age': {
    title: 'Store age',
    what: 'How long the store has been online, from the domain’s registration date or the first copy in the Wayback Machine.',
    read: [
      '"since 2017" (or "Domain since 2017") is when the domain was registered. "New domain" means under 12 months ago.',
      '"online since 2007" is the first copy in the Wayback Machine, a weaker proof when the registry date is missing.',
      'Hover over any age to see which source gave the date.',
    ],
    tip: 'A young store with many reviews is growing fast. An old store with few reviews is stuck.',
    page: 'Shop page',
  },
  track: {
    title: 'Track daily',
    what: 'Re-checks this shop once a day while the app is open, to build its history: products, prices, reviews and traffic rank over time.',
    read: ['Tracked shops show up on Watch with what changed.', 'Without tracking, the history only grows when you open the shop.'],
    tip: 'Track your 5–10 closest competitors. More makes Watch noisy.',
    page: 'Shop page',
  },
  'my-store': {
    title: 'My store',
    what: 'Marks your own store, or the one you plan, so other pages can show where you stand against the competitors.',
    read: ['Gaps and What’s inside put your store first, with a ★.', 'Only one store can be yours at a time.'],
    page: 'Shop page',
  },
  compare: {
    title: 'Add to compare',
    what: 'Adds this shop to a side-by-side list of 2 to 4 shops. The list shows in the sidebar as Compare.',
    read: ['The list stays until you remove the shops from it.'],
    page: 'Shop page',
  },
  'stat-tiles': {
    title: 'Key numbers',
    what: 'Quick numbers from the store’s public product list (products.json).',
    read: [
      'New in 30/90 days counts products the store created in that time.',
      'On sale is the share of products with a "was" price, which the store sets itself and is often inflated.',
      'The typical price is the median: half of the products cost less, half cost more.',
    ],
    page: 'Shop page',
  },
  scorecard: {
    title: 'How this store is doing (brand scorecard)',
    what: 'A momentum score from 0 to 100, built from 5 public signals: traffic trend, review growth, offer strength, new variants and newness. It measures momentum, not sales.',
    read: [
      'Each signal shows its score, its weight and why.',
      'Missing signals are left out, not counted as 0. A score needs at least 2 signals.',
      'The main product is picked automatically. Make main product, in the product list, changes it.',
    ],
    tip: 'The sentence on top sums up these signals and the launch chart. Compare scores within one niche. A rising score on a young brand is worth studying first.',
    page: 'Shop page',
  },
  'shop-ads': {
    title: 'Ads',
    what: 'Buttons that open each free ad library already searched for this brand, plus links to its social profiles.',
    read: ['Ads open in your browser; the app does not read them.', 'Meta only shares ads shown in the EU and UK through its API.'],
    tip: 'Look for the ads that have run longest. They show the angle that pays.',
    page: 'Shop page',
  },
  launches: {
    title: 'Products launched per month',
    what: 'How many products the store added each month in the last 12 months, by the date each product was created in the store.',
    read: [
      'Steady launches mean an active brand. More than in the months before usually means it is growing.',
      'A one-product brand launching new sizes or bundles is growing its main product.',
      'The line below the chart compares the last 3 calendar months, this month included, with the 3 before.',
    ],
    page: 'Shop page',
  },
  'traffic-rank': {
    title: 'Traffic rank',
    what: 'Where the store sits in the Tranco list of the top 1 million websites, a free public ranking built from several traffic sources.',
    read: [
      'A lower number means more visitors: rank 50,000 has far more traffic than rank 800,000.',
      'Not in the list means under about 1 million: small, or new.',
      'The recent change is in the Traffic rank box above. The line below the chart gives the best and worst day.',
    ],
    tip: 'Watch the direction over months more than the single number.',
    page: 'Shop page',
  },
  reviews: {
    title: 'Customer reviews',
    what: 'Reviews counted from review platforms only (Judge.me, Okendo, Trustpilot), read once a day. Stars or testimonials the store writes on its own page are not counted.',
    read: [
      'The platform keeps the count, so the store cannot edit it freely.',
      'More reviews usually means more sales.',
      'No platform found means no checkable reviews, not that the store has none.',
    ],
    tip: 'For a one-product brand, reviews on the main product are the strongest proof. Compare them with the store’s age.',
    page: 'Shop page',
  },
  policies: {
    title: 'Shipping, returns and guarantee (policies)',
    what: 'Reads the store’s shipping, returns and terms pages and its homepage: free shipping, delivery time, returns, guarantee, where it ships and the welcome offer.',
    read: [
      'Every value shows the sentence it came from; check it with the link.',
      '"Not found on these pages" means the app didn’t see it, not that the store doesn’t offer it.',
      'Pop-up discounts load in the browser, so open the site to see them.',
    ],
    tip: 'Mark your store as My store to compare with its niche: the middle value is converted to ≈ $, and "free on all orders" counts as $0.',
    page: 'Shop page',
  },
  'compare-policies': {
    title: 'Offer & policies',
    what: 'The shipping, returns, guarantee and welcome-offer facts of each shop side by side, from their policy, terms and home pages.',
    read: ['Shops never read show "not read yet": open the shop and click Read policies.', 'Your own store’s column is marked with a ★.'],
    page: 'Compare',
  },
  offers: {
    title: 'Offers',
    what: 'Reads the 30 newest product pages for bundles, subscribe & save, guarantees, gifts and price per unit.',
    read: [
      'Bundles and subscriptions come from the store’s own data.',
      'Items marked "from page text" are best guesses; hover to see the words.',
      'Per unit lets you compare packs of different sizes.',
    ],
    tip: 'Look at the biggest bundle and the subscription discount: that is how they raise order value.',
    page: 'Shop page',
  },
  margins: {
    title: 'What you would earn (margin and break-even CPA)',
    what: 'Estimates profit, margin and break-even CPA (the most you can spend on ads for one order) across single units, subscriptions and bundles using your own costs.',
    read: [
      'Break-even CPA is the profit left before ad spend.',
      'Break-even ROAS is the order price divided by break-even CPA.',
      'Free shipping uses the limit from their shipping policy when read.',
    ],
    tip: 'One-product brands often break even on 1 unit and make their profit on the 2-pack or 3-pack.',
    page: 'Shop page',
  },
  funnels: {
    title: 'Landing pages (funnels)',
    what: 'Reads the store’s public sitemap to find landing pages, advertorials, listicles, quizzes and offer pages under /pages/ that are often hidden from the main menu.',
    read: [
      'Standard pages like Contact, FAQ, Privacy and Terms are left out.',
      'Updated shows when the store last changed that page in its sitemap.',
      'Check page reads any landing page and scores how it sells.',
    ],
    tip: 'A recently updated advertorial or offer page is usually receiving live ad traffic right now.',
    page: 'Shop page',
  },
  changes: {
    title: 'Changes since the previous check',
    what: 'What changed between the last two checks of this shop: new and removed products, price changes, apps, offers, policies and funnel pages.',
    read: ['Price shows old → new.', 'Track the shop to check it every day.'],
    page: 'Shop page',
  },
  history: {
    title: 'Homepage history',
    what: 'One saved copy of the homepage per month for up to 24 months, from the Internet Archive’s free Wayback Machine.',
    read: ['Shows how the title, headline and offers changed.', 'Old prices are not archived, so they are not shown.'],
    tip: 'A headline that stayed the same for a year is usually one that works.',
    page: 'Shop page',
  },
  tech: {
    title: 'Apps and ad trackers (pixels)',
    what: 'Apps and tracking pixels found in the store’s page code: ad pixels, reviews, subscriptions, bundles, email and more.',
    read: ['Only apps that load on the homepage are found.', 'An ad pixel means the store has ads set up, not that ads are running now.'],
    tip: 'A subscription app plus an upsell app is the stack of a brand that works on repeat buys.',
    page: 'Shop page',
  },
  products: {
    title: 'Products',
    what: 'Every product in the store’s public product list, with price, "was" price, stock and date added.',
    read: [
      'The "was" price is set by the store and often inflated.',
      'A badge marks the main product. Make main product changes it.',
      'Check page reads that product page.',
    ],
    page: 'Shop page',
  },

  // ---------- my shops ----------
  'shops-page': {
    title: 'My shops',
    what: 'Every store you have looked up, in one table you can filter and sort.',
    read: [
      'Momentum is the brand scorecard score; Reviews (30 days) is review growth.',
      'Offers shows "not read" until you read the store’s offers on its page.',
    ],
    tip: 'Filter by niche and "New stores" to find young brands growing fast.',
    page: 'My shops',
  },

  // ---------- price map ----------
  'prices-page': {
    title: 'Price map',
    what: 'Finds products matching your words across the stores you looked up, and compares their price per unit (per 100 g, per capsule …) in US dollars.',
    read: ['Each dot is one product. Filled dots are on the store’s own best-seller list.', '≈ $ uses today’s exchange rates.', 'Buyers accept a $40–$75 bottle more easily as a cost per day, such as $1.10–$1.80.'],
    tip: 'Compare your price by unit, not by pack. Gaps between dots are open prices. Do not undercut cheap products with no profit left.',
    page: 'Price map',
  },
  'price-units': {
    title: 'Units',
    what: 'Products are grouped by the size found in their name: weight, volume or count. Each tab compares one unit.',
    read: ['"Per product" holds products with no size in the name.', 'The number in brackets is how many products are in the tab.'],
    page: 'Price map',
  },
  'size-found': {
    title: 'Size found',
    what: 'The size read from the product or variant name, used for the price per unit.',
    read: ['Hover to see the words it came from.', '"—" means no size in the name.'],
    page: 'Price map',
  },
  'in-stock': {
    title: 'In stock',
    what: 'Whether the store’s product list says the product can be bought now.',
    read: ['This is the store’s own flag, not a stock counter on the page.'],
    page: 'Price map',
  },

  // ---------- product tools ----------
  'tools-page': {
    title: 'Product tools',
    what: 'Five tools for your product: Check a page, Check a product, Plan prices, Time a script, and Check ads.',
    read: [
      'Every page check is saved so you can reopen or re-read it later.',
      'Use these tools alongside What’s inside to compare products side by side.',
    ],
    page: 'Product tools',
  },
  'teardown-tool': {
    title: 'Check a page',
    what: 'Reads one product page (page teardown) and lists what it does to sell: headline, benefits, proof, offer, guarantee, trust and risky wording.',
    read: ['Only the HTML the store sends is read; content added later by apps may be missing.'],
    tip: 'Check the main product page of each leader in your niche, then your own page, and compare.',
    page: 'Product tools',
  },
  'recent-teardowns': {
    title: 'Recent page checks',
    what: 'The pages you checked, newest first.',
    read: ['Score is how complete the page is, out of 100. It is not a sales prediction.'],
    page: 'Product tools',
  },
  'hero-validator': {
    title: 'Check a product',
    what: 'Scores product ideas on repeat buying (MRR), refill cycle, ingredient blend, year-round demand (steady CAC), Meta ad demand, review score and safe ad wording.',
    read: [
      'Good means strong repeat-buy fit and clean ad wording. Fix flags one-time tools, single-ingredient items, or banned claims.',
      'US share of 85% or more signals geo-arbitrage room to launch in UK, CA, AU or NZ.',
      'Aim for 30 to 90 day refills, 3 or more active ingredients, and 100 or more active Meta ads.',
    ],
    tip: 'Compare 5 to 10 ideas, and check 3 to 5 competitor pages, before contacting factories.',
    page: 'Product tools',
  },
  'offer-lab': {
    title: 'Plan prices',
    what: 'Plan prices for one unit, a subscription and packs of 2 or 3 before building a store, plus a 24-month subscription plan (MRR = monthly recurring revenue, LTV = 3-month buyer value).',
    read: [
      'The % is the share left for ads and profit: 65% or more is Good, 50–64% is Fair, under 50% is Too low. Aim for 65–75%.',
      'Most for ads per sale is break-even CPA. Sales needed per $1 of ads is break-even ROAS.',
      'Never go above 50% off in total. Charging $2.99–$4.99 shipping on one unit makes packs more attractive.',
    ],
    tip: 'Pick an example, enter real costs from your supplier, then move the ad cost slider.',
    page: 'Product tools',
  },
  'script-pacer': {
    title: 'Time a script',
    what: 'Times voiceover scripts at 2.5 words per second, flags long scenes, catches raw digits for AI voices (TTS), and scans for banned claims.',
    read: ['Keep short video cuts (VSL) under 5 seconds and AI video clips (Kling) under 10 seconds.'],
    tip: 'Write numbers as words ("thirty" not "30") before sending to voiceover.',
    page: 'Product tools',
  },
  'ads-doctor': {
    title: 'Check ads',
    what: 'Checks Meta ad sets (ABO/CBO) with 24h, 48h and 7d rules, plus a 150-char Google Shopping title check and 10 store rules.',
    read: [
      'Max ad cost per sale is break-even CPP (or CPO on Google). Sales per ad dollar is ROAS.',
      'A link click rate (CTR) of 1.5% or more with no sales means the ad worked: fix your product page and offer first.',
      'Raise winning ad budgets by at most 20% every 48 hours.',
    ],
    tip: 'Do not stop an ad before it spends 1.5x your break-even CPP, unless clicks get expensive early.',
    page: 'Product tools',
  },

  // ---------- teardown ----------
  'teardown-page': {
    title: 'Page check',
    what: 'A checklist of what one product page does to sell, with the words found on the page as proof for each item.',
    read: ['✓ found, ✗ missing, ? not sure.', 'Check again reads the page fresh and shows what changed.'],
    tip: 'Copy structure, not words. The "What to copy" list at the bottom is the short version.',
    page: 'Page check',
  },
  'pdp-nine-blocks': {
    title: '9-Block PDP Audit',
    what: 'Checks the page against 9 high-converting sections: main promise, benefits, results timeline, Us vs. Them, daily cost, lab COA, reviews, offer, and FAQ.',
    read: [
      'The 3 weakest points show the biggest gaps this competitor left out.',
      'Make those three missing sections the strongest parts of your own page.',
    ],
    tip: 'Never copy text word-for-word. Borrow only the missing structure and write your own copy and proof.',
    page: 'Page check',
  },
  'teardown-score': {
    title: 'Score / 100',
    what: 'How complete the page is: each found checklist item adds its points. Risky wording takes points off.',
    read: ['It measures how complete the page is, not how well it sells.', 'Counters, timers and the page’s own reviews add nothing.'],
    page: 'Page check',
  },
  'changed-since': {
    title: 'Changed since',
    what: 'What changed since the previous teardown of the same page: the score, and checklist items added or dropped.',
    read: ['A dropped item can mean the brand removed it, or a test is running.'],
    page: 'Page check',
  },
  'group-message': {
    title: 'Message',
    what: 'Whether the page says clearly what the product is and what it does for the buyer.',
    read: ['✓ found, ✗ missing, ? not sure. The quote shows what was found.', 'Points show how much each item adds to the score.'],
    tip: 'A one-product brand lives on one clear promise. A missing headline or benefits is the first thing to fix.',
    page: 'Page check',
  },
  'group-proof': {
    title: 'Proof',
    what: 'Evidence that the product works: verified reviews from a platform, numbers and studies, certificates and badges.',
    read: ['Only platform reviews count as verified reviews.', 'A quote shows the line where the proof was found.'],
    page: 'Page check',
  },
  'group-offer': {
    title: 'Offer',
    what: 'How the page makes buying easier or bigger: bundles, subscription, guarantee, free shipping or a gift.',
    read: ['✓ found, ✗ missing, ? not sure.', 'Bundles and subscriptions raise order value; a guarantee lowers the risk for the buyer.'],
    tip: 'Copy the offer shape the leaders share, then win with a better guarantee or a clearer bundle.',
    page: 'Page check',
  },
  'group-urgency': {
    title: 'Urgency',
    what: 'A group seen only on older teardowns, from before counters and timers were moved out of the score.',
    read: ['Press Check again to get the current checklist, where they are listed under Pressure tactics.'],
    page: 'Page check',
  },
  'group-trust': {
    title: 'Trust',
    what: 'What answers a buyer’s doubts before they buy: FAQ, returns and shipping info, payment and safety signs.',
    read: ['✓ found, ✗ missing, ? not sure.', 'A missing item is a doubt the page leaves open.'],
    page: 'Page check',
  },
  'group-media': {
    title: 'Media',
    what: 'Whether the page shows the product well: several images and a video.',
    read: ['Counted from the page and the product data, not judged for quality.'],
    page: 'Page check',
  },
  'inside-panel': {
    title: 'What’s inside',
    what: 'The label read from this page’s text: ingredients with amounts, blends, servings, or the specs and materials for other products.',
    read: [
      'The line at the top says how much could be read, from "Full label" to "Nothing found".',
      'Text inside images is not read.',
      'Flag lines are facts worth a look, such as hidden doses.',
    ],
    page: 'Page check',
  },
  pressure: {
    title: 'Pressure tactics — often fake',
    what: 'Stock counters ("only 3 left"), "sold" counters, countdown timers and deadlines found on the page.',
    read: [
      'On most stores these are made up and reset on every visit, so they score nothing.',
      'They are left out of What to copy.',
    ],
    tip: 'Fake urgency can win a sale but hurts trust and repeat buys. A real reason (a launch, a real batch) works better.',
    page: 'Page check',
  },
  claims: {
    title: 'Claims (unverified)',
    what: 'What the page says about itself: its own star ratings, review counts and testimonials written into the page.',
    read: ['They cannot be checked, so they score nothing.', 'Only a review platform’s count is counted as reviews.'],
    tip: 'Note which claims a brand leans on. They show what it thinks buyers need to hear.',
    page: 'Page check',
  },
  risky: {
    title: 'Risky wording',
    what: 'Words that can break ad rules or the law, such as "cures", "treats" or health promises without proof.',
    read: ['High risk: likely to get ads rejected. Needs proof: allowed only with evidence.', 'Each one takes points off the score.'],
    tip: 'Never copy these lines. Ad platforms reject them, and they can bring legal trouble.',
    page: 'Page check',
  },
  'what-to-copy': {
    title: 'What to copy',
    what: 'The checklist items this page does well, each with the words it used. Pressure tactics and claims are left out.',
    read: ['Use them as a pattern to write your own version, not as text to copy word for word.'],
    page: 'Page check',
  },

  // ---------- what's inside ----------
  'inside-page': {
    title: 'What’s inside',
    what: 'The label of each store’s main product in one niche, side by side: one row per ingredient (or spec), one column per store.',
    read: [
      'Amounts are as the brands write them; dose claims are not checked.',
      'Labels shown only as images cannot be read.',
    ],
    tip: 'Ingredients everyone uses are the price of entry. One only a single brand uses can be your angle.',
    page: "What's inside",
  },
  'inside-table': {
    title: 'Reading the table',
    what: 'Each column is one main product. Its head shows how much of the label was read, the servings, the cost per serving and any flags.',
    read: [
      '"everyone" = used by every read product (needs 3 or more read); "only one" = used by just one (needs 2 or more read).',
      'Cost per serving uses the one-time price of one unit; if none, the subscription price (marked). Never a bundle.',
      'Read page reads the main product page again to fill its column.',
    ],
    page: "What's inside",
  },

  // ---------- gaps ----------
  'gaps-page': {
    title: 'Gaps',
    what: 'The main product of every store in a niche, and where the market has room: forms, price bands, offers, proof and words.',
    read: [
      'Click a bar, or a dot on the map, to highlight the products it counts.',
      'Few competitors in a spot is not proof of demand. Check search volume and ads first.',
    ],
    tip: 'Mark your own store to get a short list of where you stand.',
    page: 'Gaps',
  },
  'positioning-map': {
    title: 'Price and trust map',
    what: 'Places each main product by price (US dollars) and by trust: a score from verified reviews, offers and momentum.',
    read: [
      'Bottom-right shows Overpriced & Weak proof competitors you can out-deliver.',
      'Top left (fair price and high trust) is the best place to launch.',
      'A bundle, a subscription and a guarantee give 10 trust points each. Offers not read yet give 0, so press Scan this store on the shop page first.',
    ],
    tip: 'Open More, then Price and trust map under Copy question for Claude, to turn the gap into a brand angle.',
    page: 'Gaps',
  },
  'hero-map': {
    title: 'Main products',
    what: 'One row per store: its main product, form, price, price per unit, offers, verified reviews and momentum.',
    read: ['Click a column head to sort.', 'Verified reviews come from review platforms only.'],
    page: 'Gaps',
  },
  forms: {
    title: 'Forms',
    what: 'The forms the main products come in, such as capsules, gummies, powder or liquid, read from product names.',
    read: ['"Open" appears only when all product forms are known; unknown forms could fill a gap.'],
    tip: 'An open form can be a real angle, if buyers want it. Check reviews and searches first.',
    page: 'Gaps',
  },
  'price-bands': {
    title: 'Price bands',
    what: 'How many products sit in each price band, in US dollars, also split by form.',
    read: ['"Nobody here" is an empty band.', 'Products without a dollar price are left out.'],
    tip: 'An empty band between two crowded ones is a place to test a price.',
    page: 'Gaps',
  },
  'gaps-offers': {
    title: 'Offers',
    what: 'How many read products use bundles, a subscription or a guarantee, and the most common guarantee length.',
    read: ['"Few use" lists offers only some main products have: an easy way to stand out.', 'Read offers on each shop page to fill this in.'],
    page: 'Gaps',
  },
  'proof-bar': {
    title: 'Proof bar',
    what: 'How many verified reviews the leading products have, and the median in the niche. This is the proof a new brand competes with.',
    read: ['Counts come from review platforms only (Judge.me, Okendo, Trustpilot).', 'Reviews written on brand pages are not counted.'],
    tip: 'Below the median, lean on a guarantee and real customer stories until your reviews grow.',
    page: 'Gaps',
  },
  positioning: {
    title: 'Positioning words',
    what: 'Words from main product names. Crowded words are used by many stores; single-store words by one.',
    read: ['Point at a word under “Words used by one store” to see which store uses it.'],
    tip: 'Do not fight on the crowded word. Own a unique angle that buyers care about.',
    page: 'Gaps',
  },

  // ---------- discover ----------
  'discover-page': {
    title: 'Discover',
    what: 'Finds store websites in the public website traffic list (Tranco), by words in their domain name.',
    read: ['The list updates once a day. Small new stores may not be in it yet.', 'A site is matched when its domain contains one of your words and none of your skip words.', 'Many subscription products start in US stores before they reach other countries.'],
    tip: 'Look up the new matches each week. Young stores in the top 500k are worth a look.',
    page: 'Discover',
  },
  'word-lists': {
    title: 'Word lists',
    what: 'Each list is a set of words for one niche, such as "liver, detox, hepa". Sites whose domain contains a word are shown.',
    read: ['Words need at least 3 letters; 3-letter words match only at the start or end of the name.', 'Skip words leave out sites that contain them.', 'The badge counts sites new since your last look.'],
    page: 'Discover',
  },
  'discover-show': {
    title: 'Show and filters',
    what: 'Narrows the list: new since your last look, saved for later, or hidden.',
    read: [
      'Mid-size first starts just outside the top 100,000 and puts the giants last. Biggest first starts with the most visited.',
      'Market is a guess from the domain ending (.de, .co.uk …). A .com can be any market.',
      'Top 100k keeps sites with rank N or better (100,000 or lower). Lower is more visitors.',
    ],
    page: 'Discover',
  },

  // ---------- watch ----------
  'watch-page': {
    title: 'Watch',
    what: 'What your tracked shops changed in the last 7 or 30 days: products, prices, apps, offers, policies and funnel pages.',
    read: [
      'Only tracked shops appear. Track a shop on its page.',
      'Check all now re-checks every tracked shop at once.',
      'The chips choose which kinds of change to show.',
    ],
    tip: 'A new price or bundle is often a test. If it stays 14 days or more, study why before you use the idea.',
    page: 'Watch',
  },

  // ---------- trends ----------
  'trends-page': {
    title: 'Trends',
    what: 'Words that appear in the names of new products at several of the shops you looked up. ▲ means more shops use the word now than before.',
    read: [
      'Set the period, country and the least number of shops.',
      'Hide words you already know, such as the product type.',
      'Avoid short seasonal peaks: look for demand all year.',
    ],
    tip: 'Look up 20 or more shops per niche for useful trends, and set each shop’s niche.',
    page: 'Trends',
  },
  'demand-check': {
    title: 'Ingredient & topic demand',
    what: 'Checks 12 months of English and German Wikipedia reader views for any ingredient or product topic, plus 1-click Google and Pinterest Trends links for all 6 markets.',
    read: [
      'Compares the last 3 months of views with the 3 months before.',
      'Redirects like Ashwagandha to Withania somnifera are resolved automatically.',
      'Use the market links to check search trends by country.',
    ],
    tip: 'Rising views in English before German often spot a US trend you can bring to Germany early.',
    page: 'Trends',
  },
  'demand-fda': {
    title: 'FDA adverse-event reports',
    what: 'Counts US FDA CAERS adverse-event reports where a food or supplement product name matched your search term, with the top reported reactions.',
    read: [
      'Data comes from the public openFDA food/event API (CC0 license).',
      'A report does not prove the ingredient caused the reaction.',
      '0 reports means no matching brand name in CAERS, not zero risk.',
    ],
    tip: 'High report counts or liver/heart reactions mean you should check dosing and compliance rules carefully.',
    page: 'Trends',
  },

  // ---------- customer words ----------
  'words-page': {
    title: 'Customer words',
    what: 'Paste comments, reviews or messages you copied yourself. Each sentence is marked as a desire, pain, objection or result.',
    read: [
      'Desire: what they want. Pain: what hurts now. Objection: why they hesitate. Result: what changed.',
      'Mine 3-star and 5-star reviews to see why past solutions failed. Never copy competitor text.',
      'This page never reads any website.',
    ],
    tip: 'Use real buyers’ exact words in your headlines and ads, and build at least 2 customer profiles.',
    page: 'Customer words',
  },
  'strategy-dossier': {
    title: 'Buyer profile & positioning (Strategy Dossier)',
    what: 'Builds 2+ buyer profiles, Surface vs. Deep desire, cold Awareness stage, Unique Mechanism chain, 4 belief shifts, and runs the Brand-Name Swap Test.',
    read: [
      'Target Awareness Stages 2–3 (Problem/Solution) for cold ads; never compete on price alone.',
      'Swap Test passes when a competitor’s logo cannot fit your headline because your mechanism is unique.',
      'Fill the 4 belief shifts from 1–3 star reviews; “Ask Claude: 5 Hooks + AIDA” weaves them into scripts.',
    ],
    tip: 'Complete at least 2 customer profiles before generating hooks or landing copy.',
    page: 'Customer words',
  },

  // ---------- compare ----------
  'compare-page': {
    title: 'Compare',
    what: '2 to 4 shops side by side: products, prices, traffic, reviews, offers and apps.',
    read: ['The highlighted cell is the best value in its row, where "best" is clear.', '"—" means no data; hover for why.'],
    page: 'Compare',
  },

  // ---------- saved ----------
  'saved-page': {
    title: 'Saved',
    what: 'Ads, products, shops, quotes and notes you saved, in folders. Filter by type, niche, tag or risky claims.',
    read: ['"Has risky claims" shows items whose wording may break ad or health rules.'],
    tip: 'Save ads that run a long time, with a tag for their angle. Patterns show up fast.',
    page: 'Saved',
  },
  'creative-matrix': {
    title: '12-Asset Creative Matrix',
    what: 'Tracks saved ads toward the 12-ad launch batch: 6 Videos plus 6 Statics across 60% Problem, 30% Solution, and 10% Unaware angles.',
    read: [
      'A balanced 60/30/10 mix keeps Meta ads reaching new buyers instead of a narrow bottom-funnel pool.',
      'Hook warning catches ads naming the product in line 1; lead with pain or curiosity instead.',
      'Click any stage pill to filter your saved ads below.',
    ],
    tip: 'Aim for Stages 2 and 3 before touching retargeting.',
    page: 'Saved',
  },

  // ---------- playbook ----------
  'playbook-page': {
    title: 'Brand Playbook',
    what: 'Your launch guide in 7 steps: country first, then competitors, margin, customer words, gaps, ads and final checks.',
    read: [
      'Complete stages in order instead of guessing what to research next.',
      'Auto-checks update from your looked-up shops, quotes and saved ads.',
    ],
    tip: 'Each step shows its own rule. Aim for good enough: one product in one country beats five perfect plans.',
    page: 'Playbook',
  },
  'playbook-stages': {
    title: 'Your 7 steps',
    what: 'Tracks the 7 steps from picking one country to monitoring 3–5 competitors daily.',
    read: [
      'Done means your saved data passed the target, or you ticked the step yourself.',
      'Now marks the first step that is not done. Only that step opens by itself.',
    ],
    tip: 'Do not spend on ads until steps 1 to 5 are done.',
    page: 'Playbook',
  },
  'market-card': {
    title: 'Choose your country (market card)',
    what: 'Suggests one country from where you live and the company you have. Import rules, payment companies and ad costs (CPM) differ per country, so this comes before the product.',
    read: [
      'Card-native means people pay by card or prepaid wallet, not cash on delivery.',
      'The US and UK need all 4 conditions. The US has over 1.3 million Shopify stores, Saudi Arabia about 4,500.',
    ],
    tip: 'Research winning products in the US, then sell first in your locked country.',
    page: 'Playbook',
  },
  'entry-path': {
    title: 'How to enter the market (entry path)',
    what: 'Two ways in. Market differentiation brings a proven US idea to a country with fewer ads. Out-compete means better marketing in the same market.',
    read: [
      'Out-compete needs both a funded ad budget and marketing experience. Otherwise take path 1.',
      'Compare ad counts per country. Under 35% of the US count means ads there cost less to win.',
    ],
    tip: 'Never copy-paste raw ads or page text; rebuild everything in your own brand voice.',
    page: 'Playbook',
  },
  'sourcing-gate': {
    title: 'First order budget (40/60 rule)',
    what: 'Keeps your first order at 40% of your money or less, so 60% stays for ads, videos and the next order. It also shows when to reorder.',
    read: [
      'Quotes more than 30% below median often indicate quality cuts or trading middlemen.',
      'Add buffers before Lunar New Year or China October holidays.',
    ],
    tip: 'Start with 300 to 500 units. MOQ is the smallest order a factory accepts; EXW is the price before shipping.',
    page: 'Playbook',
  },
  'factory-gate': {
    title: 'Factory check (10 points)',
    what: 'Ten checks to pass before you pay a deposit, plus 4 messages you can send to suppliers. A trading company adds 25–40% and controls quality less.',
    read: ['The business license must list manufacturing, and its name must match the bank account.'],
    tip: 'Pay 30% first and 70% after an independent quality check (QC) passes.',
    page: 'Playbook',
  },
  'prelaunch-gate': {
    title: 'Launch checks',
    what: 'A 6-step test order on your phone, 5 emails after the purchase, 5 Shopify apps, and links for creators (UTM) with 15–20% commission.',
    read: ['Check mobile checkout speed, pixels, and subscription cancellation before buying ads.'],
    tip: 'Launch the 5-email Day 0 to Day 30 flow from day one.',
    page: 'Playbook',
  },
  'task-square': {
    title: 'Weekly tasks (Eisenhower square)',
    what: 'Sorts launch tasks into Important x Urgent quadrants so beginners focus on high-leverage steps, delegate busywork, and clear finished items every Friday.',
    read: [
      'Do Important + Urgent items first before spending ad budget.',
      'Schedule research and strategy; delegate design or video edits.',
    ],
    tip: 'Spend thirty minutes every Friday rolling unfinished tasks forward.',
    page: 'Playbook',
  },
  'launch-readiness': {
    title: 'Ready to launch? (launch scorecard)',
    what: 'Six checks in one place: country, main product, customer words, first 12 ads, budget and factory, and the test order.',
    read: [
      'Green passes, amber still needs work, red is a problem to fix first. The score counts green 100, amber 55 and red 0.',
      'Download saves a file on your PC. Copy for Claude only copies text. Nothing is sent.',
    ],
    tip: 'Fix every red check before you pay a factory or spend money on ads.',
    page: 'Playbook',
  },
} satisfies Record<string, HelpText>;

export type HelpId = keyof typeof HELP;

/** The help card for each teardown checklist group. */
export const GROUP_HELP: Record<TeardownGroup, HelpId> = {
  Message: 'group-message',
  Proof: 'group-proof',
  Offer: 'group-offer',
  Urgency: 'group-urgency',
  Trust: 'group-trust',
  Media: 'group-media',
};

/** The 7-step Playbook path on the How it works page, for a one-product brand. */
export const GUIDE_STEPS: { title: string; text: string; links: { label: string; href: string }[] }[] = [
  {
    title: 'Pick one country where people pay by card',
    text: 'Choose one country first, before picking a product. Avoid countries where most buyers pay cash on delivery.',
    links: [{ label: 'Brand Playbook', href: '#/playbook' }],
  },
  {
    title: 'Study 3 to 5 competitors',
    text: 'Look up active stores selling a repeat-buy product, and score your product ideas before talking to suppliers.',
    links: [
      { label: 'Discover', href: '#/discover' },
      { label: 'Search', href: '#/search' },
      { label: 'Check a product', href: '#/tools/validator' },
    ],
  },
  {
    title: 'Check that you keep at least half of the price',
    text: 'Read a competitor’s offers, then check your own costs, packs and 24-month subscription plan.',
    links: [
      { label: 'Plan prices', href: '#/tools/margins' },
      { label: 'My shops', href: '#/shops' },
      { label: 'Price map', href: '#/prices' },
    ],
  },
  {
    title: 'Collect what real customers say',
    text: 'Paste real customer reviews to find desires, pains and doubts, then describe at least 2 types of buyers.',
    links: [{ label: 'Customer words', href: '#/words' }],
  },
  {
    title: 'Find what competitors leave open',
    text: 'Check competitor product pages, compare ingredients and spot gaps in price, proof or format.',
    links: [
      { label: 'Gaps', href: '#/gaps' },
      { label: 'Check a page', href: '#/tools' },
      { label: "What's inside", href: '#/inside' },
    ],
  },
  {
    title: 'Plan your first 12 ads',
    text: 'Save example ads into 6 videos and 6 images, and time your scripts so each clip stays short and clean.',
    links: [
      { label: 'All saved', href: '#/saved' },
      { label: 'Time a script', href: '#/tools/pacer' },
    ],
  },
  {
    title: 'Watch competitors and prepare the launch',
    text: 'Track 3 to 5 close competitors daily, check your first-order budget and test order, and review live ad results.',
    links: [
      { label: 'Watch', href: '#/watch' },
      { label: 'Budget and suppliers', href: '#/playbook/sourcing' },
      { label: 'Check ads', href: '#/tools/ads-doctor' },
    ],
  },
];

export interface BrandRuleCard {
  id: string;
  step: string;
  title: string;
  rule: string;
  href: string;
  actionLabel: string;
  tone: 'emerald' | 'indigo' | 'amber' | 'violet';
}

/** Core 7-step guardrails surfaced as a quick-reference cheat sheet on How it works. */
export const BRAND_MASTERY_RULES: BrandRuleCard[] = [
  {
    id: 'market-lock',
    step: 'Step 1',
    title: 'Pick one country first',
    rule: 'Pass all 4 US/UK checks or start in a simpler home or Gulf market before spending.',
    href: '#/playbook',
    actionLabel: 'Choose your country',
    tone: 'indigo',
  },
  {
    id: 'hero-8-checks',
    step: 'Step 2',
    title: 'Check 8 product basics',
    rule: 'Aim for a 30–90 day repeat-buy product, 3+ active ingredients, steady demand and 100+ active Meta ads.',
    href: '#/tools/validator',
    actionLabel: 'Check a product',
    tone: 'violet',
  },
  {
    id: 'margin-65',
    step: 'Step 3',
    title: 'Keep 50% minimum (65–75% target)',
    rule: 'Aim for 65–75% gross margin (50% floor), keep discounts at 50% off or less, and let packs raise order size.',
    href: '#/tools/margins',
    actionLabel: 'Plan prices',
    tone: 'amber',
  },
  {
    id: 'dual-avatar',
    step: 'Step 4',
    title: 'Real words and 2+ buyer profiles',
    rule: 'Save real customer quotes first, describe 2+ types of buyers, and check that a rival’s logo could not fit your headline.',
    href: '#/words',
    actionLabel: 'Customer words',
    tone: 'indigo',
  },
  {
    id: 'gaps-page',
    step: 'Step 5',
    title: 'Beat their 3 weakest page parts',
    rule: 'Check competitor product pages, prices and ingredients. Improve their 3 weakest spots without copying their words.',
    href: '#/tools',
    actionLabel: 'Check a page',
    tone: 'emerald',
  },
  {
    id: 'creative-12',
    step: 'Step 6',
    title: '12 launch ads and short video cuts',
    rule: 'Launch with 6 videos and 6 images (60% problem, 30% solution, 10% new to both), with cuts under 5s or AI clips under 10s.',
    href: '#/saved',
    actionLabel: 'All saved',
    tone: 'violet',
  },
  {
    id: 'capital-ads',
    step: 'Step 7',
    title: '40/60 capital split and 24h/48h ad checks',
    rule: 'Keep stock at 40% of capital or less, leave 60% for ads, and stop zero-sale ads at 1 to 1.5x your max ad cost per sale.',
    href: '#/tools/ads-doctor',
    actionLabel: 'Check ads',
    tone: 'emerald',
  },
];

const splitTokens = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Multi-word filter across Playbook rule cards. */
export function filterBrandRules(rules: readonly BrandRuleCard[], query: string): BrandRuleCard[] {
  const tokens = splitTokens(query);
  if (tokens.length === 0) return [...rules];
  return rules.filter((r) => {
    const haystack = [r.step, r.title, r.rule, r.actionLabel].join(' ').toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}

/** Filter help glossary cards by page chip and multi-word search query. */
export function filterHelpEntries(
  entries: readonly HelpText[],
  query: string,
  page: HelpPage | 'ALL' = 'ALL',
): HelpText[] {
  const scoped = page === 'ALL' ? [...entries] : entries.filter((h) => h.page === page);
  const tokens = splitTokens(query);
  if (tokens.length === 0) return scoped;
  return scoped.filter((h) => {
    const pageLabel = h.page === 'all' ? 'everywhere' : h.page;
    const haystack = [h.title, h.what, ...h.read, h.tip ?? '', pageLabel].join(' ').toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}

export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}
