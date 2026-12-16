# Wareflow

Web dashboard untuk mengelola stok dan operasional inventaris.

**Aplikasi:** <https://wareflow-inventory.vercel.app>

## Menjalankan aplikasi

Butuh **Node.js 20+** dan **Docker** (untuk database lokal).

```bash
git clone https://github.com/Avalntinus/wareflow.git
cd wareflow
npm install
docker compose up -d          # database Postgres di localhost:5432
cp .env.example .env          # lalu sesuaikan bila perlu
npm run db:push               # buat tabel dari schema Prisma
npm run db:seed               # akun owner + lokasi + barang contoh
npm run dev
```

Buka `http://localhost:3000`, lalu masuk dengan `OWNER_EMAIL` / `OWNER_PASSWORD`
dari `.env` (nilai contoh di `.env.example`: `owner@example.com` /
`change-this-password`). Jika kosong saat development, seed memakai
`owner@wareflow.local` / `wareflow-demo`.

Di lokal, kode OTP pendaftaran ditampilkan langsung di halaman login karena
`OTP_DEV_ECHO=true` di `.env.example`. Di production variabel itu harus `false`.

Untuk tim atau tugas kelompok, baca **[docs/TEAM.md](docs/TEAM.md)**.

Jangan pernah memakai password default itu di production, dan jangan commit `.env`
(berisi koneksi database, kunci email, dan kunci AI).

## Konfigurasi email OTP

OTP bisa dikirim lewat **Brevo** (disarankan jika belum punya domain) atau **Resend**.

### Brevo (tanpa domain sendiri)

1. Masuk ke <https://app.brevo.com> → **Senders, Domains & Dedicated IPs** → **Senders**.
2. Tambahkan alamat email pengirim (mis. Gmail Anda), lalu klik tautan verifikasi yang dikirim Brevo.
3. Buka **SMTP & API** → **API Keys** → buat API key baru.
4. Isi environment berikut (lokal di `.env`, produksi di dashboard Vercel):

```env
BREVO_API_KEY="xkeysib-..."
EMAIL_FROM="Wareflow <alamat-yang-diverifikasi@gmail.com>"
```

Setelah alamat pengirim diverifikasi, Brevo dapat mengirim OTP ke **penerima mana pun**, bukan hanya ke email pemilik akun. Kuota gratis Brevo saat ini sekitar 300 email/hari.

### Resend

Resend hanya bisa mengirim ke email pemilik akun bila memakai `onboarding@resend.dev`. Untuk pengguna lain, domain pengirim harus dimiliki dan diverifikasi DNS-nya, lalu set:

```env
RESEND_API_KEY="re_..."
EMAIL_FROM="Wareflow <no-reply@domain-sendiri.com>"
```

Setelah provider email aktif, isi juga `OTP_SECRET` (buat dengan `openssl rand -hex 32`).
Nilai ini dipakai untuk hash HMAC kode OTP; tanpa nilai ini production memakai hash
SHA-256 biasa yang lebih lemah.

Jika `BREVO_API_KEY` dan `RESEND_API_KEY` sama-sama diisi, Brevo yang dipakai. Tanpa provider email, kode OTP hanya ditulis ke log server saat development; di production pengiriman akan gagal dengan pesan error (bukan diam-diam).

## Pengingat stok menipis

Pemilik bisa menyalakan **Pengaturan → Notifikasi stok menipis**. Penerima default adalah
email pemilik ruang kerja, dan bisa diganti ke email lain (mis. supervisor gudang).

Pengingat dikirim oleh cron Vercel sekali sehari (08.00 WIB) ke workspace yang punya barang
dengan stok di bawah/atau sama dengan batas minimum. Tambahkan environment berikut di
production:

```env
CRON_SECRET="string-acak-panjang"
APP_URL="https://wareflow-inventory.vercel.app"
```

`CRON_SECRET` dipakai Vercel Cron sebagai header `Authorization: Bearer ...`; tanpa nilai ini
endpoint cron hanya menerima permintaan dari lingkungan non-production. `APP_URL` dipakai
untuk tautan "Buka Wareflow" di email.

## Notifikasi push ke HP

Pemilik bisa mengaktifkan **Pengaturan → Notifikasi di HP** di tiap perangkat. Notifikasi
dikirim saat stok sebuah barang menyentuh batas minimum, termasuk dari aksi stok, hitung
stok, pembelian, dan Asisten. Pengingat email harian tetap berjalan terpisah.

Buat kunci VAPID sekali, lalu isi di Vercel (Production/Preview) dan `.env` lokal:

```bash
npx web-push generate-vapid-keys
```

```env
VAPID_PUBLIC_KEY="..."
VAPID_PRIVATE_KEY="..."
VAPID_SUBJECT="https://wareflow-inventory.vercel.app"
```

Catatan perangkat:

- Android/desktop: Chrome, Edge, atau browser berbasis Chromium terbaru.
- iPhone/iPad: pasang Wareflow ke **Layar Utama** dulu (iOS 16.4+), buka dari ikonnya,
  lalu aktifkan notifikasi di Pengaturan.
- Notifikasi tidak muncul di mode incognito/private.

## AI (Gemini): key sendiri atau key server

Setiap pengguna bisa memasang API key Gemini sendiri lewat **Pengaturan → AI**:

- Key disimpan per workspace, terenkripsi AES-256-GCM, dan hanya ditampilkan sebagai `••••••1234`.
- Urutan pemakaian: key pengguna → key server → pencarian kata kunci (Asisten).
- Scan Nota membutuhkan key yang sama; tanpa key, gunakan input pembelian manual.

