# Custom Tampilan Dokumen Cetak (Super Admin & Tenant Override)

Menambahkan menu **Custom Tampilan** pada kelompok navigasi Super Admin untuk mengatur desain **Invoice Klien / Faktur Penjualan** serta **Laporan Keuangan & Arus Kas** secara real-time melalui **Live Customizer** dan **Print CSS** (mendukung ukuran kertas **A4**, **A5**, dan **Thermal 80mm**), dengan mekanisme **Default Global Platform** yang dapat dioverride per studio Tenant.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Seluruh keputusan utama telah dikonfirmasi pada tahap tanya-jawab dan akan diterapkan langsung dalam arsitektur berikut.

- **Cakupan Dokumen**: Editor mendukung dua jenis dokumen resmi: **Invoice Klien & Faktur Penjualan** serta **Laporan Keuangan & Arus Kas**.
- **Pendekatan Tools & Rendering**: Menggunakan **Live Customizer dengan Preview Interaktif & Print CSS Dinamis** bawaan aplikasi (tanpa dependensi library PDF eksternal yang berat, sehingga ukuran bundle tetap ringan dan hasil cetak tajam berbasis vektor browser).
- **Aturan Pewarisan Tenant**: **Default Global Super Admin** menjadi standar baku seluruh studio di platform, disertai opsi **Override per Tenant** (dapat diaktifkan/reset oleh Super Admin saat meninjau tenant aktif maupun oleh Owner studio pada pengaturan tenant).
- **Opsi Kustomisasi Lengkap**: Preset desain, warna aksen, pilihan jenis font, tata letak header & logo, unggah stempel/cap resmi & tanda tangan digital, serta ukuran kertas cetak **A4**, **A5**, atau **Thermal 80mm**.

---

### 1. Overview & Core Concept

- **Apa yang Dibangun**: Ruang kerja visual (*Document Template Customizer*) terpadu di dalam menu Super Admin yang memungkinkan pengaturan tampilan cetak untuk dokumen transaksi dan laporan keuangan, lengkap dengan preview kertas hidup (*live paper frame*) dan dukungan langsung pada tombol **Cetak** di modal Invoice maupun halaman Laporan Keuangan.
- **Target Pengguna**:
  - **Super Admin Platform**: Menetapkan standar tampilan baku (*Global Default*) untuk seluruh ekosistem studio dan dapat meninjau atau menyesuaikan tampilan untuk tenant tertentu.
  - **Owner / Admin Studio Tenant**: Otomatis mewarisi standar Global Super Admin, atau mengaktifkan mode *Override Khusus Studio* bila ingin menggunakan stempel, tanda tangan, tata letak, maupun ukuran kertas (misalnya struk Thermal 80mm di meja kasir) sesuai kebutuhan masing-masing.
- **Nilai Utama**: Dokumen resmi klien dan laporan internal tampil konsisten, profesional, bebas dari keterbatasan layout cetak browser standar, dan siap dicetak di printer kantor (A4/A5) maupun printer kasir (Thermal 80mm) tanpa menambah ukuran aplikasi.

---

### 2. User Experience & Visual Design

- **Alur Utama Pengguna (Key User Flows)**:
  1. **Akses Menu Super Admin**: Pada sidebar kelompok **Super Admin**, menu baru **Custom Tampilan** membuka ruang kerja editor dua kolom.
  2. **Pemilihan Lingkup & Jenis Dokumen**:
     - Switcher segmen di bagian atas memilih cakupan pengeditan: **Default Global Platform** vs **Override Tenant Aktif** (dilengkapi tombol *Reset ke Default Global* jika override aktif).
     - Tab dokumen memilih template yang sedang diedit: **Invoice & Faktur Penjualan** atau **Laporan Keuangan & Arus Kas**.
  3. **Panel Kontrol Kustomisasi (Panel Kiri)**:
     - *Preset & Identitas Visual*: Pemilihan 4 preset desain (**Klasik Studio**, **Modern Korporat**, **Editorial Minimalis**, **Struk Ringkas**), pemilih warna aksen merek, serta jenis font (**Plus Jakarta Sans**, **Cormorant Garamond**, **DM Sans**, **JetBrains Mono**).
     - *Tata Letak Header & Logo*: Posisi kop surat (**Kiri–Kanan**, **Tengah Simetris**, **Header Minimal**), kontrol visibilitas & ukuran logo studio, serta teks subjudul/tag kop dokumen.
     - *Stempel, Tanda Tangan & Catatan*: Sakelar tampil/sembunyi stempel resmi, unggah gambar cap/stempel transparan, kanvas/unggah tanda tangan digital + nama & jabatan penandatangan, serta catatan kaki khusus dokumen.
     - *Ukuran Kertas & Cetak*: Pemilih **A4 (210×297mm)**, **A5 (148×210mm)**, atau **Thermal 80mm** yang langsung mengubah proporsi kertas preview dan aturan `@page` saat dicetak.
  4. **Kanvas Preview Hidup & Uji Cetak (Panel Kanan)**:
     - Menampilkan simulasi kertas sesuai ukuran kertas aktif (`A4`, `A5`, atau `80mm`) lengkap dengan data contoh realistis (atau data tenant aktif), kontrol zoom, dan tombol **Simpan Template** serta **Uji Cetak**.
  5. **Penerapan Otomatis di Operasional**:
     - Saat admin/klien mencetak **Faktur Penjualan / Invoice** atau mencetak **Laporan Keuangan & Arus Kas**, dokumen langsung merender tampilan hasil resolusi template (`Tenant Override` jika aktif, atau `Default Global Platform`) beserta Print CSS yang presisi.

