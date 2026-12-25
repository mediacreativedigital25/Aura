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

export type SupportedImageMime = 'image/webp' | 'image/jpeg' | 'image/png';
export type SupportedImageFormat = 'webp' | 'jpeg' | 'png';

export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB per file

export function estimateDataUrlByteLength(dataUrl: string): number {
  const commaIdx = String(dataUrl || '').indexOf(',');
  if (commaIdx < 0) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!b64) return 0;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function isWebpDataUrl(dataUrl: string): boolean {
  return /^data:image\/webp;base64,[A-Za-z0-9+/=\s]+$/i.test(String(dataUrl || '').trim());
}

export function detectImageMimeFromDataUrl(dataUrl: string): SupportedImageMime | null {
  const match = /^data:(image\/(?:webp|jpeg|png));base64,[A-Za-z0-9+/=\s]+$/i.exec(
    String(dataUrl || '').trim()
  );
  if (!match) return null;
  return match[1].toLowerCase() as SupportedImageMime;
}

export function isSupportedImageDataUrl(dataUrl: string): boolean {
  return detectImageMimeFromDataUrl(dataUrl) !== null;
}

function isAcceptedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  const name = (file.name || '').toLowerCase();
  return /\.(jpe?g|png|webp|gif|heic|heif|bmp|svg)$/.test(name);
}

function mimeToFormat(mime: SupportedImageMime): SupportedImageFormat {
  if (mime === 'image/jpeg') return 'jpeg';
  if (mime === 'image/png') return 'png';
  return 'webp';
}

export function readAndCompressImage(
  file: File,
  maxWidth = 1200,
  quality = 0.84,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!isAcceptedImageFile(file)) {
      reject(new Error('File yang dipilih harus berupa gambar yang valid (JPG, PNG, atau WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;

      const img = new Image();
      img.onerror = () =>
        reject(
          new Error(
            'Format gambar tidak dapat dibaca. Jika foto berformat HEIC, coba ubah ke JPG/PNG lalu unggah kembali.'
          )
        );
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
          reject(new Error('Browser tidak dapat memproses gambar ini.'));
          return;
        }

        const finalizeWithinLimit = (candidateUrl: string, mime: SupportedImageMime): void => {
          if (estimateDataUrlByteLength(candidateUrl) <= MAX_IMAGE_UPLOAD_BYTES) {
            resolve(candidateUrl);
            return;
          }

          // Turunkan kualitas bertahap bila hasil kompresi awal masih > 2 MB
          if (mime === 'image/webp' || mime === 'image/jpeg') {
            const steps = [0.72, 0.58, 0.45].filter((q) => q < quality);
            for (const q of steps) {
              const retryUrl = canvas.toDataURL(mime, q);
              if (
                detectImageMimeFromDataUrl(retryUrl) === mime &&
                estimateDataUrlByteLength(retryUrl) <= MAX_IMAGE_UPLOAD_BYTES
              ) {
                resolve(retryUrl);
                return;
              }
            }
          }

          reject(
            new Error(
              'Ukuran file gambar melebihi batas maksimum 2 MB. Silakan gunakan gambar yang lebih kecil.'
            )
          );
        };

        // 1) Utamakan WebP (didukung Chrome, Android, Firefox, desktop)
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const webpDataUrl = canvas.toDataURL('image/webp', quality);
        if (isWebpDataUrl(webpDataUrl)) {
          finalizeWithinLimit(webpDataUrl, 'image/webp');
          return;
        }

        // 2) Fallback otomatis untuk iOS Safari (canvas WebP export tidak didukung):
        //    - Simpan sebagai PNG bila perlu menjaga transparansi logo/ikon berukuran kecil
        //    - Selain itu kompres ke JPEG agar ukuran ringan di ponsel
        const fileMime = (file.type || '').toLowerCase();
        const mayHaveAlpha =
          fileMime === 'image/png' ||
          fileMime === 'image/svg+xml' ||
          fileMime === 'image/webp' ||
          fileMime === 'image/gif';

        if (preserveTransparency && mayHaveAlpha && maxWidth <= 800) {
          const pngDataUrl = canvas.toDataURL('image/png');
          if (
            detectImageMimeFromDataUrl(pngDataUrl) === 'image/png' &&
            estimateDataUrlByteLength(pngDataUrl) <= MAX_IMAGE_UPLOAD_BYTES
          ) {
            resolve(pngDataUrl);
            return;
          }
        }

        // Isi latar putih sebelum export JPEG agar area transparan tidak berubah menjadi hitam
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
        if (detectImageMimeFromDataUrl(jpegDataUrl) === 'image/jpeg') {
          finalizeWithinLimit(jpegDataUrl, 'image/jpeg');
          return;
        }

        const fallbackPngUrl = canvas.toDataURL('image/png');
        if (isSupportedImageDataUrl(fallbackPngUrl)) {
          finalizeWithinLimit(fallbackPngUrl, 'image/png');
          return;
        }

        reject(
          new Error(
            'Gagal memproses gambar. Silakan coba pilih foto JPG/PNG lain.'
          )
        );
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
  format: SupportedImageFormat;
  storage: 'cloudflare_r2';
}> {
  const imageDataUrl = await readAndCompressImage(
    file,
    options?.maxWidth ?? 1200,
    options?.quality ?? 0.84,
    options?.preserveTransparency ?? true
  );

  const detectedMime = detectImageMimeFromDataUrl(imageDataUrl);
  if (!detectedMime) {
    throw new Error('Gagal memproses gambar sebelum diunggah.');
  }
  if (estimateDataUrlByteLength(imageDataUrl) > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('Ukuran file gambar melebihi batas maksimum 2 MB. Silakan gunakan gambar yang lebih kecil.');
  }

  const token = options?.authToken || getAuthToken();
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, token),
    body: JSON.stringify({
      folder: options?.folder || 'misc',
      contentType: detectedMime,
      base64Data: imageDataUrl,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(
      String(
        data?.error ||
          'Gagal mengunggah gambar. Pastikan layanan penyimpanan media sedang aktif.'
      )
    );
  }

  return {
    url: String(data.url),
    key: typeof data.key === 'string' ? data.key : undefined,
    format:
      data.format === 'jpeg' || data.format === 'png' || data.format === 'webp'
        ? data.format
        : mimeToFormat(detectedMime),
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
  format: SupportedImageFormat;
  storage: 'cloudflare_r2';
}> {
  const imageDataUrl = await readAndCompressImage(
    file,
    options?.maxWidth ?? 1200,
    options?.quality ?? 0.84,
    true
  );

  const detectedMime = detectImageMimeFromDataUrl(imageDataUrl);
  if (!detectedMime) {
    throw new Error('Gagal memproses gambar sebelum diunggah.');
  }
  if (estimateDataUrlByteLength(imageDataUrl) > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('Ukuran file gambar melebihi batas maksimum 2 MB. Silakan gunakan gambar yang lebih kecil.');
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
      contentType: detectedMime,
      base64Data: imageDataUrl,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(
      String(
        data?.error ||
          'Gagal mengunggah gambar. Silakan coba lagi atau hubungi admin bisnis.'
      )
    );
  }

  return {
    url: String(data.url),
    key: typeof data.key === 'string' ? data.key : undefined,
    format:
      data.format === 'jpeg' || data.format === 'png' || data.format === 'webp'
        ? data.format
        : mimeToFormat(detectedMime),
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
