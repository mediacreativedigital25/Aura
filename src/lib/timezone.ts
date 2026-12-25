export type IndonesiaTimezone = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';

export type IndonesiaTimezoneAbbr = 'WIB' | 'WITA' | 'WIT';

export interface TimezoneOption {
  value: IndonesiaTimezone;
  abbr: IndonesiaTimezoneAbbr;
  offsetLabel: string;
  label: string;
  regions: string;
}

export const INDONESIA_TIMEZONE_OPTIONS: TimezoneOption[] = [
  {
    value: 'Asia/Jakarta',
    abbr: 'WIB',
    offsetLabel: 'UTC+7',
    label: 'WIB — Waktu Indonesia Barat (UTC+7)',
    regions: 'Sumatra, Jawa, Kalimantan Barat, Kalimantan Tengah',
  },
  {
    value: 'Asia/Makassar',
    abbr: 'WITA',
    offsetLabel: 'UTC+8',
    label: 'WITA — Waktu Indonesia Tengah (UTC+8)',
    regions: 'Bali, NTB, NTT, Kalimantan Selatan/Timur/Utara, Sulawesi',
  },
  {
    value: 'Asia/Jayapura',
    abbr: 'WIT',
    offsetLabel: 'UTC+9',
    label: 'WIT — Waktu Indonesia Timur (UTC+9)',
    regions: 'Maluku, Maluku Utara, seluruh Papua',
  },
];

export const DEFAULT_TENANT_TIMEZONE: IndonesiaTimezone = 'Asia/Jakarta';

const VALID_TIMEZONES = new Set<IndonesiaTimezone>([
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
]);

export function isValidIndonesiaTimezone(raw?: string | null): raw is IndonesiaTimezone {
  if (!raw) return false;
  return VALID_TIMEZONES.has(raw.trim() as IndonesiaTimezone);
}

/**
 * Detect Indonesian IANA timezone from province (primary) or city (fallback).
 */
