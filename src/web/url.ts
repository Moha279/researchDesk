const UPLOAD_IMAGE_PATH = /^\/uploads\/[A-Za-z0-9][A-Za-z0-9_-]*\.(?:jpg|jpeg|png|webp|gif)$/i;

/** Allows only http: and https: URLs for external links; returns null for javascript:/data:/invalid values. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** Allows strict local `/uploads/*` image paths, http(s) URLs, and optionally blob: previews. */
export function safeImageUrl(raw: string | null | undefined, opts?: { allowBlob?: boolean }): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (UPLOAD_IMAGE_PATH.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    if (opts?.allowBlob && u.protocol === 'blob:') return u.href;
    return null;
  } catch {
    return null;
  }
}
