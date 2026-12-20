export interface SafeUrlOptions {
  allowPdfDataUrl?: boolean;
  allowMedia?: boolean;
  allowImageDataUrl?: boolean;
}

/**
 * Validates that a URL is safe to use inside an anchor `href` or display `src`.
 * Blocks dangerous schemes (`javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`,
 * credential-stuffed URLs, and protocol-relative URLs).
 */
export function isSafeDisplayUrl(rawUrl?: string | null, options?: SafeUrlOptions): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;

  if (options?.allowMedia !== false) {
    if (
      (/^\/api\/media\/r2\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed) ||
        /^\/api\/media\/r2\/tenants\/[a-z0-9_-]+\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) &&
      !trimmed.includes('..')
    ) {
      return true;
    }
  }

  if (options?.allowImageDataUrl !== false) {
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
      return true;
    }
  }

  if (
    options?.allowPdfDataUrl &&
    /^data:application\/pdf;base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)
  ) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function getSafeHref(
  rawUrl?: string | null,
  options?: SafeUrlOptions
): string | undefined {
  if (!isSafeDisplayUrl(rawUrl, options)) return undefined;
  return String(rawUrl).trim();
}
