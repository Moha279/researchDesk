function isTagBoundary(ch: string | undefined): boolean {
  return ch === '>' || ch === '/' || ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';
}

function findTagEnd(html: string, from: number): number {
  let quote = '';
  let afterEq = false;
  for (let i = from; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (afterEq && (ch === '"' || ch === "'")) {
      quote = ch;
      afterEq = false;
    } else if (ch === '=') {
      afterEq = true;
    } else if (ch === '>') {
      return i;
    } else if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r' && ch !== '\f') {
      afterEq = false;
    }
  }
  return -1;
}

function findNextTagStart(lower: string, tag: string, from: number): number {
  let search = from;
  while (search < lower.length) {
    const idx = lower.indexOf(`<${tag}`, search);
    if (idx === -1) return -1;
    if (isTagBoundary(lower[idx + 1 + tag.length])) return idx;
    search = idx + 1;
  }
  return -1;
}

/** Finds the end index (exclusive) of the closing tag matching `matched` after `openEnd`. */
export function findCloseTagEnd(lower: string, matched: string, openEnd: number): number {
  let closeSearch = openEnd + 1;
  while (closeSearch < lower.length) {
    const closeIdx = lower.indexOf(`</${matched}`, closeSearch);
    if (closeIdx === -1) return lower.length;
    const after = lower[closeIdx + 2 + matched.length];
    if (after === '>' || after === ' ' || after === '\t' || after === '\n' || after === '\r' || after === '\f') {
      const closeEnd = lower.indexOf('>', closeIdx + 2 + matched.length);
      return closeEnd === -1 ? lower.length : closeEnd + 1;
    }
    closeSearch = closeIdx + 2;
  }
  return lower.length;
}

/** True when the opening tag ending at `openEnd` is self-closing (`.../>`). */
export function isSelfClosingTag(html: string, start: number, openEnd: number): boolean {
  let selfClose = openEnd - 1;
  while (
    selfClose > start &&
    (html[selfClose] === ' ' || html[selfClose] === '\t' || html[selfClose] === '\n' || html[selfClose] === '\r')
  ) {
    selfClose--;
  }
  return html[selfClose] === '/';
}

/** Removes <tag>...</tag> blocks (case-insensitive) in linear time without regex tag filtering. */
export function stripHtmlBlocks(html: string, tags: readonly string[]): string {
  if (!tags.length || !html.includes('<')) return html;
  const lower = html.toLowerCase();
  const names = tags.map((t) => t.toLowerCase());
  const nextIdx = names.map((tag) => findNextTagStart(lower, tag, 0));
  let out = '';
  let pos = 0;

  while (pos < html.length) {
    let start = -1;
    let matched = '';
    for (let i = 0; i < names.length; i++) {
      let idx = nextIdx[i]!;
      if (idx !== -1 && idx < pos) {
        idx = findNextTagStart(lower, names[i]!, pos);
        nextIdx[i] = idx;
      }
      if (idx !== -1 && (start === -1 || idx < start)) {
        start = idx;
        matched = names[i]!;
      }
    }
    if (start === -1) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, start) + ' ';
    const openEnd = findTagEnd(html, start + 1 + matched.length);
    if (openEnd === -1) break;
    if (isSelfClosingTag(html, start, openEnd)) {
      pos = openEnd + 1;
      continue;
    }
    pos = findCloseTagEnd(lower, matched, openEnd);
  }
  return out;
}

/** Replaces <tag>...</tag> blocks using a linear scan and a replacer receiving (openTag, inner, fullBlock). */
export function replaceHtmlBlocks(
  html: string,
  tag: string,
  replacer: (openTag: string, inner: string, full: string) => string,
): string {
  if (!html.includes('<')) return html;
  const lower = html.toLowerCase();
  const name = tag.toLowerCase();
  let out = '';
  let pos = 0;

  while (pos < html.length) {
    const start = findNextTagStart(lower, name, pos);
    if (start === -1) {
      out += html.slice(pos);
      break;
    }
    const openEnd = findTagEnd(html, start + 1 + name.length);
    if (openEnd === -1) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, start);
    if (isSelfClosingTag(html, start, openEnd)) {
      const full = html.slice(start, openEnd + 1);
      out += replacer(full, '', full);
      pos = openEnd + 1;
      continue;
    }
    const closeEnd = findCloseTagEnd(lower, name, openEnd);
    const closeStart = lower.lastIndexOf(`</${name}`, closeEnd - 1);
    const openTag = html.slice(start, openEnd + 1);
    const inner = closeStart > openEnd ? html.slice(openEnd + 1, closeStart) : html.slice(openEnd + 1, closeEnd);
    const full = html.slice(start, closeEnd);
    out += replacer(openTag, inner, full);
    pos = closeEnd;
  }
  return out;
}

/** Extracts inner contents of `<tag>...</tag>` blocks linearly (case-insensitive) without backtracking regex. */
export function extractTagBlocks(xml: string, tag: string): string[] {
  if (!xml.includes('<')) return [];
  const lower = xml.toLowerCase();
  const name = tag.toLowerCase();
  const out: string[] = [];
  let pos = 0;

  while (pos < xml.length) {
    const start = findNextTagStart(lower, name, pos);
    if (start === -1) break;
    const openEnd = findTagEnd(xml, start + 1 + name.length);
    if (openEnd === -1) break;
    if (isSelfClosingTag(xml, start, openEnd)) {
      pos = openEnd + 1;
      continue;
    }
    const closeEnd = findCloseTagEnd(lower, name, openEnd);
    const closeStart = lower.lastIndexOf(`</${name}`, closeEnd - 1);
    if (closeStart > openEnd) {
      out.push(xml.slice(openEnd + 1, closeStart));
    }
    pos = closeEnd;
  }
  return out;
}

/** Replaces <...> tags with spaces; leaves stray '<' without a closing '>' intact. */
export function stripHtmlTags(html: string): string {
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt === -1) {
      out += html.slice(pos);
      break;
    }
    const gt = html.indexOf('>', lt + 1);
    if (gt === -1) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, lt) + ' ';
    pos = gt + 1;
  }
  return out;
}

/** Replaces HTML comments (<!-- ... -->) with spaces. */
export function stripHtmlComments(html: string): string {
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const start = html.indexOf('<!--', pos);
    if (start === -1) {
      out += html.slice(pos);
      break;
    }
    const end = html.indexOf('-->', start + 4);
    out += html.slice(pos, start) + ' ';
    pos = end === -1 ? html.length : end + 3;
  }
  return out;
}
