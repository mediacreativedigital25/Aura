/**
 * Supabase client, SQL schema migration, and sync helpers for Aura Atelier
 */
import { buildAuthHeaders } from './authSession';

export const SUPABASE_SQL_MIGRATION = `-- Schema Database Lengkap Supabase untuk Aura Atelier MUA
-- Aman dijalankan berulang kali (idempotent). Copy-paste ke SQL Editor Supabase Anda.

-- 1. Tabel Paket Layanan & Harga
CREATE TABLE IF NOT EXISTS mua_packages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  service_division TEXT DEFAULT 'makeup',
  price BIGINT NOT NULL,
  duration_hours NUMERIC NOT NULL DEFAULT 0,
  down_payment_min BIGINT NOT NULL DEFAULT 0,
  description TEXT,
  inclusions JSONB DEFAULT '[]'::jsonb,
  is_popular BOOLEAN DEFAULT false,
  image TEXT,
  tagline TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE mua_packages ADD COLUMN IF NOT EXISTS service_division TEXT DEFAULT 'makeup';
ALTER TABLE mua_packages ALTER COLUMN duration_hours SET DEFAULT 0;
ALTER TABLE mua_packages ADD COLUMN IF NOT EXISTS down_payment_min BIGINT NOT NULL DEFAULT 0;
ALTER TABLE mua_packages ALTER COLUMN down_payment_min SET DEFAULT 0;

-- 2. Tabel Penjualan, Booking List & Invoice
CREATE TABLE IF NOT EXISTS mua_bookings (
  id TEXT PRIMARY KEY,
  booking_code TEXT UNIQUE NOT NULL,
  client_code TEXT,
  so_code TEXT,
  bl_code TEXT,
  in_code TEXT,
  so_confirmed_at TIMESTAMPTZ,
  bl_confirmed_at TIMESTAMPTZ,
  in_created_at TIMESTAMPTZ,
  booking_category TEXT DEFAULT 'makeup',
  decor_event_type TEXT,
  decor_width_meters NUMERIC,
  partner_name TEXT,
  parents_name TEXT,
  akad_time TEXT,
  additional_makeup_count INT DEFAULT 0,
  social_media_handle TEXT,
  decor_package_id TEXT,
  decor_package_name TEXT,
  decor_price BIGINT,
  makeup_price BIGINT,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  client_email TEXT,
  service_id TEXT,
  service_name TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_time TEXT NOT NULL,
  event_location TEXT NOT NULL,
  guest_count INT DEFAULT 1,
  notes TEXT,
  subtotal_price BIGINT,
  discount BIGINT DEFAULT 0,
  total_price BIGINT NOT NULL,
  dp_paid BIGINT DEFAULT 0,
  payment_status TEXT DEFAULT 'unpaid',
  payment_receipt_url TEXT,
  payment_receipt_date TEXT,
  rundown JSONB DEFAULT '[]'::jsonb,
  assigned_assistant TEXT,
  dress_notes TEXT,
  skin_notes TEXT,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  reminder_status JSONB DEFAULT '{}'::jsonb,
  reminder_logs JSONB DEFAULT '[]'::jsonb
);

ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS client_code TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS so_code TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS bl_code TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS in_code TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS so_confirmed_at TIMESTAMPTZ;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS bl_confirmed_at TIMESTAMPTZ;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS in_created_at TIMESTAMPTZ;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS booking_category TEXT DEFAULT 'makeup';
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS decor_event_type TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS decor_width_meters NUMERIC;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS partner_name TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS parents_name TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS akad_time TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS additional_makeup_count INT DEFAULT 0;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS social_media_handle TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS decor_package_id TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS decor_package_name TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS decor_price BIGINT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS makeup_price BIGINT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS subtotal_price BIGINT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS discount BIGINT DEFAULT 0;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid';
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS payment_receipt_url TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS payment_receipt_date TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS rundown JSONB DEFAULT '[]'::jsonb;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS assigned_assistant TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS dress_notes TEXT;
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS skin_notes TEXT;

-- 3. Tabel Portofolio Riasan
CREATE TABLE IF NOT EXISTS mua_portfolio (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  client_name TEXT,
  date TEXT,
  image TEXT NOT NULL,
  before_image TEXT,
  makeup_look TEXT,
  complexion_type TEXT,
  products_used JSONB DEFAULT '[]'::jsonb,
  description TEXT,
  is_featured BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Tabel Ulasan Klien
CREATE TABLE IF NOT EXISTS mua_reviews (
  id TEXT PRIMARY KEY,
  client_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL,
  event_date TEXT,
  client_photo TEXT,
  verified_booking_code TEXT,
  is_published BOOLEAN DEFAULT true,
  admin_reply TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Tabel Blokir Jadwal Kalender
CREATE TABLE IF NOT EXISTS mua_schedule_blocks (
  date TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  is_full_day_blocked BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Tabel Akun Kas & Bank
CREATE TABLE IF NOT EXISTS mua_cash_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  account_number TEXT,
  account_holder TEXT,
  opening_balance BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  show_in_checkout BOOLEAN NOT NULL DEFAULT true,
  qris_image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Tabel Transaksi Pembayaran & Mutasi Kas/Bank
CREATE TABLE IF NOT EXISTS mua_payment_transactions (
  id TEXT PRIMARY KEY,
  receipt_code TEXT UNIQUE NOT NULL,
  date TEXT NOT NULL,
  booking_id TEXT,
  client_code TEXT,
  client_name TEXT,
  invoice_code TEXT,
  account_id TEXT NOT NULL,
  account_name TEXT NOT NULL,
  direction TEXT NOT NULL,
  category TEXT NOT NULL,
  amount BIGINT NOT NULL,
  method TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Tabel Konfigurasi Profil Studio, Brand Logo & Homepage
CREATE TABLE IF NOT EXISTS mua_atelier_config (
  id TEXT PRIMARY KEY,
  profile JSONB NOT NULL,
  homepage_config JSONB NOT NULL,
  integration_config JSONB DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE mua_atelier_config ADD COLUMN IF NOT EXISTS integration_config JSONB DEFAULT '{}'::jsonb;

-- 9. Tabel Akun Pengguna & Role (Hanya diakses oleh Server via Service Role Key)
CREATE TABLE IF NOT EXISTS mua_users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Super Admin', 'Owner', 'Admin', 'Client')),
  avatar TEXT,
  whatsapp TEXT,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE mua_users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE mua_users ADD COLUMN IF NOT EXISTS whatsapp TEXT;

-- 10. Tabel Tenant & Multi-Domain (SaaS Platform)
CREATE TABLE IF NOT EXISTS mua_tenants (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  domains JSONB DEFAULT '[]'::jsonb,
  primary_domain TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  plan TEXT NOT NULL DEFAULT 'pro',
  owner_email TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO mua_tenants (id, slug, name, status, plan)
VALUES ('default', 'default', 'Aura Atelier Makeup', 'active', 'enterprise')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE mua_tenants ADD COLUMN IF NOT EXISTS tenant_code TEXT;

-- Partisi Multi-Tenant: tambahkan tenant_id ke seluruh tabel operasional
ALTER TABLE mua_packages ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_bookings ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_portfolio ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_reviews ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_schedule_blocks ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_cash_accounts ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_cash_accounts ADD COLUMN IF NOT EXISTS show_in_checkout BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE mua_cash_accounts ADD COLUMN IF NOT EXISTS qris_image_url TEXT;
ALTER TABLE mua_payment_transactions ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_atelier_config ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mua_users ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';

-- Jadikan constraint unik scoped per tenant agar antar studio tidak bentrok
ALTER TABLE mua_bookings DROP CONSTRAINT IF EXISTS mua_bookings_booking_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mua_bookings_tenant_code ON mua_bookings (tenant_id, booking_code);

ALTER TABLE mua_payment_transactions DROP CONSTRAINT IF EXISTS mua_payment_transactions_receipt_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mua_tx_tenant_code ON mua_payment_transactions (tenant_id, receipt_code);

ALTER TABLE mua_users DROP CONSTRAINT IF EXISTS mua_users_username_key;
ALTER TABLE mua_users DROP CONSTRAINT IF EXISTS mua_users_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mua_users_tenant_username ON mua_users (tenant_id, username);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mua_users_tenant_email ON mua_users (tenant_id, email);

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mua_schedule_blocks_pkey' AND conrelid = 'mua_schedule_blocks'::regclass
  ) THEN
    ALTER TABLE mua_schedule_blocks DROP CONSTRAINT mua_schedule_blocks_pkey;
    ALTER TABLE mua_schedule_blocks ADD PRIMARY KEY (tenant_id, date);
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_mua_packages_tenant ON mua_packages (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_bookings_tenant ON mua_bookings (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_portfolio_tenant ON mua_portfolio (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_reviews_tenant ON mua_reviews (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_cash_accounts_tenant ON mua_cash_accounts (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_tx_tenant ON mua_payment_transactions (tenant_id);
CREATE INDEX IF NOT EXISTS idx_mua_users_tenant ON mua_users (tenant_id);

-- Aktifkan Row Level Security (RLS) secara ketat
ALTER TABLE mua_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_portfolio ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_schedule_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_atelier_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE mua_tenants ENABLE ROW LEVEL SECURITY;

-- Hapus policy terbuka lama jika ada
DROP POLICY IF EXISTS "Allow Sync Packages" ON mua_packages;
DROP POLICY IF EXISTS "Allow Sync Portfolio" ON mua_portfolio;
DROP POLICY IF EXISTS "Allow Sync Reviews" ON mua_reviews;
DROP POLICY IF EXISTS "Allow Sync Blocks" ON mua_schedule_blocks;
DROP POLICY IF EXISTS "Allow Sync Bookings" ON mua_bookings;
DROP POLICY IF EXISTS "Allow Sync Cash Accounts" ON mua_cash_accounts;
DROP POLICY IF EXISTS "Allow Sync Payment Transactions" ON mua_payment_transactions;
DROP POLICY IF EXISTS "Allow Sync Atelier Config" ON mua_atelier_config;
DROP POLICY IF EXISTS "Public Insert Booking" ON mua_bookings;
DROP POLICY IF EXISTS "Public Insert Review" ON mua_reviews;

-- Hapus seluruh policy baca publik lintas tenant:
-- Semua akses data (publik maupun admin) wajib melewati API server (Service Role Key)
-- agar selalu terfilter berdasarkan tenant_id / domain aktif dan melindungi integration_config.
DROP POLICY IF EXISTS "Public Read Packages" ON mua_packages;
DROP POLICY IF EXISTS "Public Read Portfolio" ON mua_portfolio;
DROP POLICY IF EXISTS "Public Read Reviews" ON mua_reviews;
DROP POLICY IF EXISTS "Public Read Blocks" ON mua_schedule_blocks;
DROP POLICY IF EXISTS "Public Read Atelier Config" ON mua_atelier_config;
DROP POLICY IF EXISTS "Public Read Tenants" ON mua_tenants;

-- Pastikan role server (service_role) memiliki izin penuh pada seluruh tabel aplikasi
-- (tetap tanpa akses langsung untuk role anon/authenticated karena RLS aktif ketat)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.mua_packages,
  public.mua_bookings,
  public.mua_portfolio,
  public.mua_reviews,
  public.mua_schedule_blocks,
  public.mua_cash_accounts,
  public.mua_payment_transactions,
  public.mua_atelier_config,
  public.mua_users,
  public.mua_tenants
TO service_role;

-- 11. Tabel Reset Kata Sandi OTP WhatsApp (Hanya diakses oleh Server via Service Role Key)
CREATE TABLE IF NOT EXISTS mua_password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  otp_hash TEXT NOT NULL,
  reset_token_hash TEXT,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mua_password_resets_user_id ON mua_password_resets (user_id);
CREATE INDEX IF NOT EXISTS idx_mua_password_resets_expires_at ON mua_password_resets (expires_at);

ALTER TABLE mua_password_resets ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mua_password_resets TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
`;