Di server, isi `AI_KEY_SECRET` (32 byte, base64) agar fitur key pribadi aktif:

```bash
openssl rand -base64 32
```

Key server bersifat opsional sebagai fallback:

```env
GEMINI_API_KEY=""
GEMINI_MODEL="gemini-3.5-flash-lite"
```

Model default: `gemini-3.5-flash-lite` (paling ringan, cocok paket gratis).
Alternatif: `gemini-3.8-flash` (akurasi lebih baik) atau `gemini-4-hydrogen` (paling kuat).
Kalau model pilihan sedang sibuk (503), server otomatis mencoba Flash-Lite sekali.

Sejak 2026 AI Studio menerbitkan **auth key** berformat `AQ.Ab...` (mengandung titik).
Key lama `AIza...` (standard) bisa ditolak Gemini; kalau Tes koneksi gagal, buat key baru di AI Studio.

## Tampilan

Buka **Pengaturan → Tampilan**:

- **Mode Lengkap / Sederhana** — mode sederhana menyembunyikan Impor, Hitung Stok,
  dan Nota, serta memakai latar polos.
- **Ukuran teks** Normal / Besar.
- **Latar** Foto / Polos.

Preferensi disimpan di browser (per perangkat). Navigasi desktop memakai label,
dan setiap barang punya satu tombol **Kelola** untuk tambah stok, keluar, pindah,
edit, atau hapus.

## Pasang sebagai aplikasi (PWA)

Buka aplikasi di Chrome/Edge (Android atau desktop), lalu pilih **Pasang aplikasi**
(atau ikon install di address bar). Di iPhone/iPad: Safari → **Bagikan** →
**Tambah ke Layar Utama**.

Setelah terpasang, Wareflow terbuka tanpa address bar dan menampilkan halaman
pemberitahuan saat offline. Data tetap membutuhkan koneksi.

## Keamanan

- Sesi httpOnly + SameSite=Lax + Secure di production; semua sesi dicabut saat ganti sandi.
- OTP 6 digit, 10 menit, maksimal 5 percobaan; rate limit login/daftar/kirim ulang OTP.
- Semua query data dibatasi `workspaceId`; CSP dan anti-clickjacking aktif.
- Ekspor CSV menetralkan formula injection; impor hanya `.csv`/`.xlsx` (maks 5 MB).
- API key AI tidak pernah dikirim balik ke browser dan tidak ditulis ke log.

## Fitur saat ini

- Dashboard ringkasan stok, nilai persediaan, dan barang yang perlu perhatian.
- Master barang, pembelian multi-item, lokasi/rak, stok keluar/pindah, dan stock count.
- Atur stok per lokasi: tambah stok (tercatat sebagai pembelian) atau sesuaikan jumlah fisik (koreksi).
- Import Excel/CSV dengan laporan error dan ekspor CSV.
- Multi-user: pemilik mengundang staf lewat email; staf hanya bisa stok/scan, bukan ubah barang/pengaturan.
- Audit log aktivitas (barang, stok, pembelian, import, anggota, AI) untuk pemilik.
- Daftar belanja otomatis dari stok menipis, lengkap dengan saran jumlah dan estimasi modal,
  lalu langsung membuat pembelian.
- Laporan mutasi stok: tampilan semua mutasi dan ringkasan per barang, filter tanggal,
  lokasi, jenis, cari barang, serta ekspor CSV.
- Pengingat email stok menipis (sekali sehari lewat cron Vercel + Brevo).
- Notifikasi push ke HP saat stok menyentuh batas minimum (Web Push/VAPID).
- Cetak label barcode/SKU ke kertas A4 (2 atau 3 kolom).
- Scan barcode/QR lewat kamera: cari barang, tambah/kurangi stok, atau daftarkan barang baru.
- Asisten stok: cari, tambah barang, keluar/masuk stok, edit, dan kategorikan otomatis — dengan konfirmasi.
- Kategori barang baru ditebak dari nama (aturan lokal) dan dibantu AI untuk nama yang tidak dikenali.
- Asisten (AI + fallback kata kunci) dan Scan Nota (Gemini).
- Pengaturan akun & AI pribadi, Bantuan, tema terang/gelap.
- Tampilan kaca hangat yang responsif untuk desktop dan ponsel.
- PWA: bisa dipasang di layar utama dan punya halaman offline.
- Pemulihan akun lewat **Lupa kata sandi?** (OTP email) dengan pencabutan otomatis semua sesi lama.

## Cadangan data (Backup) & Dokumentasi

Buat cadangan database ke folder `backups/` (otomatis memakai `pg_dump` bila tersedia, atau snapshot JSON Prisma):

```bash
npm run db:backup
# atau paksa snapshot JSON:
npm run db:backup -- --json
```

Dokumentasi proyek lainnya:
- **[Panduan Pengguna](docs/manual-pengguna.md)** — panduan pemakaian harian untuk pemilik toko & staf.
- **[Lembar UAT & Serah Terima](docs/uat-checklist.md)** — skenario uji G1–G5 & berita acara serah terima.
- **[Evaluasi AI](docs/ai-eval.md)** — 20 skenario uji Tanya Stok/Aksi AI & lembar evaluasi 10 nota contoh.
- **[Template Impor Data Awal](docs/template-data-awal.csv)** — contoh file CSV siap pakai untuk menu Impor Barang.
- **[Progress Implementasi](docs/progress.md)** & **[Panduan Tim](docs/TEAM.md)**.
