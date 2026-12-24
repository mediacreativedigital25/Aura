/**
 * Shared SEO & OpenGraph metadata helpers (works in Browser, Express Node, and Cloudflare Pages Edge).
 */

export interface SeoInputProfile {
  atelierName?: string;
  artistName?: string;
  tagline?: string;
  city?: string;
  province?: string;
  studioAddress?: string;
  whatsappNumber?: string;
  instagramHandle?: string;
  brandLogo?: string;
  bio?: string;
}

export interface SeoInputHomepage {
  hero?: {
    headline?: string;
    subtitle?: string;
    image?: string;
    heroImage?: string;
  };
  faq?: {
    visible?: boolean;
    items?: Array<{ q?: string; a?: string }>;
  };
  footer?: {
    description?: string;
  };
  seo?: {
    title?: string;
    description?: string;
    keywords?: string;
    ogImage?: string;
    faviconUrl?: string;
  };
}

export interface SeoInputPlatform {
  defaultOgImage?: string;
  defaultTitleSuffix?: string;
}

export interface ResolvedSeoMeta {
  title: string;
  description: string;
  keywords: string;
  siteName: string;
  ogImage: string;
  faviconUrl: string;
  canonicalUrl: string;
  robots: string;
  locale: string;
}

export function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeAbsoluteShareImageUrl(
  rawUrl: unknown,
  origin?: string
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  // Reject data: URIs for social share crawlers (WhatsApp/FB/X ignore base64 images)
  if (/^data:/i.test(trimmed)) return '';

  if (
    (/^\/api\/media\/r2\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed) ||
      /^\/api\/media\/r2\/tenants\/[a-z0-9_-]+\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) &&
    !trimmed.includes('..')
  ) {
    return origin ? `${origin.replace(/\/+$/, '')}${trimmed}` : trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (parsed.username || parsed.password) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeFaviconUrl(
  rawUrl: unknown,
  origin?: string
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed === '/favicon.svg') {
    return origin ? `${origin.replace(/\/+$/, '')}/favicon.svg` : '/favicon.svg';
  }
  return sanitizeAbsoluteShareImageUrl(trimmed, origin);
}

export function resolveRobotsForPath(pathname: string): string {
  const lower = String(pathname || '/').toLowerCase();
  if (
    lower.startsWith('/dashboard') ||
    lower.startsWith('/admin') ||
    lower.startsWith('/auth') ||
    lower.startsWith('/checkout') ||
    lower.startsWith('/cek-pesanan') ||
    lower.startsWith('/pesanan/')
  ) {
    return 'noindex, nofollow';
  }
  return 'index, follow';
}

export function truncateSeoText(text: string, maxLen: number): string {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

export function resolveTenantSeoMeta(params: {
  profile?: SeoInputProfile | null;
  homepageConfig?: SeoInputHomepage | null;
  platformSeo?: SeoInputPlatform | null;
  tenantName?: string;
  origin?: string;
  pathname?: string;
  pageTitleOverride?: string;
}): ResolvedSeoMeta {
  const profile = params.profile || {};
  const hp = params.homepageConfig || {};
  const seo = hp.seo || {};
  const platform = params.platformSeo || {};
  const origin = (params.origin || '').replace(/\/+$/, '');
  const pathname = params.pathname || '/';

  const siteName =
    String(profile.atelierName || params.tenantName || 'Platform Layanan & Reservasi Privat')
      .trim()
      .slice(0, 80);

  const tagline = String(profile.tagline || '').trim();
  const suffix = String(platform.defaultTitleSuffix || '').trim();
  const autoTitle = tagline
    ? `${siteName} – ${tagline}`
    : suffix
      ? `${siteName} – ${suffix}`
      : `${siteName} – Reservasi & Layanan Privat`;

  const title = params.pageTitleOverride
    ? truncateSeoText(params.pageTitleOverride, 75)
    : truncateSeoText(String(seo.title || '').trim() || autoTitle, 70);

  const autoDescription =
    String(hp.footer?.description || '').trim() ||
    String(hp.hero?.subtitle || '').trim() ||
    String(profile.bio || '').trim() ||
    `Pesan layanan dari ${siteName}${profile.city ? ` di ${profile.city}` : ''} dengan daftar harga transparan, portofolio lengkap, dan pelacakan pesanan praktis.`;

  const description = truncateSeoText(
    String(seo.description || '').trim() || autoDescription,
    165
  );

  const keywords = String(seo.keywords || '').trim().slice(0, 300);

  const candidateImages = [
    seo.ogImage,
    platform.defaultOgImage,
    hp.hero?.heroImage,
    hp.hero?.image,
    profile.brandLogo,
  ];
  let ogImage = '';
  for (const candidate of candidateImages) {
    const safe = sanitizeAbsoluteShareImageUrl(candidate, origin);
    if (safe) {
      ogImage = safe;
      break;
    }
  }

  let faviconUrl = '';
  for (const candidate of [seo.faviconUrl, profile.brandLogo, '/favicon.svg']) {
    const safeIcon = sanitizeFaviconUrl(candidate, origin);
    if (safeIcon) {
      faviconUrl = safeIcon;
      break;
    }
  }
  if (!faviconUrl) {
    faviconUrl = origin ? `${origin}/favicon.svg` : '/favicon.svg';
  }

  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const canonicalUrl = origin ? `${origin}${normalizedPath === '/' ? '/' : normalizedPath}` : normalizedPath;

  return {
    title,
    description,
    keywords,
    siteName,
    ogImage,
    faviconUrl,
    canonicalUrl,
    robots: resolveRobotsForPath(normalizedPath),
    locale: 'id_ID',
  };
}

export function buildTenantJsonLd(params: {
  meta: ResolvedSeoMeta;
  profile?: SeoInputProfile | null;
  homepageConfig?: SeoInputHomepage | null;
  origin?: string;
}): Array<Record<string, unknown>> {
  const profile = params.profile || {};
  const hp = params.homepageConfig || {};
  const origin = (params.origin || '').replace(/\/+$/, '');
  const graph: Array<Record<string, unknown>> = [];

  const localBusiness: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: params.meta.siteName,
    description: params.meta.description,
    url: origin || params.meta.canonicalUrl,
  };
  if (params.meta.ogImage) {
    localBusiness.image = params.meta.ogImage;
  }
  if (profile.whatsappNumber) {
    const digits = String(profile.whatsappNumber).replace(/[^0-9]/g, '');
    if (digits) localBusiness.telephone = `+${digits}`;
  }
  if (profile.studioAddress || profile.city || profile.province) {
    localBusiness.address = {
      '@type': 'PostalAddress',
      streetAddress: profile.studioAddress || undefined,
      addressLocality: profile.city || undefined,
      addressRegion: profile.province || undefined,
      addressCountry: 'ID',
    };
  }
  if (profile.instagramHandle) {
    const ig = String(profile.instagramHandle).replace(/^@/, '').trim();
    if (ig) localBusiness.sameAs = [`https://instagram.com/${ig}`];
  }
  graph.push(localBusiness);

  if (hp.faq?.visible !== false && Array.isArray(hp.faq?.items) && hp.faq.items.length > 0) {
    const mainEntity = hp.faq.items
      .filter((item) => item && String(item.q || '').trim() && String(item.a || '').trim())
      .slice(0, 12)
      .map((item) => ({
        '@type': 'Question',
        name: String(item.q).trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: String(item.a).trim(),
        },
      }));
    if (mainEntity.length > 0) {
      graph.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity,
      });
    }
  }

  return graph;
}

