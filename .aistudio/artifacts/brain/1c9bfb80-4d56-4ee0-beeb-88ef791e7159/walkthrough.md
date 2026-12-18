# Security Summary

Audit menyeluruh telah dilakukan pada **10 file inti** (`server.ts`, `serverIntegrations.ts`, `functions/api/[[path]].ts`, `src/lib/store.ts`, `src/lib/authSession.ts`, `src/components/admin/ExpensesPanel.tsx`, `src/components/admin/AdminDashboard.tsx`, `src/components/admin/MessageTemplatesPanel.tsx`, `src/components/InvoiceModal.tsx`, dan `src/components/RundownModal.tsx`). Audit dependensi (`bun audit` pada 269 paket) menghasilkan **0 kerentanan**.

## Masalah yang Ditemukan & Diperbaiki

| # | Area | Masalah yang Ditemukan | Perbaikan yang Diterapkan | Status |
|---|---|---|---|---|
| 1 | Persistensi Data Pengeluaran | `PUT /api/store/sync` dan fungsi Edge mengabaikan data `expenses`, sehingga klaim pengeluaran hilang saat halaman dimuat ulang. | Menambahkan penyimpanan dan pembacaan `expenses` di `mua_atelier_config.integration_config.catalogMeta.expenses` pada `serverIntegrations.ts`, `server.ts`, dan `functions/api/[[path]].ts` serta mengosongkannya pada `reset-db`. | Resolved |
| 2 | Persistensi Changelog & Versi Login | Perubahan Changelog oleh Super Admin hanya disimpan di memori browser dan halaman Login selalu menampilkan versi default. | Menyimpan perubahan Changelog ke server melalui `PUT /api/integrations/config` (khusus Super Admin) dengan indikator sukses/gagal, serta mengirimkan `appVersion` terbaru dari `GET /api/store/bootstrap` untuk halaman Login. | Resolved |
| 3 | Hak Akses Persetujuan Pengeluaran | Role `Admin` dapat memodifikasi payload untuk menyetujui sendiri klaim pengeluaran atau mengubah/menghapus klaim yang sudah disetujui Owner/Super Admin. | Menambahkan validasi peran ketat di server (`server.ts` & `functions/api/[[path]].ts`) dan mengunci tombol Edit/Hapus serta aksi persetujuan di `ExpensesPanel.tsx` untuk klaim berstatus `approved`/`paid` ketika diakses oleh `Admin`. | Resolved |
| 4 | Validasi Upload Nota & Tautan | Input file nota menerima tipe file apa pun tanpa batas ukuran dan tautan nota dirender tanpa pemeriksaan skema URL. | Membatasi upload hanya ke `JPG`, `PNG`, `WebP`, `GIF`, dan `PDF` (maks. 5 MB), memvalidasi URL nota di client dan server melalui allowlist skema aman, serta menggunakan `rel="noopener noreferrer"`. | Resolved |
| 5 | Validasi Payload Publik & Avatar | Endpoint publik `POST /api/public/bookings` dan `POST /api/public/reviews` menyalin seluruh properti request mentah (berpotensi memalsukan status, kode dokumen, balasan admin, atau URL tidak aman). URL `avatar` pengguna juga belum difilter. | Mengganti penyalinan objek mentah dengan daftar properti eksplisit (allowlist), memvalidasi seluruh URL referensi/foto/bukti bayar, memaksa nilai awal aman (`dpPaid: 0`, `paymentStatus: 'unpaid'`, `status: 'pending'`), serta memvalidasi `avatar` di endpoint profil dan manajemen pengguna. | Resolved |
| 6 | Keamanan Tab Baru (`window.open`) | Empat pemanggilan `window.open(..., '_blank')` pada tautan WhatsApp tidak menyertakan isolasi tab baru. | Menambahkan `'noopener,noreferrer'` pada `AdminDashboard.tsx`, `MessageTemplatesPanel.tsx`, `InvoiceModal.tsx`, dan `RundownModal.tsx`. | Resolved |
| 7 | Konsistensi Status Ditolak (UI) | Di modal edit read-only untuk `Admin`, pengeluaran berstatus `rejected` sebelumnya tampil sebagai `Pending`. | Memperbarui label dan ikon status di modal `ExpensesPanel.tsx` agar menampilkan `Ditolak (Rejected)` secara akurat. | Resolved |

## Safeguards Verified

