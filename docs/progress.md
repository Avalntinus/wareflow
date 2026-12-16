# Progress Implementasi Wareflow

*Terakhir diperbarui: 16 Desember 2026*

## F0 — Setup, Auth, & Deploy Awal
- [x] Scaffold Next.js 16 (App Router) + TypeScript strict + Tailwind CSS 4 + Prisma PostgreSQL.
- [x] Deploy produksi di Vercel (<https://wareflow-inventory.vercel.app>) + dukungan Docker lokal ([TEAM.md](./TEAM.md)).
- [x] Autentikasi sesi cookie httpOnly (token SHA-256), OTP email via Brevo/Resend (HMAC-SHA256 + cooldown), registrasi multi-workspace, dan **Lupa Kata Sandi** via OTP.
- [x] Multi-user & RBAC (`OWNER` vs `STAFF`), audit log, rate limiting, header keamanan CSP, dan proteksi CSRF origin.

## F1–F4 — Operasional Inventaris Inti & Fitur AI
- [x] Master barang, kategori otomatis, harga modal (sinkron antara edit manual & rata-rata pembelian), SKU, barcode/QR, dan cetak label barcode.
- [x] Pembelian atomik, pembatalan pembelian, dan manajemen pemasok.
- [x] Lokasi (`Rak 1`–`Rak 5`, `Gudang`, `Belum ditempatkan`), barang keluar (anti-negatif), dan pindah lokasi atomik.
- [x] Impor massal `.csv` / `.xlsx` + ekspor CSV daftar barang & laporan mutasi.
- [x] **Tanya Stok & Asisten Aksi AI (`FR-14`)**: 8 aksi (tambah barang, edit harga/data, ubah/koreksi stok, stok masuk/keluar, pindah rak, arsip, kategorikan otomatis), multi-aksi batch, memori percakapan, edit inline di kartu konfirmasi, dan fallback lokal.
- [x] **Scan Nota (`FR-15`)**: kompresi foto otomatis di browser, validasi Zod + retry 1×, penanda kuning keyakinan rendah/selisih total, opsi "+ Buat barang baru", tambah/hapus baris, dan fallback manual.

## F5 — Dashboard, Hitung Stok, PWA, & Pelengkap
- [x] Dashboard ringkasan stok, nilai persediaan, grafik kategori, dan kartu stok menipis.
- [x] Hitung Stok (Stock Count) dengan pencatatan koreksi `KOREKSI` otomatis.
- [x] Daftar belanja otomatis dari stok menipis (siap salin ke WhatsApp), notifikasi push stok menipis, laporan mutasi, dan PWA (bisa dipasang di HP + halaman offline).

## F6 — Pengujian, Evaluasi, & Kesiapan Operasional (Sedang Berjalan)
- [x] Unit test & evaluasi otomatis: **12 file / 79 test lulus** (termasuk 20 skenario evaluasi AI & 5 test validasi Scan Nota).
- [x] Dokumentasi evaluasi AI ([docs/ai-eval.md](./ai-eval.md)).
- [x] Skrip cadangan database (`npm run db:backup` — SQL `pg_dump` atau snapshot JSON Prisma).
- [x] Manual pengguna Bahasa Indonesia ([docs/manual-pengguna.md](./manual-pengguna.md)).
- [x] Lembar checklist UAT & berita acara serah terima ([docs/uat-checklist.md](./uat-checklist.md)).
- [x] Template CSV data awal toko ([docs/template-data-awal.csv](./template-data-awal.csv)).
- [ ] Uji E2E Playwright (opsional / tahap C).

## F7 — UAT Bersama Pemilik & Serah Terima (28–31 Des 2026)
- [ ] Impor data awal 50–100 barang nyata Toko Abednego Elektronik.
- [ ] Jalankan UAT G1–G4 + evaluasi 10 nota contoh bersama Pak Abednego.
- [ ] Perbaikan temuan UAT & penandatanganan berita acara serah terima (target ≤ 3 Jan 2027).
