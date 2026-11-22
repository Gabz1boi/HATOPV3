# PANDUAN RESMI HATOPV3: INSTALL & DEPLOY 100% BARU
Versi: 21 November 2026. **Ikuti dari atas ke bawah.** Semua dibuat untuk Windows, tanpa Docker, tanpa PowerShell, dan tanpa server lokal wajib.

> **INI BUKAN UPDATE PROYEK LAMA.** Kita membuat satu repository GitHub BARU, satu proyek Supabase Cloud BARU dengan database KOSONG, dan satu project Vercel BARU. Situs yang ditargetkan: **https://hatopv-3.vercel.app**. Alamat tersebut hanya pasti tersedia setelah Vercel menerima dan mengaktifkannya. Jika nama/domain sudah dipakai, gunakan alamat yang benar-benar diberikan Vercel lalu ganti setiap referensi URL di langkah OAuth dan Edge Function.
>
> **QRIS SUNGGUHAN BELUM AKTIF saat ZIP diekstrak.** Kode sudah disertakan, tetapi aktivasi memerlukan merchant Midtrans, secrets, webhooks, persetujuan model bisnis marketplace, serta tes. Sampai siap, gunakan **Sandbox**. Gunakan rekening dan merchant atas nama pengelola usaha yang sah dan memenuhi syarat; jangan memakai identitas orang lain.
>
> **Paket ini tidak menghapus proyek apa pun.** Tidak ada tindakan otomatis pada akun GitHub, Supabase, Vercel, Google, atau Midtrans.

## Peta nama dan urutan, jangan tertukar

| Layanan | Nama baru yang dibuat | Kegunaan |
|---|---|---|
| Folder komputer | `HATOPV3-SOURCE` | Kode hasil ekstrak ZIP |
| GitHub repository | `HATOPV3` | Source baru, terpisah dari repository lain |
| Supabase project | `HATOPV3-CLOUD` | Database, Auth, Storage, Edge Functions baru |
| Vercel project | `hatopv-3` | Website baru |
| Target domain | `https://hatopv-3.vercel.app` | Digunakan jika benar-benar tersedia |
| Google Cloud OAuth app | `HATOPV3 WEB` | Login Google untuk project Supabase baru |
| Midtrans | Akun **Sandbox** lebih dulu | Pengujian QRIS tanpa uang nyata |

**Urutan wajib:** ekstrak ZIP → buat Supabase BARU → SQL BARU → buat GitHub BARU → import GitHub ke Vercel BARU dengan env BARU → dapatkan URL Vercel → Google OAuth BARU → set Admin → mitra toko/pickup → Edge Functions → Sandbox Midtrans → uji end-to-end → merchant produksi setelah disetujui.

## BAGIAN A. Siapkan empat akun dan ekstrak ZIP

1. Buka browser Chrome atau Edge di Windows. Login pada situs `github.com`, `supabase.com/dashboard`, `vercel.com/dashboard`, dan akun Google yang akan dipakai membuat OAuth. Untuk Midtrans, minta pengelola usaha yang berwenang menyiapkan akun merchant.
2. Unduh **`HATOPV3_INSTALASI_BARU.zip`** dari percakapan ini. Simpan ke **Downloads**.
3. Buka File Explorer dengan menekan `Windows + E`. Buka folder Downloads.
4. Klik kanan ZIP > **Extract All... / Ekstrak Semua...**. Pilih misalnya `Documents\HATOPV3-SOURCE`.
5. Buka folder hasil ekstrak dan cari file berikut **langsung di dalamnya**: `package.json`, `vercel.json`, `index.html`, `build.mjs`, folder `src`, `public`, `supabase`, `tests`.
6. Jika yang terlihat justru folder lain terlebih dahulu, buka folder tersebut sampai kamu menemukan `package.json`. Itulah **root/source proyek**. Yang nanti dipindahkan ke GitHub adalah **isi folder root**, bukan ZIP mentah.
7. Jangan menaruh password, Midtrans Server Key, Google Client Secret, atau key database rahasia ke dalam folder yang diunggah GitHub. `.env.example` hanya contoh kosong.

**Checkpoint A:** file `package.json` dan `vercel.json` dapat dibuka dengan Notepad; folder `src` dan `supabase` terlihat.

