# Rencana Fitur Template Pesan Otomatis (Setting → Template Pesan)

Menambahkan pusat manajemen **Template Pesan Otomatis** di bawah menu **Setting → Template Pesan** pada Dashboard Admin untuk mengatur seluruh pesan WhatsApp siklus pesanan, tagihan terlambat, pengingat acara, hingga tindak lanjut ulasan—terhubung penuh dengan otomatisasi **Fonnte Gateway** dan **tombol kirim manual 1-klik**.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Rencana ini disusun berdasarkan seluruh pilihan yang sudah Anda konfirmasi. Klik **Proceed** untuk langsung membangun menu **Template Pesan** beserta integrasi pengiriman otomatis dan manualnya.

- **Mekanisme Pengiriman**: Kombinasi **Otomatis via Fonnte** (berjalan otomatis saat pesanan dibuat/dikonfirmasi/pembayaran dicatat bila toggle aktif dan token server tersedia) serta **Tombol Kirim Manual 1-Klik** (via Fonnte Server Gateway atau WhatsApp Web langsung dari daftar pesanan/invoice).
- **Cakupan Template Lengkap**: Mencakup seluruh daftar utama (*Pesanan Dibuat, Terkonfirmasi, Pembayaran, Terlambat 3/7/14/30 Hari, Pengingat H-7/H-3/H-1*) ditambah **Pengingat Hari-H (H-0)** dan **Acara Selesai & Tindak Lanjut Ulasan**.
- **Kemampuan Editor**: Dilengkapi **tombol sisip variabel cepat** langsung ke posisi kursor, **toggle aktif/nonaktif** per template, **preview live** gaya WhatsApp dengan data pesanan nyata/contoh, dan tombol reset bawaan.

---

## 1. Overview & Core Concept

- **What It Does**: Memberikan kendali penuh kepada pemilik/admin studio untuk menyusun, mengaktifkan/menonaktifkan, dan mempratinjau 12 template pesan WhatsApp terstruktur dalam satu panel **Setting → Template Pesan**, sekaligus memanfaatkannya untuk pengiriman otomatis dan manual 1-klik di operasional harian.
- **Target Audience**: Pemilik Studio (Owner) dan Super Admin pengelola jadwal & penagihan studio.
- **Key Value**: Konsistensi komunikasi profesional kepada klien dari tahap pemesanan awal, pengingat pelunasan berkala (3–30 hari terlambat), persiapan acara (H-7 s.d. H-0), hingga pengumpulan testimoni pasca-acara tanpa mengetik ulang pesan secara manual.

---

## 2. User Experience & Visual Design

### Alur Pengguna Utama

1. **Membuka Menu Setting → Template Pesan**:
   - Di sidebar dashboard di bawah grup **Setting**, muncul sub-menu baru **Template Pesan** berdampingan dengan *Profil & Alamat*, *Homepage*, *Manajemen Akun & Role*, dan *Integrasi & Keamanan*.
2. **Menelusuri & Memilih Template (Layout 2-Kolom Terstruktur)**:
   - **Panel Kiri (Daftar Kategori & Template)**: Pengelompokan jelas ke dalam 3 kelompok:
     - *Siklus Pesanan & Pembayaran*: Notifikasi Pesanan Dibuat, Pesanan Terkonfirmasi, Pembayaran Diterima.
     - *Tagihan Terlambat (Overdue)*: Terlambat 3 Hari, Terlambat 7 Hari, Terlambat 14 Hari, Terlambat 30 Hari.
     - *Pengingat Acara & Pasca-Acara*: Pengingat H-7, Pengingat H-3, Pengingat H-1, Pengingat Hari-H (H-0), dan Tindak Lanjut Ulasan Selesai.
   - Setiap item menampilkan nama template, keterangan pemicu singkat, dan indikator status aktif/nonaktif yang jelas (teks + warna semantik).
