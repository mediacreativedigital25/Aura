import type { ChangelogCategory, ChangelogEntry, ChangelogItemType } from '../types/mua';

export const DEFAULT_CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'chg-v1-0-14',
    version: 'V1.0.14',
    releaseDate: '2026-12-24',
    title: 'Kebijakan DP Fleksibel Per Produk, Input Nominal Bertitik & Galeri Portofolio Sederhana',
    summary:
      'Penambahan pengaturan Minimal DP fleksibel (Default, Persen %, atau Nominal Rp) di form Tambah/Edit Paket, format titik pemisah ribuan otomatis pada seluruh input nominal Rupiah tanpa batas kelipatan Rp 50.000, sinkronisasi validasi DP di server & database, serta penyederhanaan halaman /dashboard/portofolio menjadi galeri foto murni.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Pilihan Kebijakan Minimal DP fleksibel di form Tambah/Edit Paket Layanan dengan 3 mode: Default bisnis (%), Persen khusus (%) misalnya 10%, dan Nominal tetap (Rp) tanpa menimpa pengaturan DP saat paket diedit.',
      },
      {
        type: 'improved',
        text: 'Seluruh input nominal Rupiah (harga paket, minimal DP, biaya pesanan, layanan kustom, promo/diskon, pengeluaran, dan tarif langganan) kini bebas kelipatan dan otomatis menampilkan titik pemisah ribuan (contoh: 10.000, 175.000).',
      },
      {
        type: 'improved',
        text: 'Sinkronisasi validasi Minimal DP per produk pada server pembayaran publik, migrasi kolom down_payment_min pada tabel mua_packages, serta dukungan rentang DP default bisnis 1%–100% di Profil Studio.',
      },
      {
        type: 'improved',
        text: 'Halaman /dashboard/portofolio disederhanakan menjadi galeri foto murni dengan tampilan grid bersih, pratinjau lightbox layar penuh, hapus cepat dari sudut foto, serta upload banyak foto sekaligus (otomatis WebP).',
      },
      {
        type: 'fixed',
        text: 'Tampilan kartu dan pratinjau portofolio di halaman publik kini otomatis menyembunyikan blok metadata kosong agar foto galeri tanpa judul tetap tampil rapi.',
      },
    ],
  },
  {
    id: 'chg-v1-0-13',
    version: 'V1.0.13',
    releaseDate: '2026-12-24',
    title: 'Live Booking Popup, Favicon Bisnis, Durasi Fleksibel & Penguatan Portal Pelanggan',
    summary:
      'Pembaruan menyeluruh meliputi notifikasi pemesanan langsung di beranda, dukungan favicon bawaan & kustom per bisnis, durasi paket fleksibel tanpa isi otomatis 3 jam, tab metode pembayaran checkout sesuai pengaturan, serta penyempurnaan menyeluruh hasil audit menu & alur pemesanan.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Live Booking Notification Popup (social proof) responsif di beranda untuk menampilkan pesanan terbaru secara ringkas, lengkap dengan pengaturan sumber data & format nama di editor Homepage Publik.',
      },
      {
        type: 'added',
        text: 'Pengaturan Favicon bawaan platform dan Favicon kustom per bisnis (otomatis mengikuti Logo Brand atau unggah ikon khusus di pengaturan SEO & Share).',
      },
      {
        type: 'improved',
        text: 'Metode pembayaran di halaman Checkout kini menyesuaikan tab yang aktif di pengaturan akun kas/bank (Transfer Bank, Virtual Account, QRIS, maupun Tunai).',
      },
      {
        type: 'fixed',
        text: 'Kolom durasi produk yang dikosongkan kini tersimpan fleksibel (tanpa otomatis terisi 3 jam) dan menyesuaikan tampilan di katalog publik maupun tabel admin.',
      },
      {
        type: 'improved',
        text: 'Kebijakan minimal DP per produk kini diterapkan konsisten pada halaman Cek Pesanan & Pelacakan Pembayaran, serta penambahan tombol cepat Bayar/Upload Bukti dan isolasi email ketat di Portal Client.',
      },
      {
        type: 'improved',
        text: 'Validasi bentrok jadwal & batas kuota harian langsung di server, moderasi otomatis ulasan tanpa kode booking terverifikasi, penindakan follow-up DP (>24 jam & >3 hari) di Sales Order, serta akses Manajemen Akun Tim untuk Owner.',
      },
    ],
  },
  {
    id: 'chg-v1-0-12',
    version: 'V1.0.12',
    releaseDate: '2026-12-23',
    title: 'Soft Delete Berjejak Audit Pengeluaran, Perapihan Tagihan (SO→IN→BL), & Kebijakan DP Produk',
    summary:
      'Pembaruan besar meliputi sistem hapus pengeluaran (Claim Expense) dengan arsip audit & mutasi balik kas (Reversal), penyempurnaan menu List Tagihan khusus dokumen fix (BL/IN/DP terverifikasi) dengan alur dokumen SO → IN → BL, otomatisasi pengingat WhatsApp 1x24 jam & auto-cancel SO 3 hari, serta pengaturan kebijakan minimum DP per produk.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Penghapusan Claim Expense (CE) kini menggunakan soft delete berjejak audit (arsip dengan alasan hapus & pelaku), di mana pengeluaran berstatus Paid otomatis memicu mutasi balik (Reversal) buku kas untuk mengembalikan saldo secara akurat tanpa menghapus jejak.',
      },
      {
        type: 'added',
        text: 'Menu List Tagihan & Laporan Piutang kini difokuskan khusus pada pesanan yang sudah terbit Booking List (BL), Invoice (IN), atau memiliki DP terverifikasi (> Rp 0), menjaga kebersihan data dari pesanan SO baru yang belum pasti.',
      },
      {
        type: 'improved',
        text: 'Penyelarasan alur dokumen terstruktur dari Sales Order (SO) menuju Invoice (IN) hingga Booking List (BL) beserta penerbitan otomatis dokumen saat pembayaran DP diverifikasi.',
      },
      {
        type: 'added',
        text: 'Template WhatsApp dan otomatisasi Follow Up DP (1 x 24 jam) serta pembatalan otomatis (Auto-Cancel) untuk pesanan SO yang tidak ada tindakan selama 3 hari.',
      },
      {
        type: 'added',
        text: 'Pengaturan kebijakan minimum DP per produk/paket layanan (`downPaymentMin`) yang langsung terintegrasi secara dinamis di halaman Checkout klien.',
      },
      {
        type: 'fixed',
        text: 'Penyempurnaan tombol aksi Detail, Nota, dan status Dihapus (Audit) pada tabel pengeluaran serta pelabelan Reversal pada buku kas.',
      },
    ],
  },
  {
    id: 'chg-v1-0-11',
    version: 'V1.0.11',
    releaseDate: '2026-12-22',
    title: 'Lupa Kata Sandi OTP WA, Alur Refund CR & Optimasi Mobile',
    summary:
      'Penambahan reset kata sandi 3 langkah via OTP WhatsApp (Fonnte Platform), penyempurnaan alur approval pembatalan dengan dokumen refund CR, perapihan tampilan mobile dashboard, serta perbaikan tab filter dan kolom tanggal di Beranda.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Fitur Lupa Kata Sandi dengan OTP 6 digit via WhatsApp (Fonnte Platform) untuk semua role (Client, Admin, Owner, Super Admin), berlaku 5 menit dengan jeda kirim ulang 60 detik dan batas percobaan aman.',
      },
      {
        type: 'added',
        text: 'Kolom Nomor WhatsApp Aktif pada form Daftar Akun Client agar pengguna baru siap menerima kode OTP reset kata sandi.',
      },
      {
        type: 'improved',
        text: 'Alur pembatalan booking kini wajib melalui Approval untuk semua role tanpa unggah bukti saat pengajuan; saat disetujui otomatis terbit nomor pengeluaran CR tanpa memotong kas, dan kas baru terpotong (RF) setelah bukti transfer serta referensi bank diunggah pada menu Pengeluaran.',
      },
      {
        type: 'fixed',
        text: 'Pengajuan pembatalan booking dari Admin kini tersimpan permanen dan tampil pada menu Approval, badge sidebar, serta notifikasi Owner dan Super Admin.',
      },
      {
        type: 'improved',
        text: 'Penghapusan card ringkasan pada halaman Tagihan, Terima Pembayaran, Pengeluaran, Jenis Acara, Kategori Paket, dan Tagihan Langganan agar tampilan mobile lebih ringkas.',
      },
      {
        type: 'improved',
        text: 'Perapihan tab Kategori Paket dan Jenis Acara di Beranda (Paket & Harga serta Portofolio): geser horizontal halus dengan penanda tepi di mobile, dan otomatis melipat rapi (flex-wrap) di tablet maupun desktop.',
      },
      {
        type: 'fixed',
        text: 'Perbaikan tampilan kolom tanggal pada Cek Ketersediaan Tanggal di Hero dan filter Paket & Harga agar tidak gepeng, tidak auto-zoom di iOS Safari, tanpa ikon ganda di Android, serta ukuran tombol lebih ramping.',
      },
    ],
  },
  {
    id: 'chg-v1-0-10',
    version: 'V1.0.10',
    releaseDate: '2026-12-20',
    title: 'Pemeriksaan Kualitas & Kesiapan Peluncuran',
    summary:
      'Pemeriksaan menyeluruh aplikasi, kestabilan sistem, dan kesiapan sebelum digunakan secara penuh.',
    category: 'peningkatan',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Pemeriksaan menyeluruh fitur, pemisahan data antar bisnis, dan kesiapan rilis.',
      },
      {
        type: 'improved',
        text: 'Optimasi kecepatan muat halaman dan kestabilan seluruh modul utama.',
      },
      {
        type: 'fixed',
        text: 'Penyempurnaan performa dan kenyamanan tampilan dashboard maupun halaman publik.',
      },
    ],
  },
  {
    id: 'chg-v1-0-9',
    version: 'V1.0.9',
    releaseDate: '2026-12-19',
    title: 'Penguatan Keamanan & Pemisahan Data Antar Bisnis',
    summary:
      'Pengamanan menyeluruh agar data setiap bisnis selalu terpisah dengan aman, pembatasan akses pengaturan sistem, serta perapihan tampilan.',
    category: 'perbaikan',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'fixed',
        text: 'Pembaruan otomatis katalog, profil, beranda, dan pengaturan saat berpindah bisnis agar data tidak tercampur.',
      },
      {
        type: 'fixed',
        text: 'Setiap bisnis kini memiliki konfigurasi terpisah tanpa mewarisi pengaturan bisnis lain.',
      },
      {
        type: 'fixed',
        text: 'Pencegahan duplikasi data pesanan dan ulasan antar bisnis serta pembersihan data terkait saat bisnis dihapus.',
      },
      {
        type: 'improved',
        text: 'Penguatan perlindungan privasi data pelanggan agar hanya dapat diakses melalui izin yang sesuai.',
      },
      {
        type: 'improved',
        text: 'Pembatasan menu pengaturan infrastruktur dan koneksi sistem khusus untuk Super Admin.',
      },
      {
        type: 'improved',
        text: 'Penggantian dialog konfirmasi bawaan browser pada hapus promosi dengan konfirmasi langsung di tabel.',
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
        text: 'Dukungan upload gambar QRIS pada rekening pembayaran platform SaaS serta pemisahan invoice penjualan bisnis dari tagihan langganan SaaS.',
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
      'Penambahan fitur pencatatan klaim pengeluaran kas operasional bisnis dengan nomor otomatis CE2026120001, upload bukti nota, serta alur persetujuan bertingkat Owner dan Admin.',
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
    title: 'Otomasi Pesan WhatsApp & Editor Template',
    summary:
      'Pengiriman pesan WhatsApp otomatis lengkap dengan editor template pesan serta antrean pengingat jadwal dan tagihan jatuh tempo.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Editor Template Pesan WhatsApp dengan sisip data otomatis ({clientName}, {eventDate}, {soCode}, dll.) dan pratinjau langsung.',
      },
      {
        type: 'added',
        text: 'Antrean pengingat otomatis H-7, H-3, H-1, Hari-H, dan tagihan terlambat dengan kirim serentak satu klik.',
      },
      {
        type: 'improved',
        text: 'Riwayat pengiriman pengingat tercatat langsung pada detail masing-masing transaksi.',
      },
    ],
  },
  {
    id: 'chg-v1-0-2',
    version: 'V1.0.2',
    releaseDate: '2026-12-03',
    title: 'Penyimpanan Data Cloud & Modul Keuangan Lengkap',
    summary:
      'Penyimpanan data real-time yang aman di cloud dan penyimpanan media permanen untuk seluruh gambar bisnis.',
    category: 'fitur',
    author: 'Tim Pengembang',
    items: [
      {
        type: 'added',
        text: 'Modul Pembayaran lengkap mencakup List Tagihan, Terima Pembayaran, Akun Kas & Bank, serta Laporan Arus Kas & Piutang.',
      },
      {
        type: 'added',
        text: 'Unggah gambar (logo, foto paket, portofolio, dan bukti transfer) tersimpan aman di penyimpanan cloud.',
      },
      {
        type: 'improved',
        text: 'Keamanan login akun, pengaturan peran tim (Super Admin, Owner, Admin, Client), serta perlindungan akses data.',
      },
    ],
  },
  {
    id: 'chg-v1-0-1',
    version: 'V1.0.1',
    releaseDate: '2026-11-28',
    title: 'Rilis Perdana Sistem Reservasi & Manajemen Bisnis',
    summary:
      'Peluncuran awal aplikasi terpadu untuk manajemen bisnis layanan, halaman beranda publik, serta alur Sales Order hingga Invoice.',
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
        text: 'Editor Beranda untuk mengatur visibilitas, konten, dan gaya visual tiap section secara langsung.',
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

  // Merge any newer built-in release entries that aren't already recorded by version
  const existingVersions = new Set(
    parsed.map((item) => normalizeChangelogVersion(item.version))
  );
  for (const builtIn of DEFAULT_CHANGELOG_ENTRIES) {
    const normBuiltIn = normalizeChangelogVersion(builtIn.version);
    if (!existingVersions.has(normBuiltIn)) {
      parsed.push(builtIn);
      existingVersions.add(normBuiltIn);
    }
  }

  return parsed.sort((a, b) => compareChangelogVersionsDesc(a.version, b.version));
}
