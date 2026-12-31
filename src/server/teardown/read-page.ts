// Reads one page for a teardown, politely: robots.txt first, one page, plus Shopify's product data file.
import { ValidationError } from '../repo.ts';
import { isPublicWebPage, LookupError, ResponseTooLargeError, readRobots, type Fetcher, type FetchResponse } from '../shopspy/lookup.ts';
import { parseProductJs, type ProductJs } from '../offers/parse-offers.ts';
import { analysePage, type VerifiedReviews } from './analyse.ts';
import { detectPlatforms, productReviewUrl, readReviews, trustboxUrl } from '../review-platforms.ts';
import type { TeardownResult } from '../../shared/teardown.ts';

const BAD_LINK = 'Paste a full product page link, like https://brand.com/products/name.';
const MAX_LINK = 2000;

/** A pasted link as a URL; https:// is added when the scheme is missing. Local and IP addresses are refused. */
export function normaliseLink(raw: string): URL {
  const link = raw.trim();
  if (!link || link.length > MAX_LINK || /\s/.test(link)) throw new ValidationError(BAD_LINK);
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
  } catch {
    throw new ValidationError(BAD_LINK);
  }
  if (!isPublicWebPage(url)) throw new ValidationError(BAD_LINK);
  url.hash = '';
  return url;
}

const BLOCKED = "This store's robots.txt asks tools not to read this page.";

export async function readTeardown(
  link: string,
  deps: { fetcher: Fetcher; health: (domain: string) => boolean; pauseMs?: number },
): Promise<TeardownResult> {
  const url = normaliseLink(link);
  const robots = await readRobots(deps.fetcher, url.origin);
  if (!robots.allowed(url.pathname)) throw new LookupError(BLOCKED);

  let res: FetchResponse;
  try {
    res = await deps.fetcher(url.href);
  } catch (error) {
    if (error instanceof ResponseTooLargeError) throw new LookupError('That page is too large to read.');
    throw new LookupError(`Could not reach ${url.hostname}.`, { cause: error });
  }
  if (res.status >= 400) throw new LookupError(`${url.hostname} answered with an error (HTTP ${res.status}).`);
  if (res.contentType && !/html/i.test(res.contentType)) throw new LookupError('That link is not a web page.');

  const final = new URL(res.finalUrl || url.href);
  // A redirect may lead anywhere: the page it ends on must be public and allowed too.
  if (!isPublicWebPage(final)) throw new LookupError('That link redirects to a page that is not a public page.');
  const allowed = final.origin === url.origin ? robots.allowed : (await readRobots(deps.fetcher, final.origin)).allowed;
  if (!allowed(final.pathname)) throw new LookupError(BLOCKED);

  let productJs: ProductJs | null = null;
  const handle = final.pathname.replace(/\/collections\/[^/]+\/products\//, '/products/').match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/products\/([^/.]+)\/?$/i)?.[1];
  const dataPath = handle ? `/products/${handle}.js` : null;
  if (dataPath && allowed(dataPath)) {
    await new Promise((resolve) => setTimeout(resolve, deps.pauseMs ?? 500));
    try {
      const data = await deps.fetcher(`${final.origin}${dataPath}`);
      if (data.status === 200) productJs = parseProductJs(data.body);
    } catch {
      // the page alone is enough
    }
  }

  const domain = final.hostname.toLowerCase().replace(/^www\./, '');
  const verified = await readVerified(res.body, productJs?.id ?? null, deps.fetcher);
  return analysePage(res.body, { url: url.href, finalUrl: final.href, productJs, health: deps.health(domain), verified });
}

/** The page's review platform, read for this product (and an embedded TrustBox for the store). */
async function readVerified(html: string, productId: string | null, fetcher: Fetcher): Promise<VerifiedReviews> {
  const info = detectPlatforms(html);
  const robots = new Map<string, (path: string) => boolean>();
  const product = info.product && productId ? await readReviews(productReviewUrl(info.product, productId), info.product.source, fetcher, robots) : null;
  const box = trustboxUrl(info);
  const store = box ? await readReviews(box.url, box.source, fetcher, robots) : null;
  const named = !!info.product || !!info.trustpilot;
  return { product, status: product ? 'read' : named ? 'unreadable' : 'none', store, unreadable: info.unreadable };
}
