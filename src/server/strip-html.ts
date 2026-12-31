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

/** Removes <tag>...</tag> blocks (case-insensitive) without regex tag filtering. */
export function stripHtmlBlocks(html: string, tags: readonly string[]): string {
  if (!tags.length || !html.includes('<')) return html;
  const lower = html.toLowerCase();
  const names = tags.map((t) => t.toLowerCase());
  let out = '';
  let pos = 0;

  while (pos < html.length) {
    let start = -1;
    let matched = '';
    for (const tag of names) {
      let search = pos;
      while (search < html.length) {
        const idx = lower.indexOf(`<${tag}`, search);
        if (idx === -1) break;
        if (isTagBoundary(lower[idx + 1 + tag.length])) {
          if (start === -1 || idx < start) {
            start = idx;
            matched = tag;
          }
          break;
        }
        search = idx + 1;
      }
    }
    if (start === -1) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, start) + ' ';
    const openEnd = findTagEnd(html, start + 1 + matched.length);
    if (openEnd === -1) break;
    let selfClose = openEnd - 1;
    while (selfClose > start && (html[selfClose] === ' ' || html[selfClose] === '\t' || html[selfClose] === '\n' || html[selfClose] === '\r')) {
      selfClose--;
    }
    if (html[selfClose] === '/') {
      pos = openEnd + 1;
      continue;
    }
    let closeSearch = openEnd + 1;
    let nextPos = html.length;
    while (closeSearch < html.length) {
      const closeIdx = lower.indexOf(`</${matched}`, closeSearch);
      if (closeIdx === -1) break;
      const after = lower[closeIdx + 2 + matched.length];
      if (after === '>' || after === ' ' || after === '\t' || after === '\n' || after === '\r' || after === '\f') {
        const closeEnd = html.indexOf('>', closeIdx + 2 + matched.length);
        nextPos = closeEnd === -1 ? html.length : closeEnd + 1;
        break;
      }
      closeSearch = closeIdx + 2;
    }
    pos = nextPos;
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