| Aspek | Kondisi yang Diverifikasi |
|---|---|
| Penyimpanan Sesi | Token autentikasi hanya disimpan di memori JavaScript (`src/lib/authSession.ts`) dan cookie sesi `HttpOnly; SameSite=None; Secure; Partitioned`, tanpa `localStorage`/`sessionStorage`. |
| Perlindungan Password | Password di-hash menggunakan `scrypt` / `PBKDF2` dan dibandingkan secara aman menggunakan `timingSafeEqual`. |
| Keamanan Rendering | Tidak ditemukan penggunaan `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, maupun `eval` di seluruh codebase. |
| Keamanan Media SVG | Penyajian file media pada `/api/media/r2/:folder/:filename` dilengkapi header `Content-Security-Policy` ketat dan `X-Content-Type-Options: nosniff`. |
| Akses Changelog | Pembatasan edit Changelog hanya untuk `Super Admin` ditegakkan baik pada antarmuka maupun pada server (`server.ts` & `functions/api/[[path]].ts`). |
| Audit Dependensi | `bun audit` bersih (0 kerentanan pada 269 paket). |

## Needs Follow-Up

- **Kredensial Default Lingkungan Pengembangan**: `server.ts` menggunakan nilai cadangan untuk `SUPER_ADMIN_PASSWORD` dan `AUTH_SECRET` sementara bila variabel lingkungan belum diatur. Sebelum aplikasi dipublikasikan ke produksi, pastikan mengatur nilai `SUPER_ADMIN_PASSWORD` dan `AUTH_SECRET` yang kuat (acak dan panjang) pada konfigurasi Secrets.

---

## PoC Verification

### 1. Percobaan Eskalasi Status Pengeluaran oleh Role `Admin`
- **Skenario**: Pengguna dengan role `Admin` mengirim request `PUT /api/store/sync` berisi klaim pengeluaran baru dengan `status: "approved"`, `approvedBy: "Owner"`, atau mencoba menghapus/mengedit ID pengeluaran yang sudah berstatus `approved`.
- **Verifikasi Alur**:
  - Server membaca daftar `expenses` eksisting dari `mua_atelier_config`.
  - Karena `req.authUser.role !== 'Owner' && req.authUser.role !== 'Super Admin'`, seluruh entri lama berstatus `approved`/`paid` disalin ulang ke `nextExpenses` sebelum memproses input masuk dan ID-nya dimasukkan ke `seenIds`.
  - Setiap entri baru dipaksa ke `status: 'pending'`, `approvedBy: undefined`, `approvedAt: undefined`, serta `submittedBy`/`submittedByRole` diisi dari sesi pengguna terautentikasi.
  - Pada antarmuka `ExpensesPanel.tsx`, tombol Edit dan Hapus untuk baris `approved`/`paid` berstatus `disabled` bagi `Admin`, dan handler `handleApproveFromModal` / `handleRejectFromModal` langsung berhenti jika bukan `Owner`/`Super Admin`.
- **Hasil**: Berhasil dicegah baik di server maupun di UI.

### 2. Percobaan Persistensi Pengeluaran & Changelog Setelah Refresh
- **Skenario**: Super Admin membuat entri pengeluaran baru dan menambahkan rilis Changelog `V1.0.8`, lalu me-refresh halaman dan membuka halaman Login tanpa sesi.
- **Verifikasi Alur**:
  - Pengeluaran dikirim via `PUT /api/store/sync` -> dipersistensikan oleh `pushStoreToSupabase` ke `catalogMeta.expenses` -> dikembalikan kembali oleh `pullStoreFromSupabase` pada `GET /api/store/bootstrap`.
  - Changelog dikirim via `PUT /api/integrations/config` (khusus `Super Admin`) -> disimpan ke `integration_config.changelogs` -> `GET /api/store/bootstrap` mengembalikan `appVersion: "V1.0.8"` untuk semua pengunjung termasuk halaman Login.
  - `store.getAppVersion()` diperbarui otomatis sehingga lencana versi di bawah kartu Login menampilkan `V1.0.8` secara dinamis.
- **Hasil**: Data tersimpan permanen dan versi Login sinkron.

### 3. Percobaan Upload File Nota Berbahaya / URL Tidak Aman
- **Skenario**: Pengguna mencoba mengunggah file `text/html` atau `image/svg+xml` sebagai nota pengeluaran, atau menyisipkan URL `javascript:` pada `receiptUrl` / `avatar` / `clientPhoto` / `paymentReceiptUrl`.
- **Verifikasi Alur**:
  - Di `ExpensesPanel.tsx`, `ALLOWED_RECEIPT_MIME_TYPES` menolak file selain `JPG`, `PNG`, `WebP`, `GIF`, dan `PDF`, serta menolak file > 5 MB.
  - Fungsi `isSafeReceiptUrl` (client) serta `sanitizeSafeDisplayUrl` / `sanitizeEdgeDisplayUrl` (server & edge) menolak semua skema selain `https:`, `http:` (tanpa kredensial), path lokal `/api/media/r2/<folder>/<file>` tanpa `..`, serta `data:image/(jpeg|jpg|png|webp|gif);base64,...` (dan `data:application/pdf;base64,...` khusus nota pengeluaran).
  - Pada endpoint `POST /api/auth/profile` dan `PATCH /api/users/:id`, `avatar` dengan skema tidak valid langsung ditolak dengan HTTP `400`.
- **Hasil**: Berhasil diblokir di sisi client dan server.

### 4. Percobaan Pemalsuan Field pada Pemesanan & Ulasan Publik
- **Skenario**: Pengunjung tanpa login mengirim `POST /api/public/bookings` dengan `dpPaid: 5000000`, `paymentStatus: "paid"`, `status: "confirmed"`, `blCode: "BL-FAKE"`, atau `POST /api/public/reviews` dengan `adminReply: "Terverifikasi resmi"` dan `verifiedBookingCode: "SO-999"`.
- **Verifikasi Alur**:
  - Penyebaran objek mentah (`...booking` dan `...review`) telah dihapus di `server.ts` dan `functions/api/[[path]].ts`.
  - Objek yang disimpan dibangun ulang secara eksplisit hanya dari field yang diizinkan; `dpPaid` selalu `0`, `paymentStatus` selalu `'unpaid'`, `status` selalu `'pending'`, `blCode`/`inCode`/`adminReply`/`verifiedBookingCode` tidak diterima dari input publik.
- **Hasil**: Seluruh percobaan pemalsuan properti diabaikan oleh server.
