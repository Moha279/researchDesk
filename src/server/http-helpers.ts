import type { Context } from 'hono';
import { ValidationError } from './repo.ts';

export const MAX_JSON_BYTES = 1_048_576; // 1 MiB
export const UPLOAD_PATH = /^\/uploads\/[A-Za-z0-9][A-Za-z0-9_-]*\.(?:jpg|jpeg|png|webp|gif)$/i;

/** Error with an explicit HTTP status code handled centrally by app.onError. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Reads a request body as UTF-8 text up to `maxBytes`, throwing 413 if exceeded. */
export async function readJsonText(c: Context, maxBytes = MAX_JSON_BYTES): Promise<string> {
  const lengthHeader = c.req.header('content-length');
  if (lengthHeader !== undefined) {
    const declared = Number(lengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, 'Request body is too large.');
    }
  }
  const raw = await c.req.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new HttpError(413, 'Request body is too large.');
  }
  return raw;
}

/** Requires Content-Type: application/json, enforces size cap, and returns a plain JSON object. */
export async function jsonBody(c: Context, maxBytes = MAX_JSON_BYTES): Promise<Record<string, unknown>> {
  const contentType = c.req.header('content-type');
  if (!contentType || !/^application\/json\b/i.test(contentType.trim())) {
    throw new HttpError(415, 'Content-Type must be application/json.');
  }
  const raw = await readJsonText(c, maxBytes);
  const body = JSON.parse(raw) as unknown;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}
