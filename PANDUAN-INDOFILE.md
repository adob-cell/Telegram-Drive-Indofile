# Indofile Cloud — Panduan Pasang

Turunan dari Telegram Drive (Cameron Amer), lisensi GPL-3.0. Disusun di atas commit upstream `a4f21e3` (v4.7.1).

## 1. Masukkan ke repo Anda
Repo harus berbasis v4.7.x. Buat cabang baru dulu (`git checkout -b indofile`), lalu salin isi folder ini
ke akar repo `Telegram-Drive-Indofile` (timpa). Cek dengan `git diff --stat`. Jika fork Anda lebih lama
atau sudah Anda ubah sendiri, jangan timpa `lib.rs`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`
dan `locales`; gabungkan perubahannya (lihat `indofile.patch`).

## 2. Apps Script
1. Ganti isi `code.gs` dengan `backend/code.gs`. Sheet lama tetap dipakai, tidak perlu setup ulang.
2. Di tab Members, ganti password `admin` (bawaan `admin123` ditolak server). Ganti/hapus juga akun contoh `adobcell`/`123456`.
3. Di tab Settings isi `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, dan `ADMIN_WA`. **ID channel jangan diketik**: setelah login Admin, buka menu **Pengaturan Channel** dan pilih channel dari daftar (dibaca langsung dari akun Telegram).
   Jika database lama: jalankan ulang `setupIndofileDatabase()` sekali supaya tab `Categories` dan baris channel terbentuk. Lalu *Deploy > Manage deployments > Edit > New version*.
4. Deploy > Manage deployments > Edit > Version: New. Execute as: Me, access: Anyone. Salin URL `/exec`.
5. Jangan bagikan spreadsheet ke siapa pun.

## 3. GitHub Actions
1. Settings > Secrets and variables > Actions > **Variables** > `INDOFILE_API_URL` = URL `/exec`.
2. Nonaktifkan workflow bawaan (Release, CI, dll.) di tab Actions, dan jangan push tag `v*`.
3. Actions > "Indofile Cloud Windows Installer" > Run workflow. Unduh artifact `Indofile-Cloud-Setup`.
   Installer tidak ditandatangani, jadi Windows SmartScreen akan memberi peringatan.

## 4. Telegram
- Setiap member login sekali dengan **akun Telegram sendiri** (API ID/Hash otomatis dari server).
- Member harus sudah bergabung di channel kategori. Tanpa itu unduhan gagal.
- Upload member butuh hak **Post Messages** di channel tujuan. Disarankan buat channel penampung terpisah:
  tambahkan baris `CHANNEL_UPLOAD_MEMBER` di tab Settings, agar member tidak punya hak posting di channel utama.
  Member yang hanya mengunduh juga harus bergabung di channel penampung itu.

## 5. Uji sebelum dibagikan
1. Admin login, upload file kecil, lalu file > 2 GB.
2. Member di PC lain: download keduanya, cek ukuran dan hash file.
3. Batalkan satu unduhan, kuota harus kembali.
4. Member ajukan upload > Admin approve > member Mulai Upload.
5. Reset HWID, lalu login di PC lain.

## Batasan yang perlu Anda tahu
- Kuota, peran, dan HWID hanya berlaku **di aplikasi ini**. Anggota channel tetap bisa mengunduh lewat
  aplikasi Telegram biasa. Keluarkan member dari channel saat masa aktifnya habis.
- Pengembalian kuota mengandalkan laporan aplikasi, jadi klien yang dimodifikasi bisa menyiasatinya.
- HWID berasal dari MachineGuid Windows (bukan serial motherboard). Instal ulang Windows = perlu Reset HWID.
- GPL-3.0: bila installer dibagikan ke member, kode sumber versi Anda wajib tersedia bagi mereka,
  dan file LICENSE serta hak cipta asli tidak boleh dihapus. Jangan simpan rahasia di kode.


## Perubahan v2.1 (perbaikan upload + kategori bertingkat)

**Penyebab error `Folder/Chat 5699934447 not found`:** aplikasi mencari ID itu di daftar chat akun Telegram yang sedang login.
ID yang diketik manual di Google Sheets tidak ada di daftar itu (salah ketik, bukan channel [TD], atau akun belum bergabung).

Perbaikan:
- Admin memilih channel dari **dropdown asli** (hasil `cmd_scan_folders`); tidak ada lagi ID ketikan.
- Menu **Pengaturan Channel** menyimpan channel utama dan channel upload member lewat dropdown yang sama.
- Sebelum upload/download, aplikasi memastikan channel terlihat di akun. Jika tidak, muncul pesan jelas dan **kuota tidak dipotong**.
- ID dari Sheets dinormalkan (`-1005699934447`, `-5699934447`, `5699934447` dianggap sama).
- Kategori bertingkat: tab `Categories`, menu **Kelola Kategori & Folder**, pohon di sidebar katalog, pilihan Induk lalu Sub-folder saat upload/pengajuan.

Catatan penting upload member:
- Jangan unggah ke *Saved Messages* member: file itu tidak bisa diunduh member lain.
- Buat **supergrup** berjudul berakhiran `[TD]` yang mengizinkan anggota mengirim pesan, tambahkan semua member, lalu pilih sebagai "Channel/grup untuk upload member".
- Folder induk yang sudah punya sub-folder tidak bisa dipilih sebagai tujuan file; folder yang berisi file atau sub-folder tidak bisa dihapus.
