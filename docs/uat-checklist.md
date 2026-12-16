# Lembar Uji Penerimaan Pengguna (UAT) & Serah Terima — Wareflow

Dokumen ini digunakan pada **Fase F7 (28–31 Desember 2026)** bersama pemilik **Toko Abednego Elektronik** untuk memvalidasi ketercapaian seluruh tujuan proyek (G1–G5) sebelum serah terima paling lambat **3 Januari 2027**.

---

## 1. Informasi Sesi UAT

| Item | Isian |
|---|---|
| Tanggal UAT | ____ / ____ / 2026 |
| Lokasi | Toko Abednego Elektronik, Ngaringan, Grobogan |
| URL Diuji | <https://wareflow-inventory.vercel.app> |
| Penguji (Mitra / Pemilik) | Pak Abednego |
| Pendamping Tim | Muhammad Faizzuhdi, Abednego Valentinus, Mohamad Ezza Fisabili |
| Perangkat Uji | [ ] HP Android (360 px) &nbsp; [ ] Laptop / Desktop |

---

## 2. Pengukuran Tujuan Terukur (SMART: G1–G5)

| ID | Tujuan | Cara Ukur | Target | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **G1** | Pencarian barang cepat | Stopwatch 10 barang acak dari rak/gudang | Rata-rata **≤ 1 menit** (dari 10 menit) | ____ detik | [ ] Lulus [ ] Gagal |
| **G2** | Harga modal & pembelian terpusat | Cek daftar barang aktif (semua punya harga modal) | **100%** barang aktif terisi | ____ % | [ ] Lulus [ ] Gagal |
| **G3** | Impor data cepat | Stopwatch unggah 100 baris CSV/Excel sampai tersimpan | **≤ 5 menit** | ____ mnt ____ dtk | [ ] Lulus [ ] Gagal |
| **G4** | Selisih stok rendah | Hitung Stok (Stock Count) uji coba vs fisik | **< 2%** selisih | ____ % | [ ] Lulus [ ] Gagal |
| **G5** | Tepat waktu & biaya Rp 0 | Serah terima ≤ 3 Jan 2027, tagihan layanan Rp 0 | Tepat waktu, **Rp 0** | Rp ________ | [ ] Lulus [ ] Gagal |

### Catatan Stopwatch G1 (10 Barang Acak)
| # | Nama Barang | Cara Cari (Ketik / Barcode / AI) | Lokasi Ditemukan Benar? | Waktu (detik) |
|---|---|---|---|---:|
| 1 | | | [ ] Ya [ ] Tidak | |
| 2 | | | [ ] Ya [ ] Tidak | |
| 3 | | | [ ] Ya [ ] Tidak | |
| 4 | | | [ ] Ya [ ] Tidak | |
| 5 | | | [ ] Ya [ ] Tidak | |
| 6 | | | [ ] Ya [ ] Tidak | |
| 7 | | | [ ] Ya [ ] Tidak | |
| 8 | | | [ ] Ya [ ] Tidak | |
| 9 | | | [ ] Ya [ ] Tidak | |
| 10 | | | [ ] Ya [ ] Tidak | |
| **Rata-rata** | | | **Target 10/10 benar** | **Target ≤ 60 dtk** |

---

## 3. Daftar Kasus Uji Fungsional (Kriteria: 100% P0 Lulus, ≥ 90% Total Lulus)

### A. Autentikasi & Keamanan (P0)
| Kode | Prioritas | Skenario Uji | Hasil Diharapkan | Status |
|---|---|---|---|---|
| UAT-01 | P0 | Login dengan email & kata sandi benar | Masuk ke Ringkasan; refresh halaman tetap login | [ ] Lulus [ ] Gagal |
| UAT-02 | P0 | Login dengan kata sandi salah | Ditolak dengan pesan Bahasa Indonesia jelas | [ ] Lulus [ ] Gagal |
| UAT-03 | P0 | Lupa kata sandi via OTP email | Email OTP masuk, reset berhasil, sandi lama ditolak, sandi baru bisa login | [ ] Lulus [ ] Gagal |
| UAT-04 | P0 | Hak akses Staf (`STAFF`) | Staf bisa cek & mutasi stok, **tidak** melihat harga modal / nilai stok / Pembelian / Scan Nota | [ ] Lulus [ ] Gagal |

### B. Master Barang, Lokasi, & Impor (P0)
| Kode | Prioritas | Skenario Uji | Hasil Diharapkan | Status |
|---|---|---|---|---|
| UAT-05 | P0 | Tambah barang baru lengkap (nama, kategori, stok awal, harga modal, lokasi) | Tersimpan di daftar barang; angka Ringkasan ikut bertambah | [ ] Lulus [ ] Gagal |
| UAT-06 | P0 | Edit harga modal & stok minimum barang | Harga baru langsung tampil di daftar barang dan memperbarui Nilai Persediaan | [ ] Lulus [ ] Gagal |
| UAT-07 | P0 | Impor file CSV/Excel berisi 100 barang | Selesai ≤ 5 menit; semua baris valid masuk tanpa duplikat | [ ] Lulus [ ] Gagal |
| UAT-08 | P0 | Lihat daftar barang per lokasi (`Rak 1`–`Rak 5`, `Gudang`) | Jumlah jenis barang dan unit per rak akurat | [ ] Lulus [ ] Gagal |