export function serializeJsonLdSafe(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function injectSeoIntoHtml(
  html: string,
  meta: ResolvedSeoMeta,
  jsonLd?: Array<Record<string, unknown>>
): string {
  let out = html;
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeSiteName = escapeHtmlAttr(meta.siteName);
  const safeCanonical = escapeHtmlAttr(meta.canonicalUrl);
  const safeRobots = escapeHtmlAttr(meta.robots);
  const safeOgImage = meta.ogImage ? escapeHtmlAttr(meta.ogImage) : '';
  const safeFavicon = escapeHtmlAttr(meta.faviconUrl || '/favicon.svg');
  const safeKeywords = meta.keywords ? escapeHtmlAttr(meta.keywords) : '';
  const iconTypeAttr = /\.svg($|\?)/i.test(meta.faviconUrl || '')
    ? ' type="image/svg+xml"'
    : /\.webp($|\?)/i.test(meta.faviconUrl || '')
      ? ' type="image/webp"'
      : /\.png($|\?)/i.test(meta.faviconUrl || '')
        ? ' type="image/png"'
        : '';

  // Remove existing SEO/OG/Twitter/JSON-LD/Favicon tags we replace
  out = out.replace(/<title>[\s\S]*?<\/title>/i, '');
  out = out.replace(/<meta\s+[^>]*name=["'](?:description|keywords|robots|twitter:[^"']+)["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>\s*/gi, '');
  out = out.replace(/<link\s+[^>]*rel=["'](?:canonical|icon|shortcut icon|apple-touch-icon)["'][^>]*>\s*/gi, '');
  out = out.replace(/<script\s+[^>]*id=["']app-json-ld["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const tags = [
    `<title>${safeTitle}</title>`,
    `<link rel="icon"${iconTypeAttr} href="${safeFavicon}" />`,
    `<link rel="shortcut icon" href="${safeFavicon}" />`,
    `<link rel="apple-touch-icon" href="${safeFavicon}" />`,
    `<meta name="description" content="${safeDesc}" />`,
    safeKeywords ? `<meta name="keywords" content="${safeKeywords}" />` : '',
    `<meta name="robots" content="${safeRobots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="${escapeHtmlAttr(meta.locale)}" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    safeOgImage ? `<meta property="og:image" content="${safeOgImage}" />` : '',
    safeOgImage ? `<meta property="og:image:alt" content="${safeTitle}" />` : '',
    `<meta name="twitter:card" content="${safeOgImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    safeOgImage ? `<meta name="twitter:image" content="${safeOgImage}" />` : '',
    jsonLd && jsonLd.length > 0 && meta.robots.startsWith('index')
      ? `<script id="app-json-ld" type="application/ld+json">${serializeJsonLdSafe(jsonLd)}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  if (/<\/head>/i.test(out)) {
    return out.replace(/<\/head>/i, `    ${tags}\n  </head>`);
  }
  return out;
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /dashboard/',
    'Disallow: /admin/',
    'Disallow: /auth/',
    'Disallow: /checkout',
    'Disallow: /cek-pesanan',
    'Disallow: /pesanan/',
    cleanOrigin ? `Sitemap: ${cleanOrigin}/sitemap.xml` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSitemapXml(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '') || 'https://example.com';
  const today = new Date().toISOString().slice(0, 10);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${escapeHtmlAttr(cleanOrigin)}/</loc>`,
    `    <lastmod>${today}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
  ].join('\n');
}
