# HATOPV3: Instalasi Baru

**Versi ini untuk membangun proyek HATOP baru dari awal, bukan memperbarui deployment lama.**

Nama proyek baru: GitHub `HATOPV3`, Supabase `HATOPV3-CLOUD`, Vercel `hatopv-3`; target situs `https://hatopv-3.vercel.app` **jika alamat itu tersedia**.

**Baca pertama:** `PANDUAN_DARI_NOL_HATOPV3.md`. Gunakan `CHECKLIST_PASANG.md` saat mengikuti setiap tahap. Semua langkah menggunakan dashboard web + GitHub Desktop, tanpa Docker.

Isi: frontend statis Vercel, Supabase PostgreSQL/Auth/Storage/RPC, galeri dan ulasan, multi-toko, pooling, dashboard per role, QRIS dinamis Midtrans dan webhook, COD, serta pencatatan penyaluran dana mitra.

**Batasan:** Keberhasilan pengujian kode lokal bukan jaminan login Google, SQL pada akun Supabase, izin merchant, webhook production, settlement atau pembayaran bank akan berjalan tanpa konfigurasi dan pengujian pada akun sungguhan. QRIS awalnya diuji Sandbox; tidak melakukan transfer nyata. Transfer otomatis ke rekening mitra bukan fitur yang termasuk dalam paket.

Pengujian kode lokal (opsional bila Node.js terpasang): `npm test`, kemudian `npm run build` (untuk build Cloud set variabel Supabase dahulu). Laporan: `LAPORAN_PENGUJIAN_DAN_BATASAN.md`.