export function detectIndonesiaTimezoneFromLocation(
  province?: string | null,
  city?: string | null
): IndonesiaTimezone {
  const norm = (v?: string | null) =>
    String(v || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const p = norm(province);
  const c = norm(city);
  const combined = `${p} ${c}`.trim();
  if (!combined) return DEFAULT_TENANT_TIMEZONE;

  // WIT (UTC+9): Maluku, Maluku Utara, seluruh Papua
  const witProvinceTokens = ['MALUKU', 'PAPUA'];
  if (witProvinceTokens.some((tok) => p.includes(tok))) {
    return 'Asia/Jayapura';
  }

  // WITA (UTC+8): Bali, NTB, NTT, Kalimantan Selatan/Timur/Utara, seluruh Sulawesi, Gorontalo
  const witaProvinceTokens = [
    'BALI',
    'NUSA TENGGARA BARAT',
    'NUSA TENGGARA TIMUR',
    'NTB',
    'NTT',
    'KALIMANTAN SELATAN',
    'KALIMANTAN TIMUR',
    'KALIMANTAN UTARA',
    'SULAWESI',
    'GORONTALO',
  ];
  if (witaProvinceTokens.some((tok) => p.includes(tok))) {
    return 'Asia/Makassar';
  }

  // WIB (UTC+7): jika provinsi terisi dan bukan WIT/WITA
  if (p) {
    return 'Asia/Jakarta';
  }

  // Fallback jika provinsi kosong, tebak dari nama kota/kabupaten populer
  const witCityTokens = [
    'AMBON',
    'TUAL',
    'TERNATE',
    'TIDORE',
    'JAYAPURA',
    'SORONG',
    'MANOKWARI',
    'MERAUKE',
    'TIMIKA',
    'MIMIKA',
    'BIAK',
    'NABIRE',
    'WAMENA',
    'FAKFAK',
    'KAIMANA',
  ];
  if (witCityTokens.some((tok) => c.includes(tok))) {
    return 'Asia/Jayapura';
  }

  const witaCityTokens = [
    'DENPASAR',
    'BADUNG',
    'GIANYAR',
    'UBUD',
    'TABANAN',
    'BULELENG',
    'SINGARAJA',
    'KLUNGKUNG',
    'KARANGASEM',
    'JEMBRANA',
    'BANGLI',
    'MATARAM',
    'LOMBOK',
    'BIMA',
    'SUMBAWA',
    'DOMPU',
    'KUPANG',
    'LABUAN BAJO',
    'MANGGARAI',
    'ENDE',
    'SIKKA',
    'FLORES',
    'SUMBA',
    'BANJARMASIN',
    'BANJARBARU',
    'MARTAPURA',
    'BALIKPAPAN',
    'SAMARINDA',
    'BONTANG',
    'KUTAI',
    'BERAU',
    'TARAKAN',
    'NUNUKAN',
    'BULUNGAN',
    'MAKASSAR',
    'GOWA',
    'MAROS',
    'PAREPARE',
    'PALOPO',
    'BONE',
    'BULUKUMBA',
    'TORAJA',
    'PALU',
    'POSO',
    'BANGGAI',
    'DONGGALA',
    'KENDARI',
    'BAUBAU',
    'KONAWE',
    'KOLAKA',
    'MAMUJU',
    'POLEWALI',
    'MANADO',
    'BITUNG',
    'TOMOHON',
    'MINAHASA',
    'KOTAMOBAGU',
    'GORONTALO',
  ];
  if (witaCityTokens.some((tok) => c.includes(tok))) {
    return 'Asia/Makassar';
  }

  return DEFAULT_TENANT_TIMEZONE;
}

export interface TenantTimezoneSource {
  timezone?: string | null;
  province?: string | null;
  city?: string | null;
}

/**
 * Resolve effective tenant timezone: explicit override first, then auto-detect from province/city, then WIB.
 */
export function resolveTenantTimezone(source?: TenantTimezoneSource | null): IndonesiaTimezone {
  if (source && isValidIndonesiaTimezone(source.timezone)) {
    return source.timezone;
  }
  return detectIndonesiaTimezoneFromLocation(source?.province, source?.city);
}

export function getTimezoneAbbr(tz?: string | null): IndonesiaTimezoneAbbr {
  if (tz === 'Asia/Makassar') return 'WITA';
  if (tz === 'Asia/Jayapura') return 'WIT';
  return 'WIB';
}

export function getTimezoneOption(tz?: string | null): TimezoneOption {
  const valid = isValidIndonesiaTimezone(tz) ? tz : DEFAULT_TENANT_TIMEZONE;
  return (
    INDONESIA_TIMEZONE_OPTIONS.find((item) => item.value === valid) ||
    INDONESIA_TIMEZONE_OPTIONS[0]
  );
}

export function getTenantTimezoneAbbr(source?: TenantTimezoneSource | null): IndonesiaTimezoneAbbr {
  return getTimezoneAbbr(resolveTenantTimezone(source));
}

/**
 * Return current date as YYYY-MM-DD in the tenant's timezone (not browser/UTC).
 */
export function getTodayDateStringInTz(
  sourceOrTz?: TenantTimezoneSource | string | null,
  date: Date = new Date()
): string {
  const tz =
    typeof sourceOrTz === 'string'
      ? isValidIndonesiaTimezone(sourceOrTz)
        ? sourceOrTz
        : DEFAULT_TENANT_TIMEZONE
      : resolveTenantTimezone(sourceOrTz);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || String(date.getFullYear());
  const m = parts.find((p) => p.type === 'month')?.value || String(date.getMonth() + 1).padStart(2, '0');
  const d = parts.find((p) => p.type === 'day')?.value || String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Return YYYYMM string in the tenant's timezone (for document code sequencing).
 */
export function getYearMonthInTz(
  sourceOrTz?: TenantTimezoneSource | string | null,
  date: Date = new Date()
): string {
  const iso = getTodayDateStringInTz(sourceOrTz, date);
  return iso.slice(0, 4) + iso.slice(5, 7);
}

/**
 * Format an ISO timestamp in Indonesian locale using the tenant's timezone, appending WIB/WITA/WIT.
 */
export function formatDateTimeInTz(
  iso?: string | Date | null,
  sourceOrTz?: TenantTimezoneSource | string | null,
  options?: { withTimeZoneLabel?: boolean; monthStyle?: 'short' | 'long' }
): string {
  if (!iso) return '-';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return typeof iso === 'string' ? iso : '-';
  const tz =
    typeof sourceOrTz === 'string'
      ? isValidIndonesiaTimezone(sourceOrTz)
        ? sourceOrTz
        : DEFAULT_TENANT_TIMEZONE
      : resolveTenantTimezone(sourceOrTz);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: tz,
    day: '2-digit',
    month: options?.monthStyle || 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  if (options?.withTimeZoneLabel === false) return formatted;
  return `${formatted} ${getTimezoneAbbr(tz)}`;
}

/**
 * Replace standalone WIB/WITA/WIT tokens in rendered messages or hours text with the tenant's timezone abbreviation.
 * Leaves other text untouched and avoids double-replacing substrings inside words.
 */
export function applyTenantTimezoneLabel(
  text: string,
  sourceOrTz?: TenantTimezoneSource | string | null
): string {
  if (!text) return '';
  const abbr =
    typeof sourceOrTz === 'string'
      ? getTimezoneAbbr(sourceOrTz)
      : getTenantTimezoneAbbr(sourceOrTz);
  return text.replace(/\bWIB\b/g, abbr);
}
