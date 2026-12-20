/**
 * Client helper for Indonesian Administrative Regions (Wilayah Indonesia)
 * Data Source: https://www.emsifa.com/api-wilayah-indonesia/v2
 */

export interface WilayahProvince {
  id: string;
  name: string;
  capital?: string;
  lat?: number;
  lng?: number;
  has_path?: boolean;
}

export interface WilayahRegency {
  id: string;
  name: string;
  capital?: string;
  lat?: number;
  lng?: number;
  has_path?: boolean;
  province?: { id: string; name: string };
}

export interface WilayahDistrict {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  has_path?: boolean;
}

export interface WilayahVillage {
  id: string;
  name: string;
  postal_code?: string;
  lat?: number;
  lng?: number;
  has_path?: boolean;
}

const BASE_URL = 'https://www.emsifa.com/api-wilayah-indonesia/v2';
const memoryCache = new Map<string, any>();

async function fetchWithCache<T>(endpoint: string): Promise<T> {
  // 1. Check in-memory cache
  if (memoryCache.has(endpoint)) {
    return memoryCache.get(endpoint) as T;
  }

  // 2. Fetch from API
  const response = await fetch(`${BASE_URL}${endpoint}`);
  if (!response.ok) {
    throw new Error(`Gagal memuat data wilayah: HTTP ${response.status}`);
  }

  const json = await response.json();
  const data = (json && json.data) ? json.data : json;

  // Save to runtime memory cache
  memoryCache.set(endpoint, data);

  return data as T;
}

/**
 * Mengambil seluruh daftar provinsi di Indonesia
 */
export async function getProvinces(): Promise<WilayahProvince[]> {
  try {
    return await fetchWithCache<WilayahProvince[]>('/provinces.json');
  } catch (err) {
    console.warn('Gagal memuat provinsi dari API emsifa, menggunakan fallback offline:', err);
    // Fallback dasar provinsi terpopuler jika offline
    return [
      { id: '31', name: 'DKI Jakarta', lat: -6.2, lng: 106.816666 },
      { id: '32', name: 'Jawa Barat', lat: -6.9, lng: 107.61 },
      { id: '36', name: 'Banten', lat: -6.116667, lng: 106.15 },
      { id: '33', name: 'Jawa Tengah', lat: -6.966667, lng: 110.416667 },
      { id: '34', name: 'DI Yogyakarta', lat: -7.8, lng: 110.366667 },
      { id: '35', name: 'Jawa Timur', lat: -7.266667, lng: 112.716667 },
      { id: '51', name: 'Bali', lat: -8.65, lng: 115.216667 },
    ];
  }
}

/**
 * Mengambil daftar kabupaten / kota berdasarkan ID Provinsi
 */
export async function getRegencies(provinceId: string): Promise<WilayahRegency[]> {
  if (!provinceId) return [];
  try {
    return await fetchWithCache<WilayahRegency[]>(`/regencies/${provinceId}.json`);
  } catch (err) {
    console.warn(`Gagal memuat kota/kabupaten untuk provinsi ${provinceId}:`, err);
    return [];
  }
}

/**
 * Mengambil daftar kecamatan berdasarkan ID Kabupaten / Kota
 */
export async function getDistricts(regencyId: string): Promise<WilayahDistrict[]> {
  if (!regencyId) return [];
  try {
    return await fetchWithCache<WilayahDistrict[]>(`/districts/${regencyId}.json`);
  } catch (err) {
    console.warn(`Gagal memuat kecamatan untuk kota ${regencyId}:`, err);
    return [];
  }
}

/**
 * Mengambil daftar kelurahan / desa berdasarkan ID Kecamatan
 */
export async function getVillages(districtId: string): Promise<WilayahVillage[]> {
  if (!districtId) return [];
  try {
    return await fetchWithCache<WilayahVillage[]>(`/villages/${districtId}.json`);
  } catch (err) {
    console.warn(`Gagal memuat kelurahan/desa untuk kecamatan ${districtId}:`, err);
    return [];
  }
}

/**
 * Menghasilkan tautan Google Maps dari koordinat atau query alamat
 */
export function generateGoogleMapsUrl(lat?: number | string, lng?: number | string, query?: string): string {
  if (lat && lng) {
    return `https://maps.google.com/?q=${lat},${lng}`;
  }
  if (query) {
    return `https://maps.google.com/?q=${encodeURIComponent(query)}`;
  }
  return '';
}

/**
 * Menghitung perkiraan jarak garis lurus (Haversine) dalam satuan kilometer (1 desimal).
 */
export function calculateDistanceKm(
  originLat?: number | string,
  originLng?: number | string,
  destLat?: number | string,
  destLng?: number | string
): number | undefined {
  const lat1 = Number(originLat);
  const lng1 = Number(originLng);
  const lat2 = Number(destLat);
  const lng2 = Number(destLng);

  if (
    originLat === undefined ||
    originLat === '' ||
    originLng === undefined ||
    originLng === '' ||
    destLat === undefined ||
    destLat === '' ||
    destLng === undefined ||
    destLng === ''
  ) {
    return undefined;
  }

  if (![lat1, lng1, lat2, lng2].every((n) => Number.isFinite(n))) {
    return undefined;
  }
  if (Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || Math.abs(lng1) > 180 || Math.abs(lng2) > 180) {
    return undefined;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Radius bumi dalam km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const km = R * c;
  return Math.round(km * 10) / 10;
}

/**
 * Memformat angka jarak kilometer ke format lokal Indonesia (contoh: "12,4 km").
 */
export function formatDistanceKm(km?: number | null): string {
  if (km === undefined || km === null || !Number.isFinite(km) || km < 0) return '-';
  if (km < 1) {
    return `${km.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  }
  if (km >= 100) {
    return `${Math.round(km).toLocaleString('id-ID')} km`;
  }
  return `${km.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}