## BAGIAN B. Buat proyek Supabase Cloud yang BENAR-BENAR BARU

1. Kunjungi `https://supabase.com/dashboard`.
2. Klik **New project**. Jika diminta memilih Organization, pilih organisasi yang memang kamu kelola; jika belum ada, buat organisasi melalui pilihan yang disediakan.
3. Isi **Name** dengan `HATOPV3-CLOUD`.
4. Buat **Database Password** yang kuat. Simpan di password manager milik pengelola, **bukan** di GitHub atau file yang dikirim ke orang lain. Password ini bukan nilai untuk Vercel.
5. Pilih region yang dekat pengguna Indonesia dan tersedia pada dashboard. Jangan mengganti region proyek lama karena kita memang membuat database baru.
6. Klik **Create new project**. Buka proyek baru sampai halaman database siap.
7. Dari **Project Settings / Settings > API Keys** atau tombol **Connect**, catat dua nilai:
   - **Project URL**: `https://PROJECT_REF.supabase.co`.
   - **Publishable key**: dimulai dengan `sb_publishable_`.
8. Simpan URL dan publishable key di catatan pribadi. HATOP frontend hanya membutuhkan dua nilai ini. **Jangan** memakai `sb_secret_...` atau `service_role` sebagai publishable key.

**Checkpoint B:** project `HATOPV3-CLOUD` terlihat di Supabase. Domain project unik (PROJECT_REF), bukan nama `HATOPV3-CLOUD`.

## BAGIAN C. Buat seluruh tabel pada database BARU (lima file berurutan)

**Perhatian:** Langkah ini hanya untuk Supabase `HATOPV3-CLOUD` yang BARU dan kosong. Jika kamu tanpa sengaja membuka proyek lain, jangan klik Run.

1. Di Supabase project `HATOPV3-CLOUD`, buka sidebar **SQL Editor** > **New Query**.
2. Di komputer, buka folder hasil ekstrak ZIP. Buka `supabase/migrations/001_hatop_core.sql` dengan Notepad atau VS Code. Tekan `Ctrl+A`, lalu `Ctrl+C`.
3. Kembali ke Supabase SQL Editor, paste (`Ctrl+V`) dan klik **Run**. Jika berhasil, buka **Table Editor**; minimal `stores`, `orders`, `catalog_products`, `user_roles` sudah ada.
4. Buka query baru, jalankan **`supabase/upgrades/04_product_media_and_reviews.sql`**. Ini membuat `listing_images`, `product_reviews`, dan konfigurasi bucket foto.
5. Buka query baru, jalankan **`supabase/upgrades/05_qris_midtrans_secure.sql`**. Ini membuat tabel/sistem sesi QRIS.
6. Buka query baru, jalankan **`supabase/upgrades/06_flexible_payment_shipping_catalog.sql`**. Ini mengaktifkan nominal bayar fleksibel, ongkir final, pencatatan produk dan keuangan.
7. Buka query baru, jalankan **`supabase/setup/02_produk_kandidat_tanpa_toko.sql`**. Ini membuat **master kategori dan barang generik saja**, belum produk yang bisa langsung dibeli dari toko. Tidak ada nama toko asli yang dipalsukan.
8. Jika pada suatu langkah muncul SQL error, **berhenti di langkah itu**. Simpan nomor baris dan pesan SQL. Jangan menjalankan langkah-langkah selanjutnya sampai error tersebut dipahami.
9. Lakukan pemeriksaan di SQL Editor dengan query berikut:

```sql
select to_regclass('public.orders') as orders,
       to_regclass('public.stores') as stores,
       to_regclass('public.listing_images') as foto,
       to_regclass('public.hatop_qris_sessions') as qris,
       to_regclass('public.hatop_money_movements') as transaksi_mitra;
select count(*) as kategori from public.categories;
select count(*) as barang_master from public.catalog_products;
```

Semua lima kolom pertama harus mengembalikan nama tabel dan bukan `NULL`. **Jangan** menjalankan file SQL lama, jangan mengulang migrasi yang sudah berhasil, dan jangan memasukkan harga toko yang belum terverifikasi.

**Checkpoint C:** tabel baru dibuat, dan query pemeriksaan berhasil. Anda belum perlu membuat akun Google atau merchant QRIS.

