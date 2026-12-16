/**
 * Reads an image File selected by the user and resizes/compresses it,
 * then optionally uploads it to the server media endpoint (Cloudflare R2 when configured).
 */
export type MediaFolder =
  | 'logos'
  | 'packages'
  | 'portfolio'
  | 'hero'
  | 'blog'
  | 'receipts'
  | 'misc';

export function readAndCompressImage(
  file: File,
  maxWidth = 1200,
  quality = 0.84,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File yang dipilih harus berupa gambar (JPG, PNG, WebP, SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;

      if (preserveTransparency && file.type === 'image/svg+xml') {
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid atau rusak.'));
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const shouldKeepPng =
          preserveTransparency &&
          (file.type === 'image/png' ||
            file.type === 'image/webp' ||
            file.type === 'image/gif');
        const compressed = shouldKeepPng
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function getDataUrlMimeType(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i);
  return match ? match[1].toLowerCase() : 'image/jpeg';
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
  storage: 'cloudflare_r2' | 'local_server' | 'inline_data';
}> {
  const compressedDataUrl = await readAndCompressImage(
    file,
    options?.maxWidth ?? 1200,
    options?.quality ?? 0.84,
    options?.preserveTransparency ?? false
  );

  const token =
    options?.authToken ||
    (typeof window !== 'undefined' ? localStorage.getItem('aura_auth_token') : null);

  if (!token) {
    return { url: compressedDataUrl, storage: 'inline_data' };
  }

  try {
    const contentType = getDataUrlMimeType(compressedDataUrl);
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        folder: options?.folder || 'misc',
        contentType,
        base64Data: compressedDataUrl,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.url) {
        return {
          url: String(data.url),
          storage:
            data.storage === 'cloudflare_r2' ? 'cloudflare_r2' : 'local_server',
        };
      }
    }
  } catch {
    // Graceful fallback to compressed inline Data URL
  }

  return { url: compressedDataUrl, storage: 'inline_data' };
}
