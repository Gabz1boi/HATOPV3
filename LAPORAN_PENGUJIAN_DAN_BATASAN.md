# HATOPV3 — Hasil Pengujian dan Batasan Instalasi Baru
Tanggal: 21 November 2026.

## Pemeriksaan lokal yang dilakukan
- `npm test`: **38 pengujian**, mencakup perhitungan QRIS fleksibel, daftar pilihan nominal, penyaringan toko contoh, foto, routing kategori, status pembayaran, ketentuan stok, dan regresi toko baru/QRIS lunas.
- `npm run build`: build frontend statis `dist` berhasil menggunakan konfigurasi contoh Supabase yang formatnya valid. Koneksi database nyata belum diuji.
- Pemeriksaan `tsc --noEmit` untuk dua Supabase Edge Functions: berhasil.
- Pemeriksaan `node --check` untuk frontend: berhasil.
- Aset ilustrasi lokal berbentuk SVG: dicek format XML; berbeda untuk jenis produk.
- Paket ZIP: diuji integritas arsip setelah dibuat.

## Yang TIDAK boleh diklaim sudah teruji
- Migrasi SQL pada proyek Supabase sungguhan: **BELUM**. Jalankan dahulu pada proyek Supabase BARU dan kosong; catat setiap error dan hentikan saat error.
- Login Google OAuth pada domain Vercel sebenarnya: **BELUM**.
- Tampilan browser end-to-end pada website ter-deploy: **BELUM**; pengujian headless lokal tidak selesai di lingkungan ini.
- Akun merchant Midtrans dan pengaktifan QRIS Production: **BELUM**.
- Pengiriman callback Midtrans dari internet dan pencairan ke rekening bank HATOP: **BELUM**.
- Alur rekening per toko/pickup, COD dan pengembalian uang asli: **BELUM** diuji dan memerlukan persetujuan penyedia serta SOP.

## Batasan rancangan
- QRIS dibuat secara otomatis oleh layanan server setelah **harga dan ongkir final** ditetapkan dan pembeli memilih nominal lalu menekan **Lanjutkan ke Pembayaran QRIS**. Tidak ada tombol QRIS contoh yang dapat dianggap bukti bayar.
- Nilai QRIS dari minimal **50% ongkir final** sampai **100% total tagihan**. Jika sudah lunas di muka, COD Rp0.
- Perubahan status pembayaran hanya melalui **webhook yang tanda tangannya benar dan nominalnya cocok**. Dana masuk ke akun merchant dan dicairkan ke rekening terdaftar mengikuti proses Midtrans, bukan langsung pada detik yang sama.
- Pembayaran dan pembagian ke toko/pickup masih **pencatatan manual setelah pembayaran nyata terjadi**, bukan fitur transfer otomatis ke bank mitra.
- Ongkir ditetapkan admin berdasarkan biaya dan rute mitra, belum algoritme tarif jarak otomatis.
- HATOP tidak menampilkan empat toko Balige seolah-olah sudah bermitra. Toko asli harus didaftarkan dan diverifikasi, produknya harus diberi harga/stok/foto aktual.
- Foto kategori adalah ilustrasi orisinal yang dibuat untuk aplikasi; bukan foto kemasan yang terbukti berasal dari toko.
- Panduan HATOPV3 ini dibuat untuk project GitHub, Supabase, dan Vercel BARU. Tidak mengubah proyek lain. Ini merupakan langkah penggunaan/konfigurasi teknis. Sebelum dijual dan dipakai untuk uang nyata, perlukan juga uji keamanan, ketentuan hukum, perjanjian merchant, dan dokumen kebijakan layanan yang disetujui pengelola.

**Tidak ada jaminan nol error.** File dipisahkan antara kode siap build dan konfigurasi eksternal yang wajib diuji sebelum produksi.
