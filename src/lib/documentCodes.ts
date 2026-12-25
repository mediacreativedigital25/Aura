import { Booking, ExpenseItem } from '../types/mua';
import { getYearMonthInTz } from './timezone';

export type DocumentPrefix = 'CL' | 'SO' | 'BL' | 'IN' | 'CE';

const SHORT_CLIENT_CODE_REGEX = /^[1-9][A-Z]\d{3}$/;

export function isShortClientCode(code?: string): boolean {
  return Boolean(code && SHORT_CLIENT_CODE_REGEX.test(code.trim().toUpperCase()));
}

function getClientInitialLetter(clientName?: string): string {
  const normalized = (clientName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  const match = normalized.match(/[A-Z]/);
  return match ? match[0] : 'A';
}

export function generateNextClientCode(
  bookings: Booking[],
  clientName?: string
): string {
  const letter = getClientInitialLetter(clientName);
  const pattern = new RegExp(`^([1-9])${letter}(\\d{3})$`);

  let maxIndex = -1;
  for (const b of bookings) {
    const code = b.clientCode?.trim().toUpperCase();
    if (!code) continue;
    const match = code.match(pattern);
    if (match) {
      const tier = parseInt(match[1], 10);
      const seq = parseInt(match[2], 10);
      if (!Number.isNaN(tier) && !Number.isNaN(seq) && seq >= 1) {
        const index = (tier - 1) * 999 + (seq - 1);
        if (index > maxIndex) {
          maxIndex = index;
        }
      }
    }
  }

  const nextIndex = maxIndex + 1;
  const nextTier = Math.min(9, Math.floor(nextIndex / 999) + 1);
  const nextSeq = (nextIndex % 999) + 1;

  return `${nextTier}${letter}${String(nextSeq).padStart(3, '0')}`;
}

let activeDocumentTenantCode = '01';

export function normalizeTenantCode(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '01';
  if (/^\d+$/.test(cleaned)) {
    return cleaned.length === 1 ? `0${cleaned}` : cleaned.slice(0, 6);
  }
  return cleaned.slice(0, 6);
}

let activeDocumentTimezone: string = 'Asia/Jakarta';

export function setActiveDocumentTimezone(tz?: string): void {
  if (tz === 'Asia/Jakarta' || tz === 'Asia/Makassar' || tz === 'Asia/Jayapura') {
    activeDocumentTimezone = tz;
  } else {
    activeDocumentTimezone = 'Asia/Jakarta';
  }
}

export function getActiveDocumentTimezone(): string {
  return activeDocumentTimezone;
}

export function setActiveDocumentTenantCode(code?: string): void {
  activeDocumentTenantCode = normalizeTenantCode(code);
}

export function getActiveDocumentTenantCode(): string {
  return activeDocumentTenantCode;
}

function getYearMonthSegment(dateInput?: string): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return getYearMonthInTz(activeDocumentTimezone, safeDate);
}

function getFieldForPrefix(booking: Booking, prefix: DocumentPrefix): string | undefined {
  switch (prefix) {
    case 'CL':
      return booking.clientCode;
    case 'SO':
      return booking.soCode;
    case 'BL':
      return booking.blCode;
    case 'IN':
      return booking.inCode;
  }
}