## BAGIAN D. Buat repository GitHub yang BARU dan masukkan isi ZIP

**Cara tanpa Terminal menggunakan GitHub Website dan GitHub Desktop.**

1. Login di `https://github.com`.
2. Klik tombol `+` di kanan atas > **New repository**.
3. Repository name: **`HATOPV3`**. Owner: akun GitHub milikmu. Pilih **Private** untuk development.
4. Centang **Add a README file** agar repository mudah di-clone oleh GitHub Desktop. Klik **Create repository**.
5. Jika GitHub Desktop belum terpasang, pasang dari `https://desktop.github.com` lalu login dengan akun GitHub yang sama.
6. Buka **GitHub Desktop** > **File > Clone repository...** > pilih repository **`HATOPV3`** > pilih folder lokal, misalnya `Documents\GitHub\HATOPV3` > klik **Clone**.
7. Di GitHub Desktop, pilih **Repository > Show in Explorer** untuk membuka folder repository baru. Folder ini memiliki file README bawaan dan folder tersembunyi `.git`.
8. Di jendela File Explorer kedua, buka `Documents\HATOPV3-SOURCE` (folder hasil ekstrak). Tekan `Ctrl+A` pada **isi root**, lalu `Ctrl+C`.
9. Paste `Ctrl+V` ke folder GitHub **`Documents\GitHub\HATOPV3`**. Jika diminta menimpa README, pilih **Replace**. **Jangan menghapus folder `.git`**.
10. Kembali ke GitHub Desktop > tab **Changes**. Pastikan ada banyak file, termasuk `src/cloud-app.mjs`, `vercel.json`, `supabase/functions/hatop-qris/index.ts`, dan `PANDUAN_DARI_NOL_HATOPV3.md`.
11. Kolom Summary isi `Initial HATOPV3 release`. Klik **Commit to main**, lalu klik **Push origin**.
12. Buka `https://github.com` > repository `HATOPV3` milikmu. Periksa file `package.json`, `vercel.json`, folder `src` dan `supabase` terlihat di root. **Jangan** mengunggah ZIP sebagai satu file tanpa diekstrak.

**Checkpoint D:** repository `HATOPV3` baru berisi seluruh source. Tidak menyentuh repository lama.

## BAGIAN E. Buat project Vercel baru dengan nama `hatopv-3`

1. Buka `https://vercel.com/new` (atau Dashboard > **Add New > Project**).
2. Di bagian **Import Git Repository**, pilih GitHub dan cari repository **`HATOPV3`**, lalu klik **Import**. Jika repo tidak tampil, klik **Adjust GitHub App Permissions** dan izinkan akses untuk repo baru.
3. Isi **Project Name** persis **`hatopv-3`**. Jika nama sudah digunakan di akun/ruang nama Vercel, ikuti pesan Vercel. Nama proyek dan domain harus dicek setelah deploy.
4. Pastikan **Root Directory** = `./` atau root repository tempat `package.json` berada. Jangan memilih `src` atau `public`.
5. Pilih **Framework Preset** = **Other**. **Jangan memilih Node**, sebab frontend HATOP harus berupa situs statis, bukan Node Function.
6. Di **Build and Output Settings** (buka/expand jika terlipat), isi atau aktifkan Override sesuai tampilan:
   - **Build Command** = `npm run build`
   - **Output Directory** = `dist`
   - **Install Command** = kosong/default; paket tidak membutuhkan instalasi framework tambahan.
7. Di **Environment Variables**, tambahkan **kedua** nilai project Supabase BARU dari Bagian B:
   - Name: `VITE_SUPABASE_URL` → Value: `https://PROJECT_REF.supabase.co`
   - Name: `VITE_SUPABASE_PUBLISHABLE_KEY` → Value: `sb_publishable_...`
   - Gunakan nilai yang sebenarnya, bukan kata `PROJECT_REF` atau titik-titik contoh. Pilih environment **Production** (Preview boleh ditambahkan kemudian).