3. **Menyunting Template dengan Sisip Variabel & Live Preview**:
   - **Header Editor**: Judul template, deskripsi kapan pesan digunakan, serta **Toggle Aktif/Nonaktif** pengiriman otomatis untuk template tersebut.
   - **Toolbar Sisip Variabel Cepat**: Deretan tombol variabel (*`{clientName}`, `{soCode}`, `{blCode}`, `{serviceName}`, `{eventDate}`, `{eventTime}`, `{eventLocation}`, `{totalPrice}`, `{dpPaid}`, `{remainingPayment}`, `{overdueDays}`, `{atelierName}`, `{whatsappNumber}`, `{orderTrackingLink}`*). Mengklik tombol menyisipkan placeholder tepat di posisi kursor textarea.
   - **Live Preview WhatsApp (Real-Time)**: Panel pratinjau di samping/bawah editor yang langsung merender teks dengan pemilih *Contoh Pesanan* (mengambil data booking nyata dari studio atau data contoh bawaan) serta memformat teks tebal (`*teks*`) dan miring (`_teks_`).
   - **Aksi Simpan & Reset**: Tombol *Reset Default* untuk mengembalikan isi bawaan dan tombol *Simpan Perubahan* yang langsung menyinkronkan ke server dan penyimpanan lokal.
4. **Penggunaan Operasional (Otomatis & Kirim Manual 1-Klik)**:
   - **Otomatis via Fonnte**: Saat pesanan masuk (checkout/booking), dikonfirmasi ke Booking List, atau saat pencatatan pembayaran dilakukan, sistem memeriksa toggle template terkait dan mengirim pesan ter-render via gateway Fonnte apabila diaktifkan.
   - **Tombol Kirim Manual 1-Klik**: Di daftar Sales Order, Booking List, dan Invoice, admin dapat membuka dialog kirim pesan, memilih jenis template apa saja (termasuk *Terlambat 3/7/14/30 Hari*, *H-7*, *Selesai & Ulasan*), melihat hasil render persis sesuai data klien, lalu menekan **Kirim Otomatis via Fonnte** atau **Buka WhatsApp Langsung** dalam 1 klik, sekaligus mencatat log pengiriman.

### Identitas Visual & Tata Letak

- **Aesthetic Direction**: Selaras dengan sistem dashboard editorial hangat yang sudah berjalan—latar netral `#FAF8F5`, permukaan kartu putih bersih dengan border hairline `stone-200`, aksen arang `stone-900` untuk tombol utama, serta penanda status semantik hijau (`emerald`) untuk aktif/terkirim, kuning (`amber`) untuk pengingat, dan merah (`rose`) untuk tagihan terlambat.
- **Typography & Hierarchy**: Judul panel memakai font serif studio, label antarmuka memakai sans-serif ringkas `12px–14px`, sedangkan area variabel dan pratinjau pesan/nominal menggunakan angka tabular (`tabular-nums`) dan font monospace pada tag variabel agar mudah dipindai.
- **Disiplin Desain**: Menghindari kapsul metadata statis berlebih (*zero-pill*), menjaga seluruh tombol aksi tetap satu baris (*single-line*), serta menjaga elevasi permukaan datar 1 tingkat tanpa kartu bersarang berlebihan.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Penyimpanan Struktur Template Terpadu di Konfigurasi Integrasi Server & Klien**
  - *Chosen Approach*: Menambahkan peta konfigurasi terstruktur (`messageTemplates`) berisi teks dan status `enabled` untuk 12 tipe pesan ke dalam objek pengaturan integrasi yang disimpan di server (`integrations.json`) sekaligus tetap kompatibel penuh dengan properti pengingat lama (`reminderH3Template`, `reminderH1Template`, `reminderH0Template`).
  - *Why*: Menjaga kompatibilitas mundur agar tidak merusak data pengingat H-3/H-1/H-0 yang sudah pernah disimpan pengguna, sementara seluruh pengiriman server-side (seperti notifikasi pesanan baru publik) dan client-side membaca sumber template yang sama.
  - *Alternatives Considered*: Membuat tabel database terpisah khusus template pesan (lebih kompleks dan membutuhkan migrasi terpisah untuk penyimpanan JSON lokal saat ini).

