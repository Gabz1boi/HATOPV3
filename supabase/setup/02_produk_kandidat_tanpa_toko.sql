-- Master data generik HATOP: bukan klaim stok/harga/kemitraan toko manapun.
-- Jalankan SETELAH migrasi inti (001) dan sebelum toko mendaftarkan produk.
-- Tidak membuat seller, listing, order, pembayaran, atau data pelanggan.
insert into public.categories(code,name) values
 ('benih','Benih & Bibit'),('pupuk','Pupuk & Pengapuran'),('alat','Alat & Perlengkapan'),
 ('pakan','Pakan Ternak'),('irigasi','Irigasi & Air'),('paket','Paket Kebutuhan')
on conflict(code) do update set name=excluded.name;

insert into public.catalog_products(id,name,category,brand,unit,description,image_url,reference_price,price_status,local_verified)
values
 ('htp-benih-kangkung','Benih Kangkung','benih',null,'bungkus','Benih kangkung untuk budidaya. Jenis, varietas, berat bersih dan tanggal kedaluwarsa mengikuti kemasan aktual dari toko.',null,null,'store_listed',true),
 ('htp-benih-bayam','Benih Bayam','benih',null,'bungkus','Benih bayam. Berat, merek, kualitas dan petunjuk tanam mengikuti barang yang benar-benar disediakan toko.',null,null,'store_listed',true),
 ('htp-polybag','Polybag Persemaian','alat',null,'paket','Polybag semai. Ukuran, ketebalan, serta jumlah per paket harus dipastikan toko pada foto/deskripsi.',null,null,'store_listed',true),
 ('htp-sarung','Sarung Tangan Kerja','alat',null,'pasang','Sarung tangan untuk kegiatan kebun. Jenis bahan dan ukuran ditetapkan penjual yang terverifikasi.',null,null,'store_listed',true),
 ('htp-rafia','Tali Rafia','alat',null,'gulung','Tali serbaguna untuk pekerjaan kebun. Panjang atau berat gulungan mengikuti spesifikasi toko.',null,null,'store_listed',true),
 ('htp-jagung','Jagung Giling Pakan','pakan',null,'kg','Jagung giling untuk pakan ternak. Kondisi, kadar air, kualitas dan berat harus dikonfirmasi penjual.',null,null,'store_listed',true),
 ('htp-pakan','Pakan Ayam','pakan',null,'kg','Pakan ayam. Merek, formulasi, jenis ternak sasaran, serta tanggal kedaluwarsa mengikuti label resmi produk.',null,null,'store_listed',true),
 ('htp-dolomit','Kapur Pertanian Dolomit','pupuk',null,'karung','Bahan pengapuran pertanian. Berat, kadar dan rekomendasi penggunaan harus mengikuti spesifikasi produsen.',null,null,'store_listed',true),
 ('htp-gembor','Gembor Penyiram Tanaman','irigasi',null,'unit','Alat penyiram tanaman. Kapasitas dan bahan sesuai produk aktual yang diunggah oleh toko.',null,null,'store_listed',true),
 ('htp-selang','Selang Air Kebun','irigasi',null,'meter','Selang untuk penyiraman. Diameter, ketebalan dan panjang mengikuti spesifikasi toko.',null,null,'store_listed',true)
on conflict(id) do nothing;