8. **JANGAN** menaruh Server Key Midtrans, Google Client Secret, service_role, atau `sb_secret_...` pada environment frontend Vercel.
9. Klik **Deploy**. Buka Build Logs jika muncul error. Pesan build sukses mencantumkan `HATOP build complete (Supabase Cloud)`.
10. Sesudah status **Ready**, buka tab **Domains** dalam project Vercel. Konfirmasi domain benar-benar tertulis `hatopv-3.vercel.app`. Jika nama itu tidak tersedia, pakai domain aktual yang disediakan Vercel untuk langkah berikutnya.
11. Buka URL website. Halaman muka harus tampil. Login Google belum tentu berfungsi pada tahap ini; itu akan dikonfigurasi setelah domain dipastikan.

**Checkpoint E:** website dapat dibuka pada domain Vercel BARU. Jika `500 FUNCTION_INVOCATION_FAILED`, pastikan preset Other, output `dist`, root `./`, dan source baru terhubung; jangan mencoba memperbaiki dengan mengganti kunci Midtrans.

## BAGIAN F. Aktifkan Login Google untuk HATOPV3, bukan project sebelumnya

1. Salin **domain aktif** dari Vercel > Settings / Domains, contohnya `https://hatopv-3.vercel.app`.
2. Di Supabase **HATOPV3-CLOUD** > **Authentication > URL Configuration**: isi **Site URL** dengan domain Vercel BARU tanpa slash akhir dan tambah **Redirect URLs** `https://hatopv-3.vercel.app/**` (gunakan domain aktual jika berbeda). Simpan.
3. Di browser buka **Google Cloud Console** (`https://console.cloud.google.com`); buat Google Cloud Project **baru**, misalnya `HATOPV3 Auth`.
4. Buka **Google Auth Platform**. Konfigurasikan **Branding**, **Audience** (External bila pelanggan umum), dan **Data Access** sesuai panduan. Untuk tahap Testing, tambahkan akun penguji Google yang memiliki izin.
5. Buat OAuth Client dengan nama `HATOPV3 WEB`, jenis **Web application**.
6. Pada **Authorized redirect URIs** tulis **tepat** URL ini (bukan Vercel URL):

```text
https://PROJECT_REF.supabase.co/auth/v1/callback
```

7. Ubah `PROJECT_REF` ke ID project Supabase BARU. Untuk **Authorized JavaScript origins** bila diperlukan, isi domain Vercel BARU, contoh `https://hatopv-3.vercel.app`.
8. Simpan dan ambil **Google Client ID** serta **Google Client Secret**.
9. Buka Supabase **HATOPV3-CLOUD > Authentication > Providers > Google**, aktifkan Google, masukkan Client ID dan Client Secret dari client BARU, lalu simpan. Jangan menaruh Google Client Secret dalam GitHub.
10. Buka website Vercel BARU > **Masuk Google**, pilih akun Google pengelola. Setelah sukses, cek Supabase **Authentication > Users**, email akun baru muncul.
11. Jika muncul `redirect_uri_mismatch`, koreksi **Google callback** di langkah 6. Jika kembali ke domain salah, koreksi **Supabase Site URL** dan **Redirect URLs** di langkah 2.

**Checkpoint F:** login dari domain BARU berhasil dan akun terdaftar di Authentication > Users.

## BAGIAN G. Jadikan akun pengelola sebagai admin

1. Masuk HATOP dengan akun Google yang berwenang menjadi admin minimal sekali (Bagian F).
2. Supabase **HATOPV3-CLOUD > Authentication > Users**, pastikan email akun tersebut tampil.
3. Buka file `supabase/setup/03_admin_after_google_login.sql` dari ZIP. **Jangan Run seluruh isi sekaligus**. Pertama salin perintah `select id,email,created_at ...` ke SQL Editor, ganti `GANTI_EMAIL_ADMIN@gmail.com` dengan email akun pengelola yang nyata, lalu klik **Run**.
4. Hasil SELECT harus tepat **satu akun**. Bila nol atau akun tidak cocok, berhenti.
5. Salin perintah INSERT dari file yang saat ini masih didahului `--`, hapus `--` agar perintah aktif. Ganti email yang sama, lalu klik **Run**.
6. Jalankan query pengecekan:

```sql
select u.email, r.role from public.user_roles r
join auth.users u on u.id=r.user_id
where r.role='admin';
```

7. Pastikan tepat satu admin. Logout website, lalu login ulang. Menu Dashboard > Admin akan tersedia.

**Checkpoint G:** satu admin resmi, dan tidak ada admin kedua yang disisipkan secara otomatis.