export function generateNextDocumentCode(
  prefix: DocumentPrefix,
  bookings: Booking[],
  dateInput?: string,
  clientName?: string,
  tenantCode?: string
): string {
  if (prefix === 'CL') {
    return generateNextClientCode(bookings, clientName);
  }

  const tCode = normalizeTenantCode(tenantCode || activeDocumentTenantCode);
  const ym = getYearMonthSegment(dateInput);
  const pattern =
    tCode === '01'
      ? new RegExp(`^${prefix}(?:${tCode})?${ym}(\\d{4,})$`)
      : new RegExp(`^${prefix}${tCode}${ym}(\\d{4,})$`);

  let maxSeq = 0;
  for (const b of bookings) {
    const code = getFieldForPrefix(b, prefix);
    if (!code) continue;
    const match = code.trim().match(pattern);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  return `${prefix}${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function resolveClientCode(
  bookings: Booking[],
  clientPhone: string,
  clientEmail?: string,
  _dateInput?: string,
  clientName?: string
): string {
  const cleanPhone = clientPhone.replace(/[^0-9]/g, '');
  const cleanEmail = clientEmail?.trim().toLowerCase();

  const existing = bookings.find((b) => {
    if (!isShortClientCode(b.clientCode)) return false;
    const bPhone = b.clientPhone.replace(/[^0-9]/g, '');
    const phoneMatch = cleanPhone && bPhone && bPhone === cleanPhone;
    const emailMatch =
      cleanEmail && b.clientEmail && b.clientEmail.trim().toLowerCase() === cleanEmail;
    return Boolean(phoneMatch || emailMatch);
  });

  if (existing?.clientCode && isShortClientCode(existing.clientCode)) {
    return existing.clientCode.trim().toUpperCase();
  }

  return generateNextClientCode(bookings, clientName);
}

export function normalizeBookingsWithDocumentCodes(
  bookings: Booking[],
  tenantCode?: string
): Booking[] {
  const tCode = normalizeTenantCode(tenantCode || activeDocumentTenantCode);
  const result: Booking[] = [];
  // Process oldest to newest so sequence numbers stay consistent
  const ordered = [...bookings].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const normalizedMap = new Map<string, Booking>();

  for (const b of ordered) {
    const updated = { ...b };
    const refDate = updated.createdAt;

    if (!isShortClientCode(updated.clientCode)) {
      updated.clientCode = resolveClientCode(
        result,
        updated.clientPhone,
        updated.clientEmail,
        refDate,
        updated.clientName
      );
    } else if (updated.clientCode) {
      updated.clientCode = updated.clientCode.trim().toUpperCase();
    }

    if (!updated.soCode) {
      updated.soCode = generateNextDocumentCode('SO', result, refDate, undefined, tCode);
    }

    const isConfirmedToBooking =
      updated.status === 'confirmed' ||
      updated.status === 'reminder_sent' ||
      updated.status === 'completed';

    if (isConfirmedToBooking && !updated.blCode) {
      updated.blCode = generateNextDocumentCode('BL', result, refDate, undefined, tCode);
      updated.blConfirmedAt = updated.blConfirmedAt || updated.createdAt;
    }

    result.push(updated);
    normalizedMap.set(updated.id, updated);
  }

  // Return in original array order
  return bookings.map((b) => normalizedMap.get(b.id) || b);
}

export function generateNextExpenseCode(
  expenses: ExpenseItem[],
  dateInput?: string,
  tenantCode?: string
): string {
  const tCode = normalizeTenantCode(tenantCode || activeDocumentTenantCode);
  const ym = getYearMonthSegment(dateInput);
  const pattern =
    tCode === '01'
      ? new RegExp(`^CE(?:${tCode})?${ym}(\\d{4,})$`)
      : new RegExp(`^CE${tCode}${ym}(\\d{4,})$`);

  let maxSeq = 0;
  for (const exp of expenses) {
    const code = exp.expenseCode;
    if (!code) continue;
    const match = code.trim().match(pattern);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  return `CE${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
}

const DOC_CODE_SEQ_REGEX = /^([A-Z]+)(?:[A-Z0-9]*?)(20\d{2}(?:0[1-9]|1[0-2]))(\d+)$/;

/**
 * Compares two document codes descending (newest / highest number first).
 * Handles codes with optional tenantCode + YYYYMM + sequence (e.g. SO012026120005, IN012026120004,
 * BL012026120003, BY012026120002, KB012026120001, CE012026120001).
 */
export function compareDocumentCodesDesc(a?: string, b?: string): number {
  const strA = String(a || '').trim().toUpperCase();
  const strB = String(b || '').trim().toUpperCase();
  if (!strA && !strB) return 0;
  if (!strA) return 1;
  if (!strB) return -1;

  const matchA = strA.match(DOC_CODE_SEQ_REGEX);
  const matchB = strB.match(DOC_CODE_SEQ_REGEX);

  if (matchA && matchB) {
    const ymDiff = Number(matchB[2]) - Number(matchA[2]);
    if (ymDiff !== 0) return ymDiff;
    if (matchA[1] === matchB[1]) {
      const seqDiff = Number(matchB[3]) - Number(matchA[3]);
      if (seqDiff !== 0) return seqDiff;
    }
  }

  return strB.localeCompare(strA, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortBookingsNewestFirst(
  list: Booking[],
  primaryField: 'so' | 'in' | 'bl' | 'bill' = 'so'
): Booking[] {
  return [...list].sort((a, b) => {
    const getCode = (item: Booking) => {
      if (primaryField === 'in') return item.inCode;
      if (primaryField === 'bl') return item.blCode;
      if (primaryField === 'bill') return item.inCode || item.blCode || item.soCode || item.bookingCode;
      return item.soCode || item.bookingCode;
    };

    const codeA = getCode(a);
    const codeB = getCode(b);

    // For bill view where prefixes may mix (e.g. IN vs SO), only compare by code if both share the same prefix
    const prefixA = String(codeA || '').trim().toUpperCase().match(/^([A-Z]+)/)?.[1] || '';
    const prefixB = String(codeB || '').trim().toUpperCase().match(/^([A-Z]+)/)?.[1] || '';

    if (primaryField !== 'bill' || (prefixA && prefixA === prefixB)) {
      const codeDiff = compareDocumentCodesDesc(codeA, codeB);
      if (codeDiff !== 0) return codeDiff;
    }

    const timeA = new Date(
      (primaryField === 'in'
        ? a.inCreatedAt
        : primaryField === 'bl'
        ? a.blConfirmedAt
        : primaryField === 'bill'
        ? a.inCreatedAt || a.createdAt
        : a.createdAt) ||
        a.createdAt ||
        0
    ).getTime();
    const timeB = new Date(
      (primaryField === 'in'
        ? b.inCreatedAt
        : primaryField === 'bl'
        ? b.blConfirmedAt
        : primaryField === 'bill'
        ? b.inCreatedAt || b.createdAt
        : b.createdAt) ||
        b.createdAt ||
        0
    ).getTime();
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeB !== timeA) {
      return timeB - timeA;
    }

    return compareDocumentCodesDesc(a.soCode || a.bookingCode, b.soCode || b.bookingCode);
  });
}

export function sortByNewestCodeOrDate<T extends { date?: string; createdAt?: string }>(
  list: T[],
  getCode: (item: T) => string | undefined
): T[] {
  return [...list].sort((a, b) => {
    const codeDiff = compareDocumentCodesDesc(getCode(a), getCode(b));
    if (codeDiff !== 0) return codeDiff;

    const dateA = String(a.date || '').trim();
    const dateB = String(b.date || '').trim();
    if (dateA !== dateB) return dateB.localeCompare(dateA);

    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB)) return timeB - timeA;
    return 0;
  });
}

export function sortByNewestDateThenCode<T extends { date?: string; createdAt?: string }>(
  list: T[],
  getCode: (item: T) => string | undefined
): T[] {
  return [...list].sort((a, b) => {
    const dateA = String(a.date || '').trim();
    const dateB = String(b.date || '').trim();
    if (dateA !== dateB) return dateB.localeCompare(dateA);

    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeB !== timeA) {
      return timeB - timeA;
    }

    return compareDocumentCodesDesc(getCode(a), getCode(b));
  });
}
