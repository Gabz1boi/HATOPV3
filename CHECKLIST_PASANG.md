# CHECKLIST INSTALASI BARU HATOPV3
**Jangan menggunakan project apa pun yang dibuat sebelumnya.** Ikuti `PANDUAN_DARI_NOL_HATOPV3.md` dari Bagian A sampai M.

- [ ] A. ZIP `HATOPV3_INSTALASI_BARU.zip` sudah diekstrak; terlihat `package.json` dan `src/`.
- [ ] B. Supabase **baru** `HATOPV3-CLOUD` sudah dibuat; Project URL dan publishable key baru dicatat.
- [ ] C. SQL `001` → `04` → `05` → `06` → `02_produk_kandidat_tanpa_toko` sukses di database **baru**.
- [ ] D. GitHub repository **baru** `HATOPV3` dibuat dan berisi seluruh isi folder source.
- [ ] E. Vercel project **baru** `hatopv-3` mengimpor repo `HATOPV3`, Framework Other, Build `npm run build`, Output `dist`, dua VITE Supabase env baru.
- [ ] E. Domain aktual dicek pada Vercel Domains (target `https://hatopv-3.vercel.app` jika tersedia).
- [ ] F. Supabase Site URL + Google OAuth untuk project BARU memakai domain aktual, login Google sukses.
- [ ] G. Satu admin di Supabase baru ditetapkan setelah login Google.
- [ ] H. Toko/pickup nyata mendaftar, disetujui, dan katalog produk menggunakan harga/stok/foto nyata.
- [ ] I. Midtrans Sandbox diatur; dua Edge Functions dan secrets dipasang pada Supabase BARU.
- [ ] I. Midtrans Sandbox Payment Notification URL menunjuk project Supabase BARU.
- [ ] J. Uji QRIS minimal 50% ongkir hingga lunas dan COD Rp0 jika 100% dibayar sukses.
- [ ] J. Semua empat role, multi-toko, pooling, galeri, views/rating, penyaluran diuji.
- [ ] K. Hanya pengelola merchant yang memenuhi syarat mengaktifkan Production setelah provider menyetujui model marketplace dan uji selesai.

**Bila satu kotak gagal, hentikan proses di langkah itu.** Jangan mengubah pengaturan acak untuk mengejar tampilan Ready.