## BAGIAN H. Buat toko dan pickup yang nyata

1. Ajak calon mitra menggunakan akun Google miliknya, setelah memperoleh persetujuan kemitraan.
2. Mitra toko masuk website > **Jadi Mitra** > ajukan kemitraan toko; isi nama dan wilayah sebenarnya.
3. Admin di Dashboard > Admin memverifikasi identitas dan persetujuan mitra, kemudian menekan **Aktifkan**.
4. Toko membuka Dashboard > Toko, pilih barang master, input harga dan stok **yang benar**, unggah **1–5 foto produk asli** berformat JPG/PNG/WebP maksimal 4 MB tiap foto.
5. Setelah penawaran toko diverifikasi dan stok tersedia, kartu produk dapat dibuka ke halaman detail. Jika katalog awal kosong, itu benar: script seed hanya membuat master barang, **bukan penjual fiktif**.
6. Mitra pickup ajukan kemitraan dan verifikasi kendaraan serta kapasitas; admin aktifkan ketika valid.
7. Nama Ondolife, UD. SaiTio, Sinur Napinahan, dan Toko Sejahtera **tidak ditampilkan sebagai mitra aktif** tanpa persetujuan mereka.

**Checkpoint H:** minimal satu toko yang benar-benar sah dapat mengisi satu listing, sehingga klik produk dan keranjang bisa diuji.

## BAGIAN I. Siapkan Midtrans Sandbox, lalu dua Edge Functions

1. Mintalah pemilik/perwakilan usaha yang berwenang menyiapkan merchant Midtrans, mulai dari **Sandbox**. **Tidak ada uang nyata** dalam pengujian sandbox.
2. Pelajari syarat merchant khusus platform multipihak: HATOP menerima DP yang dapat menjadi hak toko dan pickup. **Jangan mengaktifkan pembayaran produksi sampai provider menyetujui alur tersebut** atau menyediakan skema marketplace yang tepat.
3. Dari Dashboard Midtrans **Sandbox**, catat **Server Key Sandbox**. Ini hanya boleh disimpan sebagai secret server. Pastikan metode QRIS tersedia untuk merchant.
4. Buka Supabase project **HATOPV3-CLOUD > Edge Functions** > **Deploy a new function > Via Editor**.
5. Buat nama fungsi **`hatop-qris`**. Buka `supabase/functions/hatop-qris/index.ts` dari ZIP, salin semua isinya ke editor dan **Deploy**.
6. Buat fungsi kedua **`hatop-qris-webhook`**, salin `supabase/functions/hatop-qris-webhook/index.ts` dan **Deploy**.
7. Pada pengaturan **kedua fungsi ini saja**, ubah **Verify JWT = OFF**. Kode `hatop-qris` secara mandiri memvalidasi token user di Supabase Auth, sedangkan webhook memvalidasi tanda tangan Midtrans. Jangan mengubah pengaturan fungsi lainnya.
8. Buka **Supabase > Edge Functions > Secrets**. Periksa environment sistem `SUPABASE_URL` dan `SUPABASE_SECRET_KEYS` (format JSON otomatis) atau fallback `SUPABASE_SERVICE_ROLE_KEY` yang dikelola Supabase. Kode paket mendukung keduanya. **Jangan menyalin key admin ke GitHub**.
9. Tambahkan secret berikut secara persis:

| Secret | Nilai awal di HATOPV3-CLOUD |
|---|---|
| `MIDTRANS_SERVER_KEY` | Server Key **SANDBOX** yang benar |
| `MIDTRANS_ENV` | `sandbox` |
| `MIDTRANS_MERCHANT_ID` | Merchant ID sesuai dashboard (opsional jika belum diberikan) |
| `HATOP_ALLOWED_ORIGIN` | `https://hatopv-3.vercel.app` atau **domain aktif sebenarnya**, tanpa `/` di akhir |
| `HATOP_QRIS_ENABLED` | `false` saat persiapan; `true` sesudah webhook Sandbox siap diuji |

10. URL penerima notifikasi pembayaran adalah (ganti PROJECT_REF ke Supabase BARU):

```text
https://PROJECT_REF.supabase.co/functions/v1/hatop-qris-webhook
```