### C. Pembelian & Mutasi Stok Atomik (P0)
| Kode | Prioritas | Skenario Uji | Hasil Diharapkan | Status |
|---|---|---|---|---|
| UAT-09 | P0 | Catat pembelian dengan ≥ 2 barang dan pemasok | Stok bertambah sesuai rak; harga modal rata-rata terbarui; tercatat di Laporan | [ ] Lulus [ ] Gagal |
| UAT-10 | P0 | Batalkan pembelian | Stok berkurang kembali sesuai pembelian; status berubah jadi Dibatalkan | [ ] Lulus [ ] Gagal |
| UAT-11 | P0 | Catat barang keluar normal | Stok berkurang sesuai jumlah & tercatat di riwayat mutasi | [ ] Lulus [ ] Gagal |
| UAT-12 | P0 | Coba keluarkan stok melebihi jumlah tersedia | Ditolak server; **stok tidak boleh negatif** | [ ] Lulus [ ] Gagal |
| UAT-13 | P0 | Pindah stok dari Gudang ke Rak 1 | Stok Gudang berkurang & Rak 1 bertambah secara bersamaan | [ ] Lulus [ ] Gagal |

### D. Hitung Stok, Ekspor, & PWA (P1)
| Kode | Prioritas | Skenario Uji | Hasil Diharapkan | Status |
|---|---|---|---|---|
| UAT-14 | P1 | Lakukan Hitung Stok (Stock Count) pada 1 rak | Selisih terhitung otomatis; setelah konfirmasi, stok sistem = stok fisik + mutasi `KOREKSI` | [ ] Lulus [ ] Gagal |
| UAT-15 | P1 | Ekspor daftar barang & laporan mutasi ke CSV | File `.csv` terunduh dan terbaca rapi di Excel | [ ] Lulus [ ] Gagal |
| UAT-16 | P1 | Tampilan di HP (lebar 360 px) & pasang PWA | Tidak ada tombol terpotong, semua menu mudah disentuh | [ ] Lulus [ ] Gagal |

### E. Fitur AI: Tanya Stok, Aksi AI, & Scan Nota (P1)
| Kode | Prioritas | Skenario Uji | Hasil Diharapkan | Status |
|---|---|---|---|---|
| UAT-17 | P1 | Tanya lokasi barang, stok menipis, dan barang tidak ada di Asisten | Jawaban akurat dari DB; 0 halusinasi saat barang tidak ada | [ ] Lulus [ ] Gagal |
| UAT-18 | P1 | Perintah ubah harga/stok/pindah rak via Asisten | Muncul kartu konfirmasi (bisa Edit inline); data baru berubah setelah klik **Jalankan** | [ ] Lulus [ ] Gagal |
| UAT-19 | P1 | Foto nota pemasok dari HP di menu Scan Nota | Foto otomatis dikompres, item terbaca, baris ragu ditandai kuning, tidak tersimpan sebelum klik **Simpan** | [ ] Lulus [ ] Gagal |
| UAT-20 | P1 | Uji fallback manual saat AI tidak tersedia | Pesan ramah muncul; form manual Pembelian & pencarian tetap berjalan normal | [ ] Lulus [ ] Gagal |

*(Detail lengkap 20 pertanyaan evaluasi AI dan 10 nota contoh dicatat di [docs/ai-eval.md](./ai-eval.md)).*

---

## 4. Survei Kepuasan Pemilik Toko (Target ≥ 4 / 5)

| Pertanyaan | Skor (1 = Sangat Kurang, 5 = Sangat Puas) |
|---|---|
| 1. Kemudahan mencari lokasi & stok barang | [ ] 1 &nbsp; [ ] 2 &nbsp; [ ] 3 &nbsp; [ ] 4 &nbsp; [ ] 5 |
| 2. Kemudahan mencatat pembelian / Scan Nota | [ ] 1 &nbsp; [ ] 2 &nbsp; [ ] 3 &nbsp; [ ] 4 &nbsp; [ ] 5 |
| 3. Kejelasan tampilan di HP dan laptop | [ ] 1 &nbsp; [ ] 2 &nbsp; [ ] 3 &nbsp; [ ] 4 &nbsp; [ ] 5 |
| 4. Kemanfaatan aplikasi untuk operasional harian toko | [ ] 1 &nbsp; [ ] 2 &nbsp; [ ] 3 &nbsp; [ ] 4 &nbsp; [ ] 5 |
| **Rata-rata skor** | **____ / 5** *(Target ≥ 4)* |

**Masukan / perbaikan yang diminta pemilik:**
- ______________________________________________________________________
- ______________________________________________________________________

---

## 5. Berita Acara Serah Terima

Pada hari ini, tanggal ____ Desember 2026 / Januari 2027, tim pengembang telah menyerahkan dan mendemonstrasikan aplikasi web inventaris **Wareflow** beserta panduan pengguna ([docs/manual-pengguna.md](./manual-pengguna.md)) dan prosedur cadangan data kepada pemilik **Toko Abednego Elektronik**.

Berdasarkan hasil uji penerimaan di atas, aplikasi dinyatakan:
- [ ] **Diterima** untuk digunakan dalam operasional toko.
- [ ] **Diterima dengan catatan perbaikan kecil** (terlampir di atas).

| Pihak Pemilik / Mitra | Perwakilan Tim Pengembang |
|---|---|
| | |
| *(Tanda tangan)* | *(Tanda tangan)* |
| **Pak Abednego** | **Muhammad Faizzuhdi / Abednego Valentinus / Mohamad Ezza Fisabili** |
