# Panduan Pengguna Wareflow

Panduan ringkas pemakaian harian aplikasi **Wareflow** untuk Pemilik Toko (**Toko Abednego Elektronik**) dan Staf.

- **Alamat aplikasi:** <https://wareflow-inventory.vercel.app>
- Bisa dibuka di **HP Android, iPhone, maupun laptop** (Chrome, Edge, Safari, Firefox).

---

## 1. Masuk, Daftar, & Lupa Kata Sandi

### Masuk ke aplikasi
1. Buka alamat Wareflow di browser.
2. Masukkan **Email** dan **Kata sandi**, lalu ketuk **Masuk**.
3. Sesi login bertahan selama 7 hari sehingga tidak perlu login berulang setiap hari.

### Jika lupa kata sandi
1. Di halaman masuk, ketuk **Lupa kata sandi?** di sebelah kolom Kata sandi.
2. Masukkan email akun Anda, lalu ketuk **Kirim kode reset**.
3. Cek kotak masuk email Anda (termasuk folder *Spam/Promosi*) untuk kode **OTP 6 angka**.
4. Masukkan kode 6 angka tersebut, ketik **kata sandi baru** (minimal 8 karakter), ulangi kata sandi baru, lalu ketuk **Simpan kata sandi baru**.
5. Masuk kembali menggunakan kata sandi baru.

### Memasang Wareflow di layar utama HP (seperti aplikasi biasa)
- **Android (Chrome):** ketuk tombol **Pasang Aplikasi** di dalam Wareflow, atau buka menu titik tiga (`⋮`) → **Tambahkan ke layar utama / Install app**.
- **iPhone (Safari):** ketuk ikon **Bagikan** (`↑`) → **Tambahkan ke Layar Utama**.

---

## 2. Membaca Dashboard (Ringkasan)

Halaman **Ringkasan** langsung menampilkan kondisi toko hari ini:
- **Jenis Barang & Total Unit:** jumlah barang aktif dan total stok di seluruh rak + gudang.
- **Nilai Persediaan (khusus Pemilik):** estimasi total modal seluruh stok aktif (`jumlah × harga modal`).
- **Stok Menipis / Habis:** daftar barang yang perlu segera dibeli ulang.

Arti warna status barang:
- **Hijau (`Aman`):** stok masih di atas batas minimum.
- **Kuning (`Menipis`):** stok sudah menyentuh atau di bawah stok minimum.
- **Merah (`Habis`):** stok 0.

---

## 3. Mencari Barang dengan Cepat (Target < 1 Menit)

Ada 3 cara mencari barang saat melayani pembeli:
1. **Ketik di kolom pencarian** (halaman **Barang**): ketik sebagian nama barang atau SKU, langsung terlihat jumlah stok dan rak penyimpanannya.
2. **Scan Barcode / QR:** ketuk ikon kamera/barcode untuk langsung memindai label barang.
3. **Tanya Asisten Wareflow (ikon kilau/AI):** tanyakan dengan bahasa sehari-hari, misalnya:
   - *"Kabel HDMI ada di mana?"*
   - *"Barang apa yang stoknya menipis?"*
   - *"Isi Rak 1 apa saja?"*

---

## 4. Menambah Barang & Impor Massal (Excel/CSV)

### Tambah satu barang
1. Buka menu **Barang** → ketuk **+ Tambah barang**.
2. Isi nama barang, kategori, satuan (`pcs`, `pack`, `roll`, dll.), stok awal, stok minimum, harga modal (Rupiah tanpa titik), dan lokasi rak/gudang.
3. Ketuk **Simpan**.

### Impor banyak barang sekaligus (50–100+ barang dalam < 5 menit)
1. Gunakan format file contoh [template-data-awal.csv](./template-data-awal.csv) (bisa dibuka dan diisi di Microsoft Excel atau Google Sheets).
2. Kolom yang didukung:
   - `nama` *(wajib)*
   - `sku`, `barcode` *(opsional)*
   - `kategori` *(opsional — jika kosong akan ditebak otomatis)*
   - `satuan` *(default `pcs`)*
   - `jumlah` *(stok awal)*
   - `stok_minimum`
   - `harga_modal` *(Rupiah, angka bulat)*
   - `lokasi_kode` *(contoh: `RAK-1`, `RAK-2`, `RAK-3`, `RAK-4`, `RAK-5`, `GUDANG`, atau `BELUM-DITEMPATKAN`)*
3. Simpan sebagai `.csv` atau `.xlsx`.
4. Buka menu **Impor Barang** → unggah file → cek hasil impor (jika ada baris salah, sistem menampilkan nomor baris dan alasannya tanpa merusak baris lain).

---

## 5. Mencatat Pembelian & Scan Nota

### Cara manual
1. Buka menu **Pembelian** → ketuk **Catat pembelian**.
2. Pilih tanggal, nama pemasok (opsional), dan nomor nota (opsional).
3. Tambahkan satu atau beberapa barang, isi jumlah, harga beli satuan, dan lokasi rak tujuan.
4. Ketuk **Simpan** — stok langsung bertambah dan harga modal rata-rata diperbarui otomatis.
5. Jika terjadi salah catat, pembelian bisa **Dibatalkan** dari daftar pembelian (stok otomatis dikembalikan).

### Cara cepat dengan Scan Nota (Foto Struk Pemasok)
1. Buka menu **Scan Nota** → ketuk area unggah lalu foto nota memakai kamera HP atau pilih file JPG/PNG/PDF.
   - *Foto kamera HP yang besar otomatis dikompres di browser sebelum dikirim.*
   - *Gambar nota tidak disimpan di server demi privasi dan hemat penyimpanan.*
