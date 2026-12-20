import type { ChangelogCategory, ChangelogEntry, ChangelogItemType } from '../types/mua';

export const DEFAULT_CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'chg-v1-0-9',
    version: 'V1.0.9',
    releaseDate: '2026-12-19',
    title: 'Penguatan Isolasi Multi-Tenant & Audit Keamanan Produksi',
    summary:
      'Audit menyeluruh serta pengamanan isolasi data lintas tenant, penguncian akses database dan kredensial server, serta perapihan antarmuka agar siap deploy produksi.',
    category: 'perbaikan',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'fixed',
        text: 'Reset menyeluruh state katalog, profil, halaman depan, dan setelan integrasi saat berpindah tenant agar data tenant sebelumnya tidak terbawa.',
      },
      {
        type: 'fixed',
        text: 'Penghapusan pewarisan konfigurasi runtime overlay dari tenant default ke tenant lain pada server Express.',
      },
      {
        type: 'fixed',
        text: 'Pencegahan tabrakan/overwrite ID lintas tenant saat sinkronisasi database, penggunaan ID unik sisi server pada pesanan dan ulasan publik, serta pembersihan data turunan saat tenant dihapus (akun Super Admin tetap aman).',
      },
      {
        type: 'improved',
        text: 'Penutupan seluruh policy baca publik lintas tenant pada skrip SQL RLS Supabase agar akses data wajib melewati server.',
      },
      {
        type: 'improved',
        text: 'Pembatasan endpoint pengelolaan Supabase (test/push/pull), tes R2, dan pengaturan infrastruktur khusus Super Admin, pengikatan SUPABASE_SERVICE_ROLE_KEY hanya ke SUPABASE_URL server, serta penghapusan fallback password default Super Admin.',
      },
      {
        type: 'improved',
        text: 'Penggantian popup window.confirm pada hapus promosi dengan tombol konfirmasi dua-klik langsung di tabel.',
      },
    ],
  },
  {
    id: 'chg-v1-0-8',
    version: 'V1.0.8',
    releaseDate: '2026-12-19',
    title: 'Sistem Langganan SaaS, Checkout QRIS & Kode Unik Tenant',
    summary:
      'Aktivasi penuh manajemen layanan & langganan tenant, checkout paket dengan konfirmasi QRIS otomatis, pemisahan invoice SaaS, serta awalan kode tenant pada seluruh nomor dokumen.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Penambahan kode unik Tenant (01, 02, dst.) sebagai awalan otomatis pada dokumen SO, BL, IN, dan bukti bayar BY (contoh: SO012026120001).',
      },
      {
        type: 'added',
        text: 'Menu Layanan & Langganan untuk tenant menampilkan paket dari Super Admin lengkap dengan alur checkout dan aktivasi otomatis setelah pembayaran terkonfirmasi.',
      },
      {
        type: 'added',
        text: 'Dukungan upload gambar QRIS pada rekening pembayaran platform SaaS serta pemisahan invoice penjualan studio dari tagihan langganan SaaS.',
      },
      {
        type: 'improved',
        text: 'Pemusatan menu Manajemen Akun & Role serta Integrasi Server khusus di grup menu Super Admin.',
      },
    ],
  },
  {
    id: 'chg-v1-0-7',
    version: 'V1.0.7',
    releaseDate: '2026-12-18',
    title: 'Modul Pengeluaran (Expense Claims) & Workflow Persetujuan Role',
    summary:
      'Penambahan fitur pencatatan klaim pengeluaran kas studio dengan nomor otomatis CE2026120001, upload bukti nota, serta alur persetujuan bertingkat Owner dan Admin.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Menu Pengeluaran (Expense) pada grup Keuangan & Kas lengkap dengan tabel data dan filter status.',
      },
      {
        type: 'added',
        text: 'Format penomoran otomatis CE + Tahun + Bulan + Nomor Urut (contoh: CE2026120001).',
      },
      {
        type: 'improved',
        text: 'Alur persetujuan: transaksi oleh Admin otomatis pending dan membutuhkan approval Owner/Super Admin melalui modal Edit, sedangkan transaksi oleh Owner otomatis disetujui.',
      },
      {
        type: 'added',
        text: 'Dukungan upload bukti nota/kuitansi pengeluaran dengan pratinjau langsung.',
      },
    ],
  },
  {
    id: 'chg-v1-0-6',
    version: 'V1.0.6',
    releaseDate: '2026-12-18',
    title: 'Penyeragaman Card, Navbar & Menu Changelog',
    summary:
      'Penyederhanaan tampilan workspace admin agar lebih ringkas, konsisten antar menu, serta penambahan menu Changelog dengan format versi terstruktur.',
    category: 'tampilan',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Menu Changelog di dashboard admin dengan format versi V1.0.1, V1.0.2, dan seterusnya beserta filter tanggal, pencarian, serta manajemen catatan rilis.',
      },
      {
        type: 'improved',
        text: 'Penyeragaman ukuran dan padding seluruh card (KPI, Kas & Bank, Paket Layanan, Portofolio, Promosi, dan Pengaturan) agar lebih ringkas dan proporsional.',
      },
      {
        type: 'improved',
        text: 'Penyederhanaan navbar atas, sidebar, dan halaman login serta pengalihan halaman utama pasca-login langsung ke menu Overview.',
      },
    ],
  },
  {
    id: 'chg-v1-0-5',
    version: 'V1.0.5',
    releaseDate: '2026-12-16',
    title: 'Standarisasi Filter Tanggal & Pencarian Lintas Menu',
    summary:
      'Menghadirkan toolbar filter rentang tanggal, pencarian instan, dan dropdown filter yang seragam di setiap halaman operasional admin.',
    category: 'peningkatan',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Komponen toolbar filter terpadu dengan kotak rentang tanggal (Dari – Sampai), pencarian cepat, filter status/kategori, dan tombol Reset.',
      },
      {
        type: 'improved',
        text: 'Tampilan halaman langsung dimulai dari breadcrumb dan toolbar filter tanpa judul serta sub-judul yang berulang.',
      },
      {
        type: 'improved',
        text: 'Perapihan tata letak form reservasi publik dan dashboard agar lebih mudah diisi di desktop maupun mobile.',
      },
    ],
  },
  {
    id: 'chg-v1-0-4',
    version: 'V1.0.4',
    releaseDate: '2026-12-12',
    title: 'Kategori Paket Dinamis & Katalog Layanan Terpadu',
    summary:
      'Seluruh kategori layanan dan jenis acara kini sepenuhnya dinamis mengikuti data master tanpa label statis yang terkunci.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Menu manajemen Kategori Paket dan Jenis Acara yang terhubung langsung ke daftar harga, promosi, laporan, dan halaman reservasi publik.',
      },
      {
        type: 'improved',
        text: 'Sinkronisasi filter kategori pada menu Sales Order, Booking List, Invoice, Promosi, serta Laporan Penjualan per Layanan.',
      },
      {
        type: 'fixed',
        text: 'Perbaikan pembacaan kategori dinamis saat membuat paket baru maupun saat checkout layanan.',
      },
    ],
  },
  {
    id: 'chg-v1-0-3',
    version: 'V1.0.3',
    releaseDate: '2026-12-07',
    title: 'Otomasi Pesan WhatsApp Fonnte & Editor Template',
    summary:
      'Integrasi penuh gateway WhatsApp Fonnte dengan editor template pesan dan antrean pengingat jadwal serta tagihan jatuh tempo.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Editor Template Pesan WhatsApp dengan sisip variabel cepat ({clientName}, {eventDate}, {soCode}, dll.) dan pratinjau pesan secara langsung.',
      },
      {
        type: 'added',
        text: 'Antrean pengingat otomatis H-7, H-3, H-1, Hari-H, dan tagihan terlambat dengan pengiriman batch satu klik via Fonnte API.',
      },
      {
        type: 'improved',
        text: 'Log riwayat pengiriman pengingat tercatat langsung pada detail masing-masing transaksi.',
      },
    ],
  },
  {
    id: 'chg-v1-0-2',
    version: 'V1.0.2',
    releaseDate: '2026-12-03',
    title: 'Integrasi Database Supabase, Cloudflare R2 & Modul Keuangan',
    summary:
      'Penyimpanan data persisten real-time menggunakan PostgreSQL Supabase dan penyimpanan media permanen ke Cloudflare R2.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Modul Pembayaran lengkap mencakup List Tagihan, Terima Pembayaran, Akun Kas & Bank, serta Laporan Arus Kas & Piutang.',
      },
      {
        type: 'added',
        text: 'Upload aset gambar (logo, foto paket, portofolio, dan bukti transfer) langsung ke Cloudflare R2 Object Storage.',
      },
      {
        type: 'improved',
        text: 'Keamanan autentikasi berbasis sesi server, manajemen role tim (Super Admin, Owner, Admin, Client), dan perlindungan RLS database.',
      },
    ],
  },
  {
    id: 'chg-v1-0-1',
    version: 'V1.0.1',
    releaseDate: '2026-11-28',
    title: 'Rilis Perdana Sistem Studio & Reservasi',
    summary:
      'Peluncuran awal aplikasi terpadu untuk manajemen studio rias & dekorasi, halaman beranda publik, serta alur Sales Order hingga Invoice.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Alur dokumen terstruktur dari Sales Order (SO), Booking List (BL), hingga Invoice (IN) beserta cetak kwitansi dan rundown hari-H.',
      },
      {
        type: 'added',
        text: 'Halaman beranda publik, kalender ketersediaan tanggal, galeri portofolio, ulasan pelanggan, dan checkout reservasi online.',
      },
      {
        type: 'added',
        text: 'Editor Homepage Studio untuk mengatur visibilitas, konten, dan gaya visual tiap section secara langsung.',
      },
    ],
  },
];