- **Identitas Visual & Tata Ruang Dashboard**:
  - *Aesthetic Direction*: Workspace editor SaaS modern yang bersih dan utilitarian—panel kiri berfokus pada kontrol terstruktur, panel kanan berupa meja preview netral (`#F7F9FC`) agar lembaran kertas dokumen putih (`#FFFFFF`) menjadi pusat fokus visual.
  - *Color Palette & Mood*: Menggunakan token antarmuka dashboard yang konsisten (`bg-white`, border `1px solid #E6EBF1`, teks primer `#0A2540`, teks sekunder `#425466`) dengan aksen indigo (`#635BFF`) hanya pada tombol aksi utama dan indikator pilihan aktif, sedangkan warna aksen dokumen pada preview bebas disesuaikan oleh pengguna.
  - *Typography & Hierarchy*: Heading editor ringkas tanpa kartu header berulang; seluruh angka nominal, kode faktur, dan dimensi kertas menggunakan `tabular-nums`; preview dokumen mendukung 4 kombinasi font cetak yang jelas kontrasnya.
  - *Layout & Zero-Pill Discipline*: Panel split-pane `420px` (kontrol yang dapat digulir rapi dalam bagian akordeon/kelompok) + `1fr` (kanvas preview lengket/*sticky*). Kontrol tab dan pemilih kertas menggunakan *segmented underline/tab* datar bertepi tajam/halus (`rounded-md`/`rounded-lg`) tanpa penumpukan *pill badge* berlebihan.
  - *Interactive Feedback*: Setiap perubahan opsi langsung membarui preview secara instan (*0ms lag*), disertai status tersimpan yang jelas dan notifikasi toast ringkas saat menyimpan Default Global, menyimpan Override Tenant, atau mereset ke Default Platform.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Live Customizer + Dynamic Print CSS vs Library Generator PDF Eksternal**
  - *Pendekatan Terpilih*: Menggunakan HTML/React terstruktur yang dipadukan dengan injeksi aturan `@page` dan `@media print` dinamis sesuai ukuran kertas (`A4`, `A5`, `Thermal 80mm`).
  - *Alasan*: Menjaga ukuran bundle aplikasi tetap ramping, menghasilkan teks dan garis vektor super tajam saat disimpan sebagai PDF melalui dialog cetak browser, serta memudahkan penyesuaian layout khusus kertas kasir `80mm` (mengubah tabel multi-kolom menjadi susunan blok vertikal ringkas).
  - *Alternatif yang Ditinggalkan*: Memasang library generator PDF sisi klien (`jspdf`/`html2canvas`) yang menambah ukuran aset secara signifikan dan berisiko menghasilkan gambar blur saat dicetak.

- **Decision 2: Resolusi Bertingkat (Global Default + Tenant Override)**
  - *Pendekatan Terpilih*: Menyimpan satu konfigurasi **Default Global Platform** di level platform yang dikelola Super Admin, serta konfigurasi **Override Opsional** di dalam data pengaturan masing-masing Tenant.
  - *Alasan*: Super Admin dapat langsung memperbarui standar desain seluruh studio sekaligus tanpa menyentuh database setiap tenant satu per satu, sementara studio yang membutuhkan penyesuaian khusus (seperti stempel lokal atau printer thermal 80mm) tetap memiliki kebebasan penuh dan dapat kembali ke standar global kapan saja.
  - *Alternatif yang Ditinggalkan*: Menyalin template global ke setiap tenant saat dibuat, karena akan menyulitkan pembaruan standar global di masa depan.

- **Decision 3: Pemanfaatan Infrastruktur Upload Media & Tanda Tangan yang Sudah Ada**
  - *Pendekatan Terpilih*: Gambar stempel dan logo khusus memanfaatkan endpoint upload media existing (otomatis terkompresi WebP ringan), sedangkan tanda tangan memanfaatkan komponen pad tanda tangan digital yang sudah tersedia.
  - *Alasan*: Menghindari duplikasi penyimpanan aset berukuran besar di state JSON dan menjaga konsistensi performa penyimpanan.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         SUPER ADMIN & TENANT UI                           │
│                                                                           │
│  ┌─────────────────────────┐      ┌────────────────────────────────────┐  │
│  │ Menu Super Admin        │      │ Pengaturan / Operasional Studio    │  │
│  │ [Custom Tampilan]       │      │ • Cetak Invoice & Faktur Penjualan │  │
│  │  ├─ Scope: Global /     │      │ • Cetak Laporan Keuangan & Kas     │  │
│  │  │         Tenant Aktif │      │ • Opsi Override Tenant (Opsional)  │  │
│  │  ├─ Tab: Invoice /      │      └─────────────────┬──────────────────┘  │
│  │  │       Laporan        │                        │                     │
│  │  └─ Live Paper Preview  │                        ▼                     │
│  └────────────┬────────────┘      ┌────────────────────────────────────┐  │
│               │                   │    Template Resolver Utility       │  │
│               │                   │  useCustom ? merge(Global, Tenant) │  │
│               │                   │            : GlobalDefault         │  │
│               │                   └─────────────────┬──────────────────┘  │
└───────────────┼─────────────────────────────────────┼─────────────────────┘
                │                                     │
                ▼                                     ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                      BACKEND PARITY (Node & Edge API)                     │
│                                                                           │
│  • Global Template Endpoints                                              │
│    - GET  (Public/Authenticated): Membaca Default Global untuk render     │
│    - PUT  (Super Admin Only): Menyimpan Default Global Platform           │
│                                                                           │
│  • Tenant State & Media Endpoints                                         │
│    - App State Sync (Owner/Admin Tenant): Menyimpan override per tenant   │
│    - Media Upload API: Mengunggah gambar stempel/logo terkompresi WebP    │
└───────────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State Strategy**:
  - **Konfigurasi Template per Jenis Dokumen** (`invoice` dan `financialReport`):
    - `preset`: `'classic' | 'modern' | 'editorial' | 'compact'`
    - `paperSize`: `'a4' | 'a5' | 'thermal80'`
    - `accentColor`: kode warna hex primer dokumen
    - `fontFamily`: `'sans' | 'serif' | 'dm' | 'mono'`
    - `headerLayout`: `'split' | 'centered' | 'minimal'`
    - `showLogo`, `customLogoUrl`, `headerNote`
    - `showStamp`, `stampUrl`, `stampLabel`
    - `showSignature`, `signatureUrl`, `signerName`, `signerTitle`
    - `footerNote`, `showBankDetails`, `showLineItemNotes`
  - **Konfigurasi Global Platform**: Disimpan di penyimpanan konfigurasi level platform (dengan fallback default yang aman jika belum pernah dikustomisasi) dan sinkron antara server lokal maupun edge API.
  - **Konfigurasi Override Tenant**: Disimpan dalam pengaturan integrasi masing-masing tenant bersama flag `useCustomInvoice` dan `useCustomFinancialReport` agar tenant bisa meng-override salah satu dokumen saja atau keduanya, serta tombol reset ke Global Default.

- **Interactive Component & State Mapping**:
  - **Editor Customizer**: Mengelola *draft state* lokal untuk perubahan instan pada panel kanan; menandai perubahan yang belum disimpan (*unsaved indicator*); mendukung tombol **Simpan**, **Reset ke Bawaan Preset**, dan **Uji Cetak** (mencetak langsung area preview dengan aturan `@page` kertas terpilih).
  - **Invoice & Faktur Penjualan**: Membaca hasil resolusi template aktif untuk tenant pemilik pesanan (termasuk halaman pelacakan faktur publik klien), menyesuaikan struktur kop, logo, stempel, tanda tangan, warna, font, serta tata letak khusus `A4`, `A5`, atau `Thermal 80mm`.
  - **Laporan Keuangan & Arus Kas**: Membungkus tampilan cetak laporan dengan kop surat studio yang dikustomisasi, tabel ringkas atau lengkap sesuai ukuran kertas (`A4`/`A5`/`80mm`), blok pengesahan berisi stempel & tanda tangan penanggung jawab di bagian bawah laporan cetak, serta Print CSS terisolasi agar tombol filter dan navigasi dashboard tidak ikut tercetak.

- **Security & Validation Safeguards**:
  - **Kontrol Akses Berbasis Peran**: Perubahan **Default Global Platform** hanya diizinkan untuk peran `Super Admin` di sisi server (menolak permintaan dari peran non-Super Admin), sementara penyimpanan **Override Tenant** divalidasi hanya untuk `Owner`/`Super Admin` pada tenant terkait.
  - **Isolasi Multi-Tenant**: Data override, stempel, dan tanda tangan milik satu studio terisolasi penuh dalam ruang data tenant masing-masing dan tidak pernah bocor ke tenant lain.
  - **Validasi Aset & Rendering Aman**: Seluruh teks kustom (`headerNote`, `footerNote`, `signerName`, `signerTitle`) dirender aman melalui binding teks standar tanpa injeksi HTML mentah, serta URL logo/stempel/tanda tangan divalidasi hanya menerima jalur media terkelola atau format gambar yang aman.