11. Pada Dashboard Midtrans **Sandbox > Settings > Configuration**, isi **Payment Notification URL** dengan URL langkah 10, lalu simpan. Menu bisa berbeda menurut jenis merchant; gunakan pengaturan notifikasi QRIS yang berlaku untuk akunmu.
12. Setelah kedua fungsi ter-deploy, key sandbox benar, dan URL notifikasi terdaftar, ubah `HATOP_QRIS_ENABLED` menjadi **`true`** untuk pengujian SANDBOX.
13. Uji dengan pesanan HATOP sungguhan yang barang dan tokonya sudah terverifikasi, tetapi gunakan **mode pembayaran Sandbox**. Jika fungsi gagal, buka Supabase **Edge Functions > Logs** dan Midtrans **Notification History**; jangan membuat pembayaran baru berulang-ulang ketika status charge belum jelas.

**Checkpoint I:** Supabase menyediakan kedua fungsi; QRIS dapat dibuat dari website dalam Sandbox; status webhook diuji. Belum ada transfer ke bank dalam Sandbox.

## BAGIAN J. Tes operasional HATOP dari ujung ke ujung

**Uji tampilan dan role:** buka desktop dan ponsel, cek homepage pembeli/toko/pickup; login pembeli; admin menyetujui toko/pickup; katalog baru tampil dari toko terverifikasi; buka halaman produk; unggah 1–5 foto; uji rating hanya setelah pesanan selesai.

**Uji checkout banyak toko:** pilih dua listing dari dua toko yang benar-benar mengizinkan pengujian; checkout sekali. Toko A dan B harus konfirmasi stok masing-masing. Admin menetapkan harga ongkir setelah konfirmasi dan (jika relevan) pooling. Ongkir **tidak otomatis Rp400.000**. Batas biaya layanan pada sistem sekarang ditentukan oleh SQL yang terpasang; diskon/biaya lain harus sesuai kebijakan usaha.

**Uji pembayaran QRIS fleksibel:** misal produk Rp52.000 + ongkir Rp20.000 + layanan Rp20.000, total Rp92.000. Customer memilih jumlah dari **Rp10.000 (50% ongkir)** sampai **Rp92.000 (lunas)**, kemudian klik **Lanjutkan ke Pembayaran QRIS**. *QRIS dibuat oleh backend Midtrans sesuai pilihan tanpa admin membuat QR manual*. Pastikan nominal QRIS sama dengan pembayaran terpilih, dan webhook berstatus settlement mengonfirmasi otomatis. Untuk pembayaran lunas, sisa COD harus **Rp0**.

**Uji pengiriman dan pencatatan:** toko tandai barang siap, admin tetapkan pickup, pickup lakukan pengiriman, customer cek barang. Jika ada sisa COD, catat penerimaan dan konfirmasi pelanggan; jika sudah lunas, tidak ada penagihan ulang. Admin merekonsiliasi dana yang benar-benar diterima HATOP serta hak toko/pickup. **Pencatatan payout bukan transfer bank otomatis.**

**Uji kegagalan sebelum produksi:** saldo/QRIS kedaluwarsa, notifikasi webhook duplikat, nominal tidak sesuai, toko menolak stok, pesanan dibatalkan, refund, pengguna tanpa izin mengubah role, transaksi diproses dua kali, telepon offline, dan dashboard mobile.

**Checkpoint J:** tidak hanya halaman beranda yang tampak, tetapi semua role dan satu transaksi Sandbox selesai tanpa perbedaan nominal.

## BAGIAN K. HANYA setelah syarat terpenuhi: aktivasi QRIS uang nyata