2. Ketuk **Baca nota**.
3. Periksa setiap baris hasil pembacaan AI:
   - Baris bertanda **kuning** artinya tulisan kurang jelas atau total tidak cocok — wajib dicek ulang.
   - Cocokkan dengan barang yang sudah ada, atau pilih **+ Buat barang baru** jika barang belum terdaftar.
   - Hapus baris yang bukan barang (mis. ongkir/diskon) dengan tombol tempat sampah, atau klik **+ Tambah baris** bila ada yang terlewat.
4. Pilih lokasi tujuan, pastikan total benar, lalu ketuk **Simpan sebagai pembelian**.

---

## 6. Operasional Stok Harian

- **Barang Keluar:** buka barang → pilih **Keluar** → masukkan jumlah & alasan (mis. *Terjual*, *Rusak*, *Dipakai servis*). Sistem mencegah stok menjadi negatif.
- **Pindah Rak / Gudang:** buka barang → pilih **Pindah** → pilih rak asal, rak tujuan, dan jumlah.
- **Hitung Stok (Stock Count):** buka menu **Hitung Stok**, pilih rak (mis. `Rak 1`), masukkan jumlah fisik hasil hitungan rak, lalu simpan. Selisih otomatis tercatat sebagai koreksi stok.
- **Daftar Belanja:** buka menu **Daftar belanja** untuk melihat barang yang stoknya menipis dan langsung menyalin daftar belanja ke WhatsApp.
- **Cetak Label Barcode:** dari halaman **Barang**, cetak label barcode/QR untuk ditempel di rak atau dus barang.
- **Laporan & Ekspor:** buka menu **Laporan** untuk memfilter mutasi stok per periode/barang dan mengunduh file `.csv`.

---

## 7. Menggunakan Asisten Wareflow (AI)

Ketuk tombol **Asisten** untuk mencari maupun mengubah stok lewat chat bahasa sehari-hari. **Setiap perubahan data selalu menampilkan kartu konfirmasi terlebih dahulu** — data tidak akan berubah sebelum Anda menekan **Jalankan**.

Contoh perintah yang langsung bisa dipakai:
- **Cari & cek:** *"Lampu LED 12W ada di mana?"*, *"Barang apa yang stoknya habis?"*, *"Berapa total nilai inventaris?"*
- **Tambah barang:** *"Tambah barang Kabel LAN 10 pcs harga 15rb di Rak 1"*
- **Ubah harga:** *"Ubah harga Lampu LED 12W jadi 21rb"*
- **Ubah stok langsung:** *"Ubah stok Kabel HDMI jadi 15 di Rak 1"*
- **Stok masuk / keluar:** *"Restok 10 Baterai AA harga 14rb di Rak 4"*, *"Terjual 2 Lampu LED dari Rak 1"*
- **Pindah rak:** *"Pindah 5 Stopkontak dari Gudang ke Rak 3"*
- **Beberapa aksi sekaligus (mode Gemini):** *"Ubah harga Lampu LED jadi 22rb dan stoknya di Rak 1 jadi 12"*
- **Tip:** Klik tombol **Edit** pada kartu konfirmasi jika ingin mengubah angka atau rak sebelum menekan **Jalankan**.

---

## 8. Akun Staf & Pengaturan AI

- **Pemilik (`OWNER`)** dapat melihat harga modal, nilai persediaan, riwayat pembelian, Scan Nota, mengelola pemasok, menambah/mengedit/mengarsipkan barang, dan mengundang staf di **Pengaturan → Anggota**.
- **Staf (`STAFF`)** dapat mencari barang, mencatat barang masuk/keluar, pindah lokasi, dan hitung stok — **tanpa** melihat harga modal maupun mengubah data master barang.
- **Kunci AI (Gemini):** dapat dipasang atau diganti di **Pengaturan → AI**. Jika kuota AI habis atau belum diisi, aplikasi tetap berjalan normal dengan mode lokal dan form manual.

---

## 9. Cadangan Data (Backup Database)

Disarankan membuat cadangan data secara berkala (minimal 1× seminggu atau sebelum perubahan besar):

```bash
npm run db:backup
```

- File cadangan otomatis disimpan di folder `backups/` (tidak ikut ter-upload ke GitHub).
- Jika `pg_dump` tersedia di komputer, cadangan berbentuk file `.sql` penuh PostgreSQL; jika tidak, otomatis disimpan sebagai snapshot `.json` lengkap (`npm run db:backup -- --json`).
- Pemilik juga dapat mengunduh daftar barang kapan saja lewat tombol **Ekspor CSV** di halaman **Barang**.

---

## 10. Pemecahan Masalah Cepat

| Kendala | Solusi |
|---|---|
| Lupa kata sandi | Klik **Lupa kata sandi?** di halaman masuk dan ikuti kode OTP di email. |
| Kode OTP tidak masuk | Cek folder *Spam/Promosi*, tunggu 60 detik, lalu klik **Kirim ulang kode**. |
| Asisten AI sedang sibuk / kuota habis | Aplikasi otomatis beralih ke mode lokal; seluruh menu manual (Barang, Pembelian, Hitung Stok) tetap 100% berfungsi. |
| Scan Nota gagal membaca | Foto ulang di tempat terang, posisi nota rata/tidak miring, atau klik **Input pembelian manual**. |
| Koneksi internet putus sebentar | Aplikasi menampilkan halaman offline dengan rapi; muat ulang saat sinyal kembali. |
