import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { transaction } from './db.ts';
import { UPLOAD_PATH } from './http-helpers.ts';
import { findClaims, itemClaimText } from '../shared/claims.ts';
import {
  AD_AWARENESS,
  AD_FORMATS,
  AD_PLATFORMS,
  ITEM_SORTS,
  ITEM_TYPES,
  QUOTE_SOURCES,
  type Folder,
  type Item,
  type ItemDetails,
  type ItemFilter,
  type ItemInput,
  type ItemPatch,
  type ItemType,
  type Niche,
  type QuoteSource,
  type TagCount,
} from '../shared/types.ts';
import { quoteKey, VOICE_KINDS, type VoiceKind } from '../shared/voice.ts';

/** Bad input from the user. The API turns it into a 400 with this message. */
export class ValidationError extends Error {}

export class NotFoundError extends Error {}

export type Repo = ReturnType<typeof createRepo>;

type Row = Record<string, unknown>;

const MAX_TITLE = 300;
const MAX_TEXT = 20_000;
const MAX_TAGS = 30;
const MAX_TAG_LENGTH = 40;

export function createRepo(db: DatabaseSync) {
  const now = () => new Date().toISOString();

  // ---------- folders ----------

  function listFolders(): Folder[] {
    const rows = db
      .prepare(
        `SELECT f.*, (SELECT COUNT(*) FROM folder_items fi WHERE fi.folder_id = f.id) AS item_count
         FROM folders f ORDER BY f.name COLLATE NOCASE, f.id`,
      )
      .all() as Row[];
    return rows.map(toFolder);
  }

  function getFolder(id: number): Folder | null {
    const row = db
      .prepare(
        `SELECT f.*, (SELECT COUNT(*) FROM folder_items fi WHERE fi.folder_id = f.id) AS item_count
         FROM folders f WHERE f.id = $id`,
      )
      .get({ id }) as Row | undefined;
    return row ? toFolder(row) : null;
  }

  function createFolder(input: { name: string; parentId?: number | null }): Folder {
    const name = folderName(input.name);
    const parentId = input.parentId ?? null;
    if (parentId !== null && !getFolder(parentId)) throw new ValidationError('Parent folder does not exist.');
    const { lastInsertRowid } = db
      .prepare('INSERT INTO folders (parent_id, name, created_at) VALUES ($parentId, $name, $createdAt)')
      .run({ parentId, name, createdAt: now() });
    return getFolder(Number(lastInsertRowid))!;
  }

  function updateFolder(id: number, patch: { name?: string; parentId?: number | null; archived?: boolean }): Folder {
    const existing = getFolder(id);
    if (!existing) throw new NotFoundError('Folder not found.');
    const name = patch.name === undefined ? existing.name : folderName(patch.name);
    const parentId = patch.parentId === undefined ? existing.parentId : patch.parentId;
    if (parentId !== null) {
      if (!getFolder(parentId)) throw new ValidationError('Parent folder does not exist.');
      if (descendantIds(id).includes(parentId)) {
        throw new ValidationError('A folder cannot be moved inside itself.');
      }
    }
    const archived = patch.archived === undefined ? existing.archived : Boolean(patch.archived);
    db.prepare('UPDATE folders SET name = $name, parent_id = $parentId, archived = $archived WHERE id = $id').run({
      id,
      name,
      parentId,
      archived: archived ? 1 : 0,
    });
    return getFolder(id)!;
  }

  /** Deletes the folder and its sub-folders. Items stay in "All saved". */
  function deleteFolder(id: number): void {
    const { changes } = db.prepare('DELETE FROM folders WHERE id = $id').run({ id });
    if (changes === 0) throw new NotFoundError('Folder not found.');
  }

  /** The folder itself plus every folder below it. */
  function descendantIds(id: number): number[] {
    const rows = db
      .prepare(
        `WITH RECURSIVE tree(id) AS (
           SELECT $id UNION ALL SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id
         ) SELECT id FROM tree`,
      )
      .all({ id }) as Row[];
    return rows.map((r) => Number(r.id));
  }

  // ---------- items ----------

  function listItems(filter: ItemFilter = {}): Item[] {
    const where: string[] = [];
    const params: Record<string, SQLInputValue> = {};

    if (filter.folderId !== undefined) {
      params.folderIds = JSON.stringify(descendantIds(filter.folderId));
      where.push(
        `EXISTS (SELECT 1 FROM folder_items fi WHERE fi.item_id = i.id
                 AND fi.folder_id IN (SELECT value FROM json_each($folderIds)))`,
      );
    }
    if (filter.type) {
      where.push('i.type = $type');
      params.type = filter.type;
    }
    if (filter.niche === 'none') where.push('i.niche_id IS NULL');
    else if (filter.niche) {
      where.push('i.niche_id = $niche');
      params.niche = filter.niche;
    }
    if (filter.tag) {
      where.push('EXISTS (SELECT 1 FROM item_tags t WHERE t.item_id = i.id AND t.tag = $tag)');
      params.tag = normalizeTag(filter.tag);
    }
    if (filter.q?.trim()) {
      where.push(
        `instr(lower(i.title || ' ' || i.notes || ' ' || coalesce(i.url, '') || ' ' || i.details), lower($q)) > 0`,
      );
      params.q = filter.q.trim();
    }

    const sort = filter.sort && ITEM_SORTS.includes(filter.sort) ? filter.sort : 'newest';
    const orderBy = {
      newest: 'i.created_at DESC, i.id DESC',
      oldest: 'i.created_at ASC, i.id ASC',
      rating: 'i.rating IS NULL, i.rating DESC, i.created_at DESC, i.id DESC',
      title: 'i.title COLLATE NOCASE ASC, i.id ASC',
    }[sort];

    const sql = `SELECT i.* FROM items i ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${orderBy}`;
    const items = withRelations(db.prepare(sql).all(params) as Row[]);
    // Quotes are customers' words, not the advertiser's, so they are not "risky wording".
    if (!filter.risky) return items;
    // Health checks follow the item's niche; items with no niche keep them.
    const healthOff = new Set(
      (db.prepare('SELECT id FROM niches WHERE health_checks = 0').all() as Row[]).map((r) => Number(r.id)),
    );
    return items.filter(
      (it) => it.type !== 'quote' && findClaims(itemClaimText(it), { health: !(it.niche !== null && healthOff.has(it.niche)) }).length > 0,
    );
  }

  function getItem(id: number): Item | null {
    const row = db.prepare('SELECT * FROM items WHERE id = $id').get({ id }) as Row | undefined;
    return row ? withRelations([row])[0] : null;
  }

  /** An item's niche must be one of the user's niches. */
  function assertNiche(niche: number | null): void {
    if (niche !== null && !db.prepare('SELECT 1 FROM niches WHERE id = $niche').get({ niche })) {
      throw new ValidationError('Unknown niche.');
    }
  }

  function createItem(input: ItemInput): Item {
    const clean = normalizeItem(input);
    assertNiche(clean.niche);
    const folderIds = normalizeFolderIds(input.folderIds ?? []);
    const tags = normalizeTags(input.tags ?? []);
    return transaction(db, () => {
      const stamp = now();
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO items (type, title, url, image_url, niche_id, notes, rating, details, created_at, updated_at)
           VALUES ($type, $title, $url, $imageUrl, $niche, $notes, $rating, $details, $stamp, $stamp)`,
        )
        .run({ ...clean, details: JSON.stringify(clean.details), stamp });
      const id = Number(lastInsertRowid);
      replaceTags(id, tags);
      replaceFolders(id, folderIds);
      return getItem(id)!;
    });
  }

  /**
   * Saves sentences from the Customer words page. A sentence already saved with the same link
   * (or, without a link, the same source and product) is skipped and counted in `already`.
   */
  function saveQuotes(input: {
    quotes: { text: string; kinds: VoiceKind[] }[];
    source?: QuoteSource;
    link?: string | null;
    topic?: string;
    niche?: Niche | null;
  }): { saved: Item[]; already: number; tooLong: number } {
    if (!Array.isArray(input.quotes) || input.quotes.length === 0) throw new ValidationError('Pick at least one sentence to save.');
    if (input.quotes.length > 1000) throw new ValidationError('Save at most 1,000 quotes at once.');
    const link = optionalUrl(input.link, 'Link');
    const topic = typeof input.topic === 'string' ? input.topic.trim() : '';
    const source = input.source ?? undefined;
    const sameQuote = db.prepare(
      `SELECT url, details FROM items WHERE type = 'quote' AND json_extract(details, '$.quoteKey') = $key`,
    );
    return transaction(db, () => {
      const saved: Item[] = [];
      let already = 0;
      let tooLong = 0; // skipped so one huge paste doesn't block the rest
      for (const q of input.quotes) {
        if (typeof q?.text !== 'string') throw new ValidationError('Each quote needs its text.');
        if (q.text.trim().length > MAX_QUOTE) {
          tooLong++;
          continue;
        }
        const key = quoteKey(q.text);
        const dup = (sameQuote.all({ key }) as Row[]).some((r) => {
          if (link) return r.url === link;
          const d = JSON.parse(String(r.details)) as ItemDetails;
          return r.url === null && (d.source ?? undefined) === source && (d.topic ?? '') === topic;
        });
        if (dup) {
          already++;
          continue;
        }
        saved.push(
          createItem({
            type: 'quote',
            url: link,
            niche: input.niche ?? null,
            details: { quoteText: q.text.trim(), kinds: q.kinds, source, topic: topic || undefined },
          }),
        );
      }
      return { saved, already, tooLong };
    });
  }

  function updateItem(id: number, patch: ItemPatch): Item {
    const existing = getItem(id);
    if (!existing) throw new NotFoundError('Item not found.');
    const clean = normalizeItem({
      type: existing.type,
      title: patch.title ?? existing.title,
      url: patch.url === undefined ? existing.url : patch.url,
      imageUrl: patch.imageUrl === undefined ? existing.imageUrl : patch.imageUrl,
      niche: patch.niche === undefined ? existing.niche : patch.niche,
      notes: patch.notes ?? existing.notes,
      rating: patch.rating === undefined ? existing.rating : patch.rating,
      details: patch.details ?? existing.details,
    });
    if (patch.niche !== undefined) assertNiche(clean.niche);
    // A quote keeps the duplicate key from when it was saved, even after its text is edited.
    if (existing.type === 'quote' && existing.details.quoteKey) clean.details.quoteKey = existing.details.quoteKey;
    const folderIds = patch.folderIds === undefined ? undefined : normalizeFolderIds(patch.folderIds);
    const tags = patch.tags === undefined ? undefined : normalizeTags(patch.tags);
    return transaction(db, () => {
      db.prepare(
        `UPDATE items SET title = $title, url = $url, image_url = $imageUrl, niche_id = $niche, notes = $notes,
           rating = $rating, details = $details, updated_at = $stamp
         WHERE id = $id`,
      ).run({
        id,
        title: clean.title,
        url: clean.url,
        imageUrl: clean.imageUrl,
        niche: clean.niche,
        notes: clean.notes,
        rating: clean.rating,
        details: JSON.stringify(clean.details),
        stamp: now(),
      });
      if (tags) replaceTags(id, tags);
      if (folderIds) replaceFolders(id, folderIds);
      return getItem(id)!;
    });
  }

  /** Returns the deleted item so the caller can clean up its uploaded image. */
  function deleteItem(id: number): Item {
    const existing = getItem(id);
    if (!existing) throw new NotFoundError('Item not found.');
    db.prepare('DELETE FROM items WHERE id = $id').run({ id });
    return existing;
  }

  function countImageUses(imageUrl: string): number {
    const row = db.prepare('SELECT COUNT(*) AS n FROM items WHERE image_url = $imageUrl').get({ imageUrl }) as Row;
    return Number(row.n);
  }

  function listTags(): TagCount[] {
    const rows = db
      .prepare('SELECT tag, COUNT(*) AS count FROM item_tags GROUP BY tag ORDER BY count DESC, tag ASC')
      .all() as Row[];
    return rows.map((r) => ({ tag: String(r.tag), count: Number(r.count) }));
  }

  // ---------- helpers that need the database ----------

  function withRelations(rows: Row[]): Item[] {
    if (rows.length === 0) return [];
    const ids = JSON.stringify(rows.map((r) => Number(r.id)));
    const tags = new Map<number, string[]>();
    const folders = new Map<number, number[]>();
    for (const r of db
      .prepare('SELECT item_id, tag FROM item_tags WHERE item_id IN (SELECT value FROM json_each($ids)) ORDER BY tag')
      .all({ ids }) as Row[]) {
      push(tags, Number(r.item_id), String(r.tag));
    }
    for (const r of db
      .prepare(
        `SELECT item_id, folder_id FROM folder_items
         WHERE item_id IN (SELECT value FROM json_each($ids)) ORDER BY folder_id`,
      )
      .all({ ids }) as Row[]) {
      push(folders, Number(r.item_id), Number(r.folder_id));
    }
    return rows.map((r) => toItem(r, tags.get(Number(r.id)) ?? [], folders.get(Number(r.id)) ?? []));
  }

  function replaceTags(itemId: number, tags: string[]) {
    db.prepare('DELETE FROM item_tags WHERE item_id = $itemId').run({ itemId });
    const insert = db.prepare('INSERT INTO item_tags (item_id, tag) VALUES ($itemId, $tag)');
    for (const tag of tags) insert.run({ itemId, tag });
  }

  function replaceFolders(itemId: number, folderIds: number[]) {
    const keep = JSON.stringify(folderIds);
    db.prepare(
      `DELETE FROM folder_items WHERE item_id = $itemId AND folder_id NOT IN (SELECT value FROM json_each($keep))`,
    ).run({ itemId, keep });
    const insert = db.prepare(
      'INSERT OR IGNORE INTO folder_items (folder_id, item_id, added_at) VALUES ($folderId, $itemId, $addedAt)',
    );
    for (const folderId of folderIds) insert.run({ folderId, itemId, addedAt: now() });
  }

  function normalizeFolderIds(ids: unknown): number[] {
    if (!Array.isArray(ids)) throw new ValidationError('folderIds must be a list.');
    const unique = [...new Set(ids.map(Number))];
    for (const id of unique) {
      if (!Number.isInteger(id) || !getFolder(id)) throw new ValidationError(`Folder ${id} does not exist.`);
    }
    return unique;
  }

  return {
    db,
    listFolders,
    getFolder,
    createFolder,
    updateFolder,
    deleteFolder,
    listItems,
    getItem,
    createItem,
    saveQuotes,
    updateItem,
    deleteItem,
    countImageUses,
    listTags,
  };
}

// ---------- pure helpers ----------

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function toFolder(row: Row): Folder {
  return {
    id: Number(row.id),
    parentId: row.parent_id === null ? null : Number(row.parent_id),
    name: String(row.name),
    archived: Number(row.archived) === 1,
    createdAt: String(row.created_at),
    itemCount: Number(row.item_count ?? 0),
  };
}

function toItem(row: Row, tags: string[], folderIds: number[]): Item {
  return {
    id: Number(row.id),
    type: row.type as ItemType,
    title: String(row.title),
    url: (row.url as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    niche: row.niche_id === null || row.niche_id === undefined ? null : Number(row.niche_id),
    notes: String(row.notes),
    rating: row.rating === null ? null : Number(row.rating),
    details: JSON.parse(String(row.details)) as ItemDetails,
    tags,
    folderIds,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function folderName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new ValidationError('Folder name is required.');
  if (name.length > 100) throw new ValidationError('Folder name is too long (max 100 characters).');
  return name;
}

interface CleanItem {
  type: ItemType;
  title: string;
  url: string | null;
  imageUrl: string | null;
  niche: Niche | null;
  notes: string;
  rating: number | null;
  details: ItemDetails;
}

function normalizeItem(input: ItemInput): CleanItem {
  if (!ITEM_TYPES.includes(input.type)) throw new ValidationError('Type must be ad, shop, product or quote.');
  const url = optionalUrl(input.url, 'Link');
  const details = normalizeDetails(input.type, input.details ?? {}, url);
  let title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title && input.type === 'shop' && details.domain) title = details.domain;
  if (input.type === 'quote' && (!title || title.length > MAX_TITLE)) title = cutTitle(title || details.quoteText || '');
  if (!title) throw new ValidationError('Title is required.');
  if (title.length > MAX_TITLE) throw new ValidationError(`Title is too long (max ${MAX_TITLE} characters).`);

  const niche = input.niche ?? null;
  if (niche !== null && !(Number.isInteger(niche) && niche > 0)) throw new ValidationError('Unknown niche.');

  const rating = input.rating ?? null;
  if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
    throw new ValidationError('Rating must be a whole number from 1 to 5.');
  }

  return {
    type: input.type,
    title,
    url,
    imageUrl: imageUrl(input.imageUrl),
    niche,
    notes: text(input.notes ?? '', 'Notes'),
    rating,
    details,
  };
}

function normalizeDetails(type: ItemType, raw: ItemDetails, url: string | null): ItemDetails {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new ValidationError('Bad details.');
  const out: ItemDetails = {};
  const str = (value: unknown, label: string) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') throw new ValidationError(`${label} must be text.`);
    return text(value, label).trim() || undefined;
  };

  if (type === 'ad') {
    const rawPlatform = (raw.platform as unknown) === null || (raw.platform as unknown) === '' ? undefined : raw.platform;
    const rawFormat = (raw.format as unknown) === null || (raw.format as unknown) === '' ? undefined : raw.format;
    const rawAwareness = (raw.awareness as unknown) === null || (raw.awareness as unknown) === '' ? undefined : raw.awareness;
    if (rawPlatform !== undefined && !AD_PLATFORMS.includes(rawPlatform)) throw new ValidationError('Unknown platform.');
    if (rawFormat !== undefined && !AD_FORMATS.includes(rawFormat)) throw new ValidationError('Unknown ad format.');
    if (rawAwareness !== undefined && !AD_AWARENESS.includes(rawAwareness)) throw new ValidationError('Unknown awareness stage.');
    out.platform = rawPlatform;
    out.advertiser = str(raw.advertiser, 'Advertiser');
    out.adCopy = str(raw.adCopy, 'Ad copy');
    out.landingUrl = optionalUrl(raw.landingUrl, 'Landing page') ?? undefined;
    out.cta = str(raw.cta, 'Call to action');
    out.format = rawFormat;
    out.awareness = rawAwareness;
    out.angle = str(raw.angle, 'Angle');
    out.persona = str(raw.persona, 'Persona');
    out.hookText = str(raw.hookText, 'Hook text');
    const firstSeen = str(raw.firstSeen, 'First seen');
    if (firstSeen && !/^\d{4}-\d{2}-\d{2}$/.test(firstSeen)) throw new ValidationError('First seen must be YYYY-MM-DD.');
    out.firstSeen = firstSeen;
    if (raw.countries !== undefined) {
      if (!Array.isArray(raw.countries)) throw new ValidationError('Countries must be a list.');
      const codes = [...new Set(raw.countries.map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
      for (const code of codes) if (!/^[A-Z]{2}$/.test(code)) throw new ValidationError(`Bad country code: ${code}`);
      if (codes.length) out.countries = codes;
    }
  } else if (type === 'quote') {
    const quoteText = str(raw.quoteText, 'Quote');
    if (!quoteText) throw new ValidationError('The quote text is required.');
    if (quoteText.length > MAX_QUOTE) throw new ValidationError(`A quote can have at most ${MAX_QUOTE} characters.`);
    out.quoteText = quoteText;
    out.kinds = quoteKinds(raw.kinds);
    if (raw.source !== undefined && raw.source !== null && !QUOTE_SOURCES.includes(raw.source)) throw new ValidationError('Unknown source.');
    out.source = raw.source ?? undefined;
    out.topic = str(raw.topic, 'Product or topic');
    out.quoteKey = quoteKey(quoteText); // never taken from the client
  } else if (type === 'shop') {
    out.domain = domainOf(str(raw.domain, 'Domain')) ?? domainOf(url) ?? undefined;
  } else {
    out.shopDomain = domainOf(str(raw.shopDomain, 'Shop domain')) ?? undefined;
    if (raw.price !== undefined && raw.price !== null) {
      const price = Number(raw.price);
      if (!Number.isFinite(price) || price < 0) throw new ValidationError('Price must be a positive number.');
      out.price = price;
    }
    const currency = str(raw.currency, 'Currency')?.toUpperCase();
    if (currency && !/^[A-Z]{3}$/.test(currency)) throw new ValidationError('Currency must be a 3-letter code.');
    out.currency = currency;
  }

  // Drop empty fields so stored JSON stays small and comparable.
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as ItemDetails;
}

const MAX_QUOTE = 5000;

/** The first 300 characters, ending with "…" when cut. */
function cutTitle(s: string): string {
  return s.length <= MAX_TITLE ? s : s.slice(0, MAX_TITLE - 1) + '…';
}

function quoteKinds(value: unknown): VoiceKind[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError('Kinds must be a list.');
  for (const k of value) if (!VOICE_KINDS.includes(k as VoiceKind)) throw new ValidationError(`Unknown kind: ${String(k)}`);
  return VOICE_KINDS.filter((k) => value.includes(k));
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new ValidationError(`${label} must be text.`);
  if (value.length > MAX_TEXT) throw new ValidationError(`${label} is too long.`);
  return value;
}

function optionalUrl(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ValidationError(`${label} must be a link.`);
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new ValidationError(`${label} is not a valid link.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError(`${label} must start with http:// or https://.`);
  }
  return parsed.toString();
}

function imageUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && UPLOAD_PATH.test(value)) return value;
  return optionalUrl(value, 'Image');
}

/** "https://www.Shop.com/x" or "www.shop.com" -> "shop.com". */
function domainOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const withScheme = /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const host = new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : null;
  } catch {
    return null;
  }
}

function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, '-');
}

function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) throw new ValidationError('Tags must be a list.');
  const clean = [...new Set(tags.map((t) => normalizeTag(String(t))).filter(Boolean))].sort();
  if (clean.length > MAX_TAGS) throw new ValidationError(`Too many tags (max ${MAX_TAGS}).`);
  for (const tag of clean) {
    if (tag.length > MAX_TAG_LENGTH) throw new ValidationError(`Tag "${tag}" is too long.`);
  }
  return clean;
}