1. Pengelola usaha yang sah mengurus merchant Midtrans Production dan rekening bank usaha HATOP; identitas rekening harus cocok dengan persyaratan merchant.
2. Dapatkan **persetujuan tertulis** skema marketplace (dana produk toko dan ongkir pickup melewati rekening merchant HATOP) atau gunakan produk pembayaran yang disetujui provider. Jangan menganggap merchant biasa otomatis mengizinkan penerusan dana kepada pihak lain.
3. Dokumen SOP wajib: penyerahan barang, pembatalan, pengembalian DP, ketidaksesuaian stok, refund QRIS, COD, pencairan merchant, penyaluran ke toko/pickup, perlindungan konsumen dan data pribadi.
4. Idealnya buat lingkungan/database **produksi terpisah** sebelum uang sungguhan, sehingga transaksi Sandbox tidak bercampur dengan laporan kas riil. Ini akan memerlukan konfigurasi ulang secrets, koneksi Vercel dan OAuth untuk lingkungan produksi.
5. Di lingkungan produksi yang sah, gunakan key Midtrans **Production**, `MIDTRANS_ENV=production`, domain aktif, notifikasi Production, dan aktifkan `HATOP_QRIS_ENABLED=true` setelah seluruh pemeriksaan.
6. Uji produk nyata bernilai kecil bersama pihak yang berwenang. Cocokkan nominal tagihan, webhook, ledger pesanan, serta settlement ke rekening dan pembagian dana; catat biaya gateway. Tidak ada jaminan pencairan bank terjadi seketika setelah pembayaran berhasil.
7. Jika belum disetujui merchant atau uji belum lulus, biarkan QRIS uang nyata nonaktif. Website bisa tetap diuji dengan Sandbox tetapi jangan mengaku pembayaran produksi sudah tersedia.

## BAGIAN L. Troubleshooting yang spesifik ke instalasi baru

| Gejala | Periksa | Tindakan berikutnya |
|---|---|---|
| Deploy Vercel gagal | Vercel Build Logs | Pastikan kedua environment variable Supabase BARU dan `npm run build`, root `./`, output `dist` |
| `500 FUNCTION_INVOCATION_FAILED` | Vercel Framework/Build | Gunakan Framework **Other**, jangan `Node` dan jangan menjalankan `src/cloud-app.mjs` sebagai Function |
| Domain beda dari target | Vercel Domains | Pakai domain **yang benar-benar assigned**, kemudian update OAuth Site URL dan `HATOP_ALLOWED_ORIGIN` |
| Login Google error | Google OAuth + Supabase Auth | Google callback harus domain SUPABASE + `/auth/v1/callback`; Site URL harus domain Vercel BARU |
| Daftar produk kosong | Supabase `stores`/`store_listings` | Belum ada penawaran toko sah dengan harga/stok, bukan otomatis error deploy |
| Foto tidak terunggah | Storage bucket/policies | Periksa bucket `hatop-products`, pemilik listing, mime type, dan maksimal 4 MB |
| Tombol QRIS error 503 | Edge Function Secrets | Periksa `HATOP_QRIS_ENABLED`, merchant Sandbox, Server Key, Supabase system secrets |
| QRIS dibuat, status tidak berubah | Midtrans Notification History dan Edge Logs | Pastikan callback URL webhook, signature, reference dan nominal cocok |
| Bank HATOP belum menerima dana | Midtrans Merchant Balance | Pencairan ≠ status pembayaran settlement; periksa jadwal dan rekening merchant |
| Sisa COD tidak sesuai | DB `orders`, `payments`, QRIS session | Pastikan total = QRIS yang diterima + COD; tidak mengubah order setelah QRIS terbit |

## BAGIAN M. Pembaruan setelah instalasi BARU berhasil

Setelah `HATOPV3` terhubung ke project `hatopv-3`, perubahan berikutnya tidak perlu membuat proyek lagi. Buka GitHub Desktop > repository `HATOPV3` > edit file di folder lokal > Commit > Push. Vercel otomatis redeploy ke proyek **yang sama**. Jika migrasi SQL diperlukan pada revisi mendatang, jalankan dengan pemeriksaan dan backup; push GitHub tidak otomatis menjalankan SQL.

## Daftar sumber resmi untuk pemeriksaan tampilan dashboard yang berubah

- Supabase Project dan API Keys: https://supabase.com/docs/guides/getting-started/api-keys
- Supabase Google OAuth: https://supabase.com/docs/guides/auth/social-login/auth-google
- Supabase URL Configuration: https://supabase.com/docs/guides/auth/redirect-urls
- Supabase Edge Function Dashboard: https://supabase.com/docs/guides/functions/quickstart-dashboard
- Supabase key migration: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
- Vercel import project: https://vercel.com/new/import
- Vercel build settings: https://vercel.com/docs/builds/configure-a-build
- Midtrans QRIS API: https://docs.midtrans.com/reference/qris
- Midtrans webhook: https://docs.midtrans.com/docs/https-notification-webhooks