export interface SupabaseTableStatus {
  table: string;
  exists: boolean;
  error?: string;
}

export interface SupabaseTestResult {
  success: boolean;
  message: string;
  tables?: SupabaseTableStatus[];
  usingServiceRole?: boolean;
}

export async function testSupabaseConnection(
  url: string,
  anonKey: string,
  authToken?: string | null
): Promise<SupabaseTestResult> {
  if (authToken) {
    try {
      const res = await fetch('/api/supabase/test', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({ supabaseUrl: url, supabaseAnonKey: anonKey }),
      });
      const data = await res.json();
      return {
        success: Boolean(data.success),
        message: data.message || data.error || 'Pengujian selesai.',
        tables: data.tables,
        usingServiceRole: data.usingServiceRole,
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Gagal menghubungi server aplikasi.',
      };
    }
  }

  if (!url || !anonKey) {
    return {
      success: false,
      message: 'Supabase URL dan Anon Key harus diisi.',
    };
  }

  try {
    const cleanUrl = url.replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/rest/v1/mua_packages?select=id&limit=1`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    });

    if (res.ok) {
      return {
        success: true,
        message: 'Koneksi ke Supabase berhasil! Tabel siap digunakan.',
      };
    }
    if (res.status === 404 || res.status === 400) {
      return {
        success: true,
        message:
          'Koneksi ke Supabase aktif, namun tabel belum dibuat. Salin lalu jalankan Script SQL Schema pada SQL Editor Supabase Anda.',
      };
    }
    return {
      success: false,
      message: `Supabase merespon status ${res.status}: ${res.statusText}. Pastikan Anon Key benar.`,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Koneksi gagal';
    return {
      success: false,
      message: `Gagal menghubungi Supabase: ${errorMsg}`,
    };
  }
}
