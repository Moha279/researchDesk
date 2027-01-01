import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// Each entry runs once, in order. PRAGMA user_version records how many have run.
// Never edit a shipped migration; append a new one.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE folders (
    id         INTEGER PRIMARY KEY,
    parent_id  INTEGER REFERENCES folders(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    archived   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE items (
    id         INTEGER PRIMARY KEY,
    type       TEXT NOT NULL CHECK (type IN ('ad', 'shop', 'product')),
    title      TEXT NOT NULL,
    url        TEXT,
    image_url  TEXT,
    niche      TEXT CHECK (niche IN ('health', 'pets')),
    notes      TEXT NOT NULL DEFAULT '',
    rating     INTEGER CHECK (rating BETWEEN 1 AND 5),
    details    TEXT NOT NULL DEFAULT '{}',
    -- Link to an ingested ad/shop record once later build steps add those tables.
    source_ref TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE folder_items (
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    item_id   INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    added_at  TEXT NOT NULL,
    PRIMARY KEY (folder_id, item_id)
  );

  CREATE TABLE item_tags (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    tag     TEXT NOT NULL,
    PRIMARY KEY (item_id, tag)
  );

  CREATE INDEX idx_items_type ON items(type);
  CREATE INDEX idx_item_tags_tag ON item_tags(tag);
  CREATE INDEX idx_folder_items_item ON folder_items(item_id);

  INSERT INTO folders (name, created_at) VALUES
    ('Health & Supplements', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    ('Pet Supplies', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
  `,
  // 2: shop lookups (public storefront data) and their history.
  `
  CREATE TABLE shops (
    domain             TEXT PRIMARY KEY,
    url                TEXT NOT NULL,
    name               TEXT NOT NULL,
    description        TEXT,
    image_url          TEXT,
    is_shopify         INTEGER NOT NULL,
    myshopify_domain   TEXT,
    theme              TEXT,
    currency           TEXT,
    country            TEXT,
    socials            TEXT NOT NULL DEFAULT '{}',
    tech               TEXT NOT NULL DEFAULT '[]',
    products_available INTEGER NOT NULL,
    products_truncated INTEGER NOT NULL DEFAULT 0,
    notes              TEXT NOT NULL DEFAULT '[]',
    tracked            INTEGER NOT NULL DEFAULT 0,
    first_checked_at   TEXT NOT NULL,
    last_checked_at    TEXT NOT NULL
  );

  -- One row per check: the numbers that become lines over time.
  CREATE TABLE shop_snapshots (
    id            INTEGER PRIMARY KEY,
    domain        TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    checked_at    TEXT NOT NULL,
    product_count INTEGER,
    in_stock      INTEGER,
    new_last_30d  INTEGER,
    median_price  REAL,
    rank          INTEGER
  );

  CREATE TABLE shop_products (
    domain           TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    product_id       TEXT NOT NULL,
    title            TEXT NOT NULL,
    handle           TEXT NOT NULL,
    url              TEXT NOT NULL,
    image_url        TEXT,
    product_type     TEXT NOT NULL DEFAULT '',
    vendor           TEXT NOT NULL DEFAULT '',
    price            REAL,
    compare_at_price REAL,
    available        INTEGER NOT NULL,
    created_at       TEXT,
    published_at     TEXT,
    first_seen_at    TEXT NOT NULL,
    last_seen_at     TEXT NOT NULL,
    removed_at       TEXT,
    PRIMARY KEY (domain, product_id)
  );

  CREATE TABLE shop_ranks (
    domain TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    date   TEXT NOT NULL,
    rank   INTEGER NOT NULL,
    PRIMARY KEY (domain, date)
  );

  -- Launches, removals and price moves found by comparing checks. Feeds the activity view later.
  CREATE TABLE shop_changes (
    id          INTEGER PRIMARY KEY,
    domain      TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    detected_at TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('new', 'removed', 'price')),
    product_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT NOT NULL,
    old_price   REAL,
    new_price   REAL
  );

  CREATE INDEX idx_shop_snapshots_domain ON shop_snapshots(domain, checked_at);
  CREATE INDEX idx_shop_changes_domain ON shop_changes(domain, detected_at);
  `,
  // 3: shop niche, last failed check, and more kinds of changes (apps, offers) with a detail line.
  `
  ALTER TABLE shops ADD COLUMN niche TEXT CHECK (niche IN ('health', 'pets'));
  ALTER TABLE shops ADD COLUMN last_error TEXT;

  CREATE TABLE shop_changes_v3 (
    id          INTEGER PRIMARY KEY,
    domain      TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    detected_at TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('new', 'removed', 'price', 'app_added', 'app_removed', 'offer_change')),
    product_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT NOT NULL,
    old_price   REAL,
    new_price   REAL,
    detail      TEXT
  );
  INSERT INTO shop_changes_v3 (id, domain, detected_at, kind, product_id, title, url, old_price, new_price)
    SELECT id, domain, detected_at, kind, product_id, title, url, old_price, new_price FROM shop_changes;
  DROP TABLE shop_changes;
  ALTER TABLE shop_changes_v3 RENAME TO shop_changes;
  CREATE INDEX idx_shop_changes_domain ON shop_changes(domain, detected_at);
  `,
  // 4: offers read from product pages (bundles, subscriptions, guarantees…).
  `
  CREATE TABLE product_offers (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    read_at    TEXT NOT NULL,
    data       TEXT NOT NULL,
    PRIMARY KEY (domain, product_id)
  );
  CREATE TABLE offer_reads (
    domain             TEXT PRIMARY KEY REFERENCES shops(domain) ON DELETE CASCADE,
    read_at            TEXT NOT NULL,
    unavailable_reason TEXT
  );
  `,
  // 5: review counts for a fixed set of products per tracked shop.
  `
  CREATE TABLE review_set (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    handle     TEXT NOT NULL,
    picked_at  TEXT NOT NULL,
    PRIMARY KEY (domain, product_id)
  );
  CREATE TABLE review_counts (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    date       TEXT NOT NULL,
    count      INTEGER NOT NULL,
    PRIMARY KEY (domain, product_id, date)
  );
  `,
  // 6: monthly homepage snapshots from the Wayback Machine.
  `
  CREATE TABLE wayback_snapshots (
    domain      TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    timestamp   TEXT NOT NULL,
    title       TEXT,
    headline    TEXT,
    phrases     TEXT NOT NULL DEFAULT '[]',
    archive_url TEXT NOT NULL,
    PRIMARY KEY (domain, timestamp)
  );
  CREATE TABLE wayback_loads (
    domain    TEXT PRIMARY KEY REFERENCES shops(domain) ON DELETE CASCADE,
    loaded_at TEXT NOT NULL,
    status    TEXT NOT NULL
  );
  `,
  // 7: why a tracked shop's review counts can't be read (robots.txt, no counts on the pages).
  `
  ALTER TABLE shops ADD COLUMN reviews_unavailable TEXT;
  `,
  // 8: Discover page (word lists over the Tranco top million) and store ages.
  `
  CREATE TABLE discover_lists (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL UNIQUE,
    words         TEXT NOT NULL,
    skip          TEXT NOT NULL,
    last_visit_at TEXT,
    prev_visit_at TEXT,
    scanned       INTEGER NOT NULL DEFAULT 0,
    capped        INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE discover_sites (
    domain TEXT PRIMARY KEY,
    rank   INTEGER,
    status TEXT CHECK (status IN ('saved', 'hidden')),
    source TEXT NOT NULL DEFAULT 'tranco'
  );
  CREATE TABLE discover_matches (
    list_id  INTEGER NOT NULL REFERENCES discover_lists(id) ON DELETE CASCADE,
    domain   TEXT NOT NULL REFERENCES discover_sites(domain),
    word     TEXT NOT NULL,
    found_at TEXT NOT NULL,
    baseline INTEGER NOT NULL,
    PRIMARY KEY (list_id, domain)
  );
  CREATE TABLE discover_state (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE store_ages (
    domain            TEXT PRIMARY KEY,
    registered_at     TEXT,
    first_archived_at TEXT,
    checked_at        TEXT NOT NULL,
    retry_at          TEXT -- NULL: both sources answered; read again after this time otherwise
  );
  `,
  // 9: quotes (customer words) as a fourth item type. Rebuilding items would cascade-delete its
  // folder links and tags, so they are copied aside first and put back.
  `
  CREATE TEMP TABLE keep_folder_items AS SELECT * FROM folder_items;
  CREATE TEMP TABLE keep_item_tags AS SELECT * FROM item_tags;
  CREATE TABLE items_v9 (
    id         INTEGER PRIMARY KEY,
    type       TEXT NOT NULL CHECK (type IN ('ad', 'shop', 'product', 'quote')),
    title      TEXT NOT NULL,
    url        TEXT,
    image_url  TEXT,
    niche      TEXT CHECK (niche IN ('health', 'pets')),
    notes      TEXT NOT NULL DEFAULT '',
    rating     INTEGER CHECK (rating BETWEEN 1 AND 5),
    details    TEXT NOT NULL DEFAULT '{}',
    source_ref TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  INSERT INTO items_v9 SELECT id, type, title, url, image_url, niche, notes, rating, details, source_ref, created_at, updated_at FROM items;
  DROP TABLE items;
  ALTER TABLE items_v9 RENAME TO items;
  CREATE INDEX idx_items_type ON items(type);
  INSERT OR IGNORE INTO folder_items SELECT * FROM keep_folder_items;
  INSERT OR IGNORE INTO item_tags SELECT * FROM keep_item_tags;
  DROP TABLE keep_folder_items;
  DROP TABLE keep_item_tags;
  `,
  // 10: the user's own niche list. Shops and items get a niche_id beside the old fixed niche
  // column (kept, unused), so no table is rebuilt.
  `
  CREATE TABLE niches (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL,
    colour        TEXT NOT NULL,
    tags          TEXT NOT NULL DEFAULT '[]',
    trend_ignore  TEXT NOT NULL DEFAULT '[]',
    health_checks INTEGER NOT NULL DEFAULT 1,
    position      INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_niches_name ON niches(lower(name));
  INSERT INTO niches (id, name, colour, tags, trend_ignore, health_checks, position) VALUES
    (1, 'Health & Supplements', '#8a5a00',
     '["gut-probiotic","liver-detox","joint","sleep","womens-health","mens-health","kids","weight","gummies","strips","powder"]',
     '["supplement","supplements","support","formula","formulas"]', 1, 1),
    (2, 'Pet Supplies', '#2b5c9a',
     '["dog-joint","skin-itch","calming","dental","digestion","cat-urinary","chews-toppers","senior-pet"]',
     '["dog","dogs","cat","cats","pet","pets","puppy","puppies","kitten"]', 1, 2);
  ALTER TABLE shops ADD COLUMN niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL;
  ALTER TABLE items ADD COLUMN niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL;
  UPDATE shops SET niche_id = CASE niche WHEN 'health' THEN 1 WHEN 'pets' THEN 2 END;
  UPDATE items SET niche_id = CASE niche WHEN 'health' THEN 1 WHEN 'pets' THEN 2 END;
  `,
  // 11: price map — each product's variants, and the store's own best-seller lists per check.
  `
  CREATE TABLE shop_variants (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    title      TEXT NOT NULL,
    price      REAL,
    available  INTEGER NOT NULL,
    PRIMARY KEY (domain, product_id, variant_id)
  );
  CREATE TABLE shop_bestsellers (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    checked_at TEXT NOT NULL,
    handle     TEXT NOT NULL,
    title      TEXT NOT NULL,
    product_id TEXT NOT NULL,
    position   INTEGER NOT NULL,
    PRIMARY KEY (domain, checked_at, handle, product_id)
  );
  ALTER TABLE shops ADD COLUMN bestsellers_read_at TEXT;
  `,
  // 12: landing-page teardowns (teardown spec)
  `
  CREATE TABLE teardowns (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    url      TEXT NOT NULL,
    page_key TEXT NOT NULL,
    domain   TEXT NOT NULL,
    handle   TEXT,
    title    TEXT,
    read_at  TEXT NOT NULL,
    score    INTEGER NOT NULL,
    result   TEXT NOT NULL
  );
  CREATE INDEX teardowns_page ON teardowns (page_key, read_at);
  `,
  // 13: the user's hero product pick per store (scorecard spec)
  `
  ALTER TABLE shops ADD COLUMN hero_product_id TEXT;
  `,
  // 14: review numbers only from review platforms (verified reviews spec)
  `
  ALTER TABLE review_counts ADD COLUMN source TEXT;
  ALTER TABLE review_counts ADD COLUMN rating REAL;
  ALTER TABLE review_counts ADD COLUMN five_share REAL;
  ALTER TABLE review_counts ADD COLUMN low_share REAL;
  CREATE TABLE store_review_counts (
    domain     TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    source     TEXT NOT NULL,
    count      INTEGER NOT NULL,
    rating     REAL,
    five_share REAL,
    low_share  REAL,
    PRIMARY KEY (domain, date, source)
  );
  ALTER TABLE shops ADD COLUMN review_platforms TEXT;
  ALTER TABLE shops ADD COLUMN reviews_read_on TEXT;
  `,
  // 15: the user's own store (or the one they plan), for the gap finder
  `
  ALTER TABLE shops ADD COLUMN is_mine INTEGER NOT NULL DEFAULT 0;
  `,
  // 16: offer & policies — one read per shop, and policy changes on Watch (shop_changes is
  // rebuilt for the new kind; every row and its detail are kept).
  `
  CREATE TABLE policy_reads (
    domain      TEXT PRIMARY KEY REFERENCES shops(domain) ON DELETE CASCADE,
    read_at     TEXT NOT NULL,
    facts       TEXT NOT NULL,
    pages       TEXT NOT NULL,
    last_try_at TEXT NOT NULL,
    last_error  TEXT
  );
  CREATE TABLE shop_changes_v16 (
    id          INTEGER PRIMARY KEY,
    domain      TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    detected_at TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('new', 'removed', 'price', 'app_added', 'app_removed', 'offer_change', 'policy_change')),
    product_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT NOT NULL,
    old_price   REAL,
    new_price   REAL,
    detail      TEXT
  );
  INSERT INTO shop_changes_v16 (id, domain, detected_at, kind, product_id, title, url, old_price, new_price, detail)
    SELECT id, domain, detected_at, kind, product_id, title, url, old_price, new_price, detail FROM shop_changes;
  DROP TABLE shop_changes;
  ALTER TABLE shop_changes_v16 RENAME TO shop_changes;
  CREATE INDEX idx_shop_changes_domain ON shop_changes(domain, detected_at);
  `,
  // 17: hidden funnel & landing page spy — one read per shop, and funnel changes on Watch.
  `
  CREATE TABLE funnel_reads (
    domain            TEXT PRIMARY KEY REFERENCES shops(domain) ON DELETE CASCADE,
    read_at           TEXT NOT NULL,
    sitemap_found     INTEGER NOT NULL DEFAULT 0,
    pages             TEXT NOT NULL,
    standard_count    INTEGER NOT NULL DEFAULT 0,
    standard_examples TEXT NOT NULL DEFAULT '[]',
    last_try_at       TEXT NOT NULL,
    last_error        TEXT
  );
  CREATE TABLE shop_changes_v17 (
    id          INTEGER PRIMARY KEY,
    domain      TEXT NOT NULL REFERENCES shops(domain) ON DELETE CASCADE,
    detected_at TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('new', 'removed', 'price', 'app_added', 'app_removed', 'offer_change', 'policy_change', 'funnel_change')),
    product_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT NOT NULL,
    old_price   REAL,
    new_price   REAL,
    detail      TEXT
  );
  INSERT INTO shop_changes_v17 (id, domain, detected_at, kind, product_id, title, url, old_price, new_price, detail)
    SELECT id, domain, detected_at, kind, product_id, title, url, old_price, new_price, detail FROM shop_changes;
  DROP TABLE shop_changes;
  ALTER TABLE shop_changes_v17 RENAME TO shop_changes;
  CREATE INDEX idx_shop_changes_domain ON shop_changes(domain, detected_at);
  `,
  // 18: cached Wikipedia Pageviews + openFDA CAERS demand checks
  `
  CREATE TABLE demand_checks (
    term       TEXT PRIMARY KEY,
    checked_at TEXT NOT NULL,
    data       TEXT NOT NULL
  );
  `,
  // 19: named MCP codes (SHA-256 hash only) with research or save permission.
  `
  CREATE TABLE mcp_codes (
    id           INTEGER PRIMARY KEY,
    label        TEXT NOT NULL,
    token_hash   TEXT NOT NULL UNIQUE,
    can_save     INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL,
    last_used_at TEXT
  );
  `,
];

/** Opens (and if needed creates and migrates) the database. Use ':memory:' in tests. */
/** `upTo` stops after that many migrations (tests of a migration only). */
export function openDatabase(path: string, opts: { upTo?: number } = {}): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  migrate(db, opts.upTo);
  return db;
}

function migrate(db: DatabaseSync, upTo = MIGRATIONS.length): void {
  const { user_version: current } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let version = current; version < upTo; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  if (db.isTransaction) return fn(); // already inside one: it commits or rolls back for both
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
