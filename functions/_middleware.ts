import {
  resolveTenantSeoMeta,
  buildTenantJsonLd,
  injectSeoIntoHtml,
  buildRobotsTxt,
  buildSitemapXml,
  type SeoInputProfile,
  type SeoInputHomepage,
  type SeoInputPlatform,
} from '../src/lib/seo';

interface PagesMiddlewareEnv {
  APP_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface PagesMiddlewareContext {
  request: Request;
  env: PagesMiddlewareEnv;
  next: () => Promise<Response>;
}

interface EdgeTenantRow {
  id?: string;
  slug?: string;
  name?: string;
  status?: string;
  primary_domain?: string | null;
  domains?: unknown;
}

interface EdgeConfigRow {
  id?: string;
  profile?: Record<string, unknown> | null;
  homepage_config?: Record<string, unknown> | null;
  integration_config?: Record<string, unknown> | null;
}

function getOrigin(request: Request, env: PagesMiddlewareEnv): string {
  const url = new URL(request.url);
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  if (fwdHost && !/[\s/\\]/.test(fwdHost)) {
    const proto = fwdProto === 'https' || fwdProto === 'http' ? fwdProto : url.protocol.replace(':', '');
    return `${proto}://${fwdHost}`;
  }
  if (url.origin && url.origin !== 'null') {
    return url.origin.replace(/\/+$/, '');
  }
  return String(env.APP_URL || '').trim().replace(/\/+$/, '');
}

async function fetchSupabaseJson<T>(
  supabaseUrl: string,
  serviceKey: string,
  table: string,
  query: string
): Promise<T[]> {
  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/${table}?${query}`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? (data as T[]) : [];
}

function normalizeHost(raw: string): string {
  return raw.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
}

function resolveTenantFromRows(
  rows: EdgeTenantRow[],
  host: string,
  slugOverride: string
): { id: string; name: string; status: string } {
  const cleanSlug = slugOverride.trim().toLowerCase();
  if (cleanSlug) {
    const bySlug = rows.find(
      (r) =>
        String(r.slug || '').toLowerCase() === cleanSlug ||
        String(r.id || '').toLowerCase() === cleanSlug
    );
    if (bySlug && bySlug.id) {
      return {
        id: String(bySlug.id),
        name: String(bySlug.name || ''),
        status: String(bySlug.status || 'active'),
      };
    }
  }

  const cleanHost = normalizeHost(host);
  if (cleanHost && cleanHost !== 'localhost' && !cleanHost.startsWith('127.0.0.1')) {
    const noWww = cleanHost.startsWith('www.') ? cleanHost.slice(4) : cleanHost;
    const withWww = cleanHost.startsWith('www.') ? cleanHost : `www.${cleanHost}`;
    const byDomain = rows.find((r) => {
      const primary = normalizeHost(String(r.primary_domain || ''));
      if (primary && (primary === cleanHost || primary === noWww || primary === withWww)) {
        return true;
      }
      const list = Array.isArray(r.domains) ? r.domains : [];
      return list.some((d) => {
        const nd = normalizeHost(String(d || ''));
        return Boolean(nd && (nd === cleanHost || nd === noWww || nd === withWww));
      });
    });
    if (byDomain && byDomain.id) {
      return {
        id: String(byDomain.id),
        name: String(byDomain.name || ''),
        status: String(byDomain.status || 'active'),
      };
    }
  }

  const defaultRow = rows.find((r) => r.id === 'default');
  return {
    id: 'default',
    name: String(defaultRow?.name || ''),
    status: String(defaultRow?.status || 'active'),
  };
}

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const pathname = url.pathname || '/';

  // 1. Dynamic robots.txt & sitemap.xml per domain
  if (request.method === 'GET' && pathname === '/robots.txt') {
    const origin = getOrigin(request, env);
    return new Response(buildRobotsTxt(origin), {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  if (request.method === 'GET' && pathname === '/sitemap.xml') {
    const origin = getOrigin(request, env);
    return new Response(buildSitemapXml(origin), {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  // 2. Skip API & static assets
  const accept = request.headers.get('accept') || '';
  const shouldInject =
    request.method === 'GET' &&
    !pathname.startsWith('/api/') &&
    !/\.[a-zA-Z0-9]{1,8}$/.test(pathname) &&
    (accept.includes('text/html') || accept === '' || accept.includes('*/*'));

  const response = await next();
  if (!shouldInject) return response;

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('text/html')) {
    return response;
  }

  try {
    const rawHtml = await response.text();
    const origin = getOrigin(request, env);
    const supabaseUrl = String(env.SUPABASE_URL || '').trim();
    const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

    let profile: SeoInputProfile | null = null;
    let homepageConfig: SeoInputHomepage | null = null;
    let platformSeo: SeoInputPlatform | null = null;
    let tenantName = '';
    let tenantStatus = 'active';

    if (supabaseUrl && serviceKey) {
      const host = request.headers.get('x-forwarded-host') || url.host || '';
      const slugOverride =
        url.searchParams.get('tenant') || request.headers.get('x-tenant-slug') || '';

      const [tenantRows, defaultCfgRows] = await Promise.all([
        fetchSupabaseJson<EdgeTenantRow>(
          supabaseUrl,
          serviceKey,
          'mua_tenants',
          'select=id,slug,name,status,primary_domain,domains'
        ).catch(() => []),
        fetchSupabaseJson<EdgeConfigRow>(
          supabaseUrl,
          serviceKey,
          'mua_atelier_config',
          'id=eq.default&select=id,profile,homepage_config,integration_config'
        ).catch(() => []),
      ]);

      const resolved = resolveTenantFromRows(tenantRows, host, slugOverride);
      tenantName = resolved.name;
      tenantStatus = resolved.status;

      const defaultCfg = defaultCfgRows[0];
      if (
        defaultCfg?.integration_config &&
        typeof defaultCfg.integration_config.platformSeo === 'object' &&
        defaultCfg.integration_config.platformSeo !== null
      ) {
        platformSeo = defaultCfg.integration_config.platformSeo as SeoInputPlatform;
      }

      let activeCfg: EdgeConfigRow | undefined = defaultCfg;
      if (resolved.id !== 'default') {
        const tenantCfgRows = await fetchSupabaseJson<EdgeConfigRow>(
          supabaseUrl,
          serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(resolved.id)}&select=id,profile,homepage_config`
        ).catch(() => []);
        activeCfg = tenantCfgRows[0];
      }

      if (activeCfg?.profile && typeof activeCfg.profile === 'object') {
        profile = activeCfg.profile as SeoInputProfile;
      }
      if (activeCfg?.homepage_config && typeof activeCfg.homepage_config === 'object') {
        homepageConfig = activeCfg.homepage_config as SeoInputHomepage;
      }
    }

    const meta = resolveTenantSeoMeta({
      profile,
      homepageConfig,
      platformSeo,
      tenantName,
      origin,
      pathname,
      pageTitleOverride:
        tenantStatus === 'suspended'
          ? `${profile?.atelierName || tenantName || 'Layanan'} — Nonaktif Sementara`
          : undefined,
    });
    const jsonLd =
      tenantStatus === 'suspended'
        ? []
        : buildTenantJsonLd({ meta, profile, homepageConfig, origin });
    const injectedHtml = injectSeoIntoHtml(rawHtml, meta, jsonLd);

    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(injectedHtml, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}
