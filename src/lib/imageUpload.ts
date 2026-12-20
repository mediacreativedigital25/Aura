import { buildAuthHeaders, buildTenantHeaders, getAuthToken } from './authSession';

/**
 * Reads an image File selected by the user, compresses it,
 * and uploads it strictly to Cloudflare R2 via the server proxy endpoints.
 */
export type MediaFolder =
  | 'logos'
  | 'packages'
  | 'portfolio'
  | 'hero'
  | 'blog'
  | 'receipts'
  | 'checkout'
  | 'misc';

export function isWebpDataUrl(dataUrl: string): boolean {
  return /^data:image\/webp;base64,[A-Za-z0-9+/=\s]+$/i.test(String(dataUrl || '').trim());
}

export function readAndCompressImage(
  file: File,
  maxWidth = 1200,
  quality = 0.84,
  _preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File yang dipilih harus berupa gambar (JPG, PNG, WebP, GIF, SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;

      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid atau rusak.'));
      img.onload = () => {
        // Fallback dimensions for SVGs that omit explicit width/height attributes
        let width = img.naturalWidth || img.width || maxWidth;
        let height = img.naturalHeight || img.height || maxWidth;

        if (width > maxWidth) {
          height = Math.max(1, Math.round((height * maxWidth) / width));
          width = maxWidth;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak dapat memproses konversi gambar ke format WebP.'));
          return;
        }

        // Keep canvas transparent so PNG/SVG/WebP/GIF alpha channels are preserved in WebP
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const webpDataUrl = canvas.toDataURL('image/webp', quality);
        if (!isWebpDataUrl(webpDataUrl)) {
          reject(
            new Error(
              'Gagal mengonversi gambar ke format WebP. Gunakan browser modern yang mendukung WebP.'
            )
          );
          return;
        }
        resolve(webpDataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaAsset(
  file: File,
  options?: {
    folder?: MediaFolder;
    maxWidth?: number;
    quality?: number;
    preserveTransparency?: boolean;
    authToken?: string | null;
  }
): Promise<{
  url: string;
  key?: string;
  format: 'webp';
  storage: 'cloudflare_r2';
}> {
  const webpDataUrl = await readAndCompressImage(
    file,
    options?.maxWidth ?? 1200,
    options?.quality ?? 0.84,
    options?.preserveTransparency ?? true
  );

  if (!isWebpDataUrl(webpDataUrl)) {
    throw new Error('Konversi gambar ke WebP wajib berhasil sebelum disimpan ke R2.');
  }

  const token = options?.authToken || getAuthToken();
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, token),
    body: JSON.stringify({
      folder: options?.folder || 'misc',
      contentType: 'image/webp',
      base64Data: webpDataUrl,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(
      String(
        data?.error ||
          `Gagal mengunggah gambar WebP ke Cloudflare R2 (HTTP ${res.status}). Pastikan integrasi R2 sudah aktif.`
      )
    );
  }

  return {
    url: String(data.url),
    key: typeof data.key === 'string' ? data.key : undefined,
    format: 'webp',
    storage: 'cloudflare_r2',
  };
}

export async function uploadPublicMediaAsset(
  file: File,
  options?: {
    folder?: 'receipts' | 'checkout';
    maxWidth?: number;
    quality?: number;
  }
): Promise<{
  url: string;
  key?: string;
  format: 'webp';
  storage: 'cloudflare_r2';
}> {
  const webpDataUrl = await readAndCompressImage(
    file,
    options?.maxWidth ?? 1200,
    options?.quality ?? 0.84,
    true
  );

  if (!isWebpDataUrl(webpDataUrl)) {
    throw new Error('Konversi gambar ke WebP wajib berhasil sebelum disimpan ke R2.');
  }

  const res = await fetch('/api/public/media/upload', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...buildTenantHeaders(),
    },
    body: JSON.stringify({
      folder: options?.folder || 'checkout',
      contentType: 'image/webp',
      base64Data: webpDataUrl,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(
      String(
        data?.error ||
          `Gagal mengunggah gambar WebP ke Cloudflare R2 (HTTP ${res.status}). Hubungi admin studio.`
      )
    );
  }

  return {
    url: String(data.url),
    key: typeof data.key === 'string' ? data.key : undefined,
    format: 'webp',
    storage: 'cloudflare_r2',
  };
}

export function extractR2ObjectKeyFromUrl(mediaUrl: string, r2PublicDomain?: string): string | null {
  const trimmed = (mediaUrl || '').trim();
  if (!trimmed) return null;

  const proxyPrefix = '/api/media/r2/';
  if (trimmed.startsWith(proxyPrefix)) {
    return trimmed.slice(proxyPrefix.length);
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname.startsWith(proxyPrefix)) {
      return parsed.pathname.slice(proxyPrefix.length);
    }
    if (r2PublicDomain) {
      const domainUrl = new URL(r2PublicDomain.trim());
      if (parsed.origin === domainUrl.origin) {
        return parsed.pathname.replace(/^\/+/, '');
      }
    }
  } catch {
    // ignore non-URL strings
  }
  return null;
}

export async function deleteR2MediaAsset(
  mediaUrl: string,
  options?: { authToken?: string | null; r2PublicDomain?: string }
): Promise<boolean> {
  const key = extractR2ObjectKeyFromUrl(mediaUrl, options?.r2PublicDomain);
  if (!key) return false;
  const parts = key.split('/').filter(Boolean);
  let deleteUrl = '';
  if (parts.length === 2) {
    deleteUrl = `/api/media/r2/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
  } else if (parts.length === 4 && parts[0] === 'tenants') {
    deleteUrl = `/api/media/r2/tenants/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[2])}/${encodeURIComponent(parts[3])}`;
  } else {
    return false;
  }

  try {
    const token = options?.authToken || getAuthToken();
    const res = await fetch(deleteUrl, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: buildAuthHeaders({}, token),
    });
    return res.ok;
  } catch {
    return false;
  }
}