- **Decision 2: Mesin Render Variabel Tunggal (Shared Formatter) untuk Preview & Pengiriman**
  - *Chosen Approach*: Satu fungsi pemroses template terpusat yang mengganti seluruh placeholder `{...}` dengan data booking aktual (termasuk kalkulasi sisa tagihan, link pelacakan pesanan, dan jumlah hari keterlambatan) untuk dipakai bersama oleh *Live Preview*, *Pengiriman Manual 1-Klik*, dan *Pengiriman Otomatis Fonnte*.
  - *Why*: Menjamin apa yang dilihat admin di *Live Preview* 100% identik dengan pesan WhatsApp yang diterima oleh klien.
  - *Alternatives Considered*: Render terpisah antara preview UI dan payload server (berisiko menimbulkan ketidaksesuaian format nominal dan tanggal).

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                 SETTING → TEMPLATE PESAN (ADMIN PANEL)                   │
│  • Daftar 12 Template (Order, Pembayaran, Terlambat 3–30h, Acara H-7–H0) │
│  • Toggle Aktif/Nonaktif per Template                                    │
│  • Sisip Variabel Cepat + Live Preview (Data Booking Nyata / Simulasi)   │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ Simpan Konfigurasi
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│               INTEGRATION SETTINGS & SERVER PERSISTENCE                  │
│  • Konfigurasi Tersimpan (messageTemplates + toggle status)              │
│  • Sinkronisasi Pengaturan Klien ◄──► Endpoint Konfigurasi Server        │
└──────────┬─────────────────────────────────────────────┬─────────────────┘
           │                                             │
           ▼                                             ▼
┌────────────────────────────────────┐  ┌──────────────────────────────────┐
│    OTOMATIS VIA FONNTE GATEWAY     │  │   KIRIM MANUAL 1-KLIK (MODAL)    │
│ • Pesanan Baru Dibuat (Publik/Admin)│  │ • Pilih Kategori & Template      │
│ • Pesanan Terkonfirmasi (BL)       │  │ • Pratinjau Otomatis Data Klien  │
│ • Pembayaran Diterima (DP / Lunas) │  │ • Kirim via Fonnte / WA Langsung │
└────────────────────────────────────┘  └────────────────┬─────────────────┘
                                                         │
                                                         ▼
                                        ┌──────────────────────────────────┐
                                        │   SHARED TEMPLATE RENDER ENGINE  │
                                        │ • Substitusi 15+ Variabel Dinamis│
                                        │ • Pencatatan Riwayat Kirim (Logs)│
                                        └──────────────────────────────────┘
```

- **Data Model & State**:
  - Setiap entri template memiliki struktur `{ enabled: boolean; content: string }` yang diindeks oleh `MessageTemplateKey` (`order_created`, `order_confirmed`, `payment_received`, `overdue_3`, `overdue_7`, `overdue_14`, `overdue_30`, `reminder_h7`, `reminder_h3`, `reminder_h1`, `reminder_h0`, `event_completed_review`).
  - Pengiriman otomatis dan manual mencatat entri pada `reminderLogs` di objek `Booking` sehingga admin dapat melihat jejak pesan mana saja yang sudah pernah dikirim ke klien tersebut.
- **Interactive Component & State Mapping**:
  - Memilih item di daftar template memicu pembaruan state editor & pratinjau secara instan.
  - Menekan tombol variabel membaca posisi seleksi (`selectionStart`/`selectionEnd`) pada `textarea` dan menyisipkan tag di posisi kursor tanpa menghapus isi yang ada.
  - Menekan tombol **Kirim via Fonnte** pada modal pesan memanggil proxy server `/api/fonnte/send` menggunakan sesi admin terautentikasi dan langsung memperbarui status log pengiriman di UI.
