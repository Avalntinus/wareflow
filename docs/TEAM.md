# Untuk tim / tugas kelompok

## 1. Akses kode

Repo: <https://github.com/Avalntinus/wareflow> (public).

- **Hanya melihat / mengumpulkan:** cukup buka link GitHub atau clone.
- **Ikut mengubah kode:** pemilik repo menambahkan anggota lewat
  **GitHub → Settings → Collaborators and teams → Add people** dengan role
  **Write**. Anggota menerima email undangan dan harus menerimanya.

```bash
git clone https://github.com/Avalntinus/wareflow.git
cd wareflow
```

Jangan pernah mengirim file `.env` lewat chat, WhatsApp, atau zip. File itu berisi
password database dan kunci layanan. Setiap anggota membuat `.env` sendiri dari
`.env.example`.

## 2. Jalankan di laptop masing-masing

Butuh Node.js 20+ dan Docker.

```bash
npm install
docker compose up -d
cp .env.example .env
npm run db:push
npm run db:seed
npm run dev
```

Buka `http://localhost:3000`.

- Database: `postgresql://wareflow:wareflow@localhost:5432/wareflow`
  (sudah menjadi default di `.env.example`).
- Jika port 5432 sudah dipakai, jalankan dengan port lain:
  `WAREFLOW_DB_PORT=5433 docker compose up -d`, lalu ubah `DATABASE_URL`
  di `.env` menjadi port 5433.
- Akun owner lokal berasal dari `OWNER_EMAIL` / `OWNER_PASSWORD` di `.env`
  (contoh: `owner@example.com` / `change-this-password`).
- Di lokal, OTP pendaftaran tampil langsung di halaman login karena
  `OTP_DEV_ECHO=true`. Jangan aktifkan itu di production.
- Untuk mengulang dari database kosong: `docker compose down -v`, lalu
  `docker compose up -d` dan `npm run db:push && npm run db:seed`.

## 3. Alur kerja Git yang aman

Jangan semua orang push langsung ke `master`, karena setiap push ke `master`
otomatis deploy ke production.

```bash
git checkout master
git pull
git checkout -b fitur/nama-kamu
# kerjakan perubahan...
git add .
git commit -m "feat: jelaskan perubahannya"
git push -u origin fitur/nama-kamu
```

Lalu buat **Pull Request** ke `master` di GitHub. Satu orang mereview, baru
di-merge. Vercel otomatis membuat **Preview Deployment** untuk setiap branch/PR,
jadi bisa dicoba sebelum masuk production.

Disarankan mengaktifkan proteksi branch:
**GitHub → Settings → Branches → Add branch protection rule → `master`**,
centang *Require a pull request before merging*.

## 4. Membagikan aplikasi yang sudah jalan

- **Demo:** <https://wareflow-inventory.vercel.app> — cukup buka di browser.
  Setiap orang bisa mendaftar dan mendapat ruang kerja sendiri, jadi data
  antar akun tidak tercampur. Jangan membagikan akun owner production.
- **Data production adalah data nyata.** Jangan memakai akun owner production
  untuk uji coba. Untuk eksperimen, gunakan database lokal masing-masing.
- **Vercel:** kalau anggota perlu melihat log/deploy, pemilik bisa membuat
  Vercel Team lalu memindahkan project. Ini opsional dan tidak perlu untuk
  sekadar mengumpulkan tugas.

## 5. Tanpa GitHub (kurang disarankan)

Kalau dosen meminta file mentah, buat arsip tanpa `node_modules`, `.next`,
dan `.env`:

```bash
git archive --format=zip --output=wareflow.zip HEAD
```

Cara ini tidak menyertakan riwayat Git dan mempersulit kolaborasi. Utamakan
repo GitHub atau tambahkan anggota sebagai collaborator.