const VALID_CATEGORIES: ReadonlySet<ChangelogCategory> = new Set([
  'fitur',
  'peningkatan',
  'perbaikan',
  'tampilan',
]);

const VALID_ITEM_TYPES: ReadonlySet<ChangelogItemType> = new Set([
  'added',
  'improved',
  'fixed',
]);

/**
 * Normalize version string to canonical format like "V1.0.1", "V1.0.2", etc.
 */
export function normalizeChangelogVersion(raw: string): string {
  const cleaned = String(raw || '').trim().toUpperCase();
  const match = cleaned.match(/V?\s*(\d+)\.(\d+)\.(\d+)/i);
  if (match) {
    return `V${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
  }
  const simpleDigits = cleaned.replace(/[^0-9]/g, '');
  if (simpleDigits.length >= 3) {
    return `V${simpleDigits[0]}.${simpleDigits[1]}.${Number(simpleDigits.slice(2))}`;
  }
  if (simpleDigits.length > 0) {
    return `V1.0.${Number(simpleDigits)}`;
  }
  return 'V1.0.1';
}

export function compareChangelogVersionsDesc(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const m = normalizeChangelogVersion(v).match(/^V(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return [0, 0, 0];
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const [aMaj, aMin, aPatch] = parse(a);
  const [bMaj, bMin, bPatch] = parse(b);
  if (aMaj !== bMaj) return bMaj - aMaj;
  if (aMin !== bMin) return bMin - aMin;
  return bPatch - aPatch;
}

export function getNextChangelogVersion(entries: ChangelogEntry[]): string {
  if (!entries || entries.length === 0) return 'V1.0.1';
  const sorted = [...entries].sort((a, b) =>
    compareChangelogVersionsDesc(a.version, b.version)
  );
  const latest = normalizeChangelogVersion(sorted[0].version);
  const match = latest.match(/^V(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return 'V1.0.1';
  return `V${Number(match[1])}.${Number(match[2])}.${Number(match[3]) + 1}`;
}

export function sanitizeChangelogEntries(raw: unknown): ChangelogEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CHANGELOG_ENTRIES;
  }

  const parsed: ChangelogEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const version = normalizeChangelogVersion(String(obj.version || ''));
    const title = String(obj.title || '').trim();
    if (!title) continue;

    const rawCat = String(obj.category || 'fitur').trim() as ChangelogCategory;
    const category: ChangelogCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'fitur';

    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items = rawItems
      .map((it) => {
        if (!it || typeof it !== 'object') return null;
        const itObj = it as Record<string, unknown>;
        const text = String(itObj.text || '').trim();
        if (!text) return null;
        const rawType = String(itObj.type || 'added').trim() as ChangelogItemType;
        const type: ChangelogItemType = VALID_ITEM_TYPES.has(rawType) ? rawType : 'added';
        return { type, text: text.slice(0, 600) };
      })
      .filter((x): x is { type: ChangelogItemType; text: string } => x !== null);

    parsed.push({
      id: String(obj.id || `chg-${Date.now()}-${i}`),
      version,
      releaseDate:
        typeof obj.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.releaseDate.trim())
          ? obj.releaseDate.trim()
          : new Date().toISOString().split('T')[0],
      title: title.slice(0, 140),
      summary: String(obj.summary || '').trim().slice(0, 500),
      category,
      author: typeof obj.author === 'string' ? obj.author.trim().slice(0, 80) : undefined,
      items: items.length > 0 ? items : [{ type: 'added', text: title.slice(0, 600) }],
    });
  }

  if (parsed.length === 0) return DEFAULT_CHANGELOG_ENTRIES;
  return parsed.sort((a, b) => compareChangelogVersionsDesc(a.version, b.version));
}
