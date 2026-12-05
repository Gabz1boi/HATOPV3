import { formatRupiah } from './domain.mjs';
import { poolingCandidates } from './cloud-domain.mjs';
import { productPhotos, reviewSummary, openPhotoSlots } from './cloud-product.mjs';
import { publicListing, trustedQrisUrl, paymentChoices } from './cloud-payment.mjs';
import { illustrativePhoto } from './product-images.mjs';
import { listingDetails } from './listing-fields.mjs';
import { configured, getSession, handleGoogleReturn, startGoogleLogin, logout, loadTable, action, getIdentity, apiFetch, uploadListingPhoto, deleteListingPhoto } from './cloud-auth.mjs';

const app = document.getElementById('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rup = v => formatRupiah(Number(v || 0));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DAY = 86400000;
const nextDay = n => { const d = new Date(Date.now() + n * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Kanal bantuan aktif & target waktu respons admin (dapat diubah langsung di sini atau via HATOP_CONFIG.supportWhatsapp)
const SUPPORT_CONFIG = {
  whatsapp: () => String(globalThis.HATOP_CONFIG?.supportWhatsapp || '6281200000000').replace(/[^\d]/g, ''),
  whatsappDisplay: () => globalThis.HATOP_CONFIG?.supportWhatsappDisplay || '+62 812-0000-0000 (Admin HATOP)',
  hours: 'Senin – Sabtu, 08:00 – 18:00 WIB',
  area: 'Balige · Laguboti · Silaen, Kab. Toba',
  slaChat: '≤ 15 Menit',
  slaShipping: '≤ 30 Menit',
  slaPartner: '≤ 1×24 Jam',
};

const CART = 'hatop_cloud_cart_v1';
const STATUS_SEEN_KEY = 'hatop_status_seen_v1';
const getCart = () => { try { return JSON.parse(localStorage.getItem(CART) || '[]'); } catch { return []; } };
const getSeenStatus = () => { try { return JSON.parse(localStorage.getItem(STATUS_SEEN_KEY) || '{}'); } catch { return {}; } };
const saveSeenStatus = map => { try { localStorage.setItem(STATUS_SEEN_KEY, JSON.stringify(map)); } catch {} };

let cart = getCart();
let role = 'farmer';
let me = null;
let roles = [];
let data = {};
let busy = false;
let error = '';
let search = '';
let category = 'all';
let orderFilter = 'all';
let orderSearch = '';
let lastSync = 0;
let activePhoto = 0;
let editingListingId = null;
let statusNotifs = [];

const state = () => ({ logged: !!me, admin: roles.includes('admin'), store: roles.includes('store'), driver: roles.includes('driver') });
const route = () => location.hash.replace(/^#/, '').split('?')[0] || '/catalog';
const hashParams = () => new URLSearchParams(location.hash.split('?')[1] || '');
const name = () => me?.full_name || me?.email?.split('@')[0] || 'Pengguna';
const initials = () => name().trim().split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase() || '').join('') || 'H';
const saveCart = () => localStorage.setItem(CART, JSON.stringify(cart));
function toast(msg, kind = 'ok') {
  const el = document.getElementById('cloud-toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'cloud-toast ' + kind;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 5000);
}

const records = k => data[k] || [];
const itemBy = (k, id) => records(k).find(x => x.id === id);
const listingProducts = () => records('store_listings').filter(x => x.active).map(l => ({ ...l, product: itemBy('catalog_products', l.catalog_id), store: itemBy('stores', l.store_id) })).filter(publicListing);
const detailsFor = l => listingDetails(l, l.product || itemBy('catalog_products', l.catalog_id) || {});
const orderSO = o => records('store_orders').filter(x => x.order_id === o.id);
const orderItems = so => records('order_items').filter(x => x.store_order_id === so.id);
const orderPayments = o => records('payments').filter(x => x.order_id === o.id);
const myDriver = () => records('drivers').find(x => x.owner_id === me?.id);
const myStore = () => records('stores').find(x => x.owner_id === me?.id && x.approved && !x.demo);
const shopName=id=>{const s=itemBy('stores',id);return s&&!s.demo&&!/\bdemo\b/i.test(s.name)?s.name:'Toko tidak aktif';};
const photoURL = path => `${globalThis.HATOP_CONFIG.url}/storage/v1/object/public/hatop-products/${String(path).split('/').map(encodeURIComponent).join('/')}`;
const photosFor = l => { const p = l.product || itemBy('catalog_products', l.catalog_id) || {}; const rows = records('listing_images').filter(x => x.listing_id === l.id).map(x => ({ ...x, image_url: photoURL(x.image_path) })); return productPhotos(l, { ...p, image_url: p.image_url || illustrativePhoto(p) }, rows); };
const ratingFor = l => reviewSummary(l.id, records('product_reviews'));

const stages = {
  awaiting_stores: 'Menunggu konfirmasi toko',
  ready_for_quote: 'Menunggu rincian ongkir',
  awaiting_dp: 'Menunggu pembayaran QRIS',
  dp_submitted: 'Menunggu verifikasi pembayaran',
  dp_verified: 'DP terkonfirmasi otomatis',
  delivery: 'Dalam proses pengantaran',
  inspection: 'Pemeriksaan barang',
  cod_pending: 'Menunggu pencatatan COD',
  cod_recorded: 'COD dicatat, konfirmasi penerimaan',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const statusGuide = {
  awaiting_stores: { tone: 'info', step: 0, title: 'Menunggu Toko Memastikan Stok', desc: 'Toko mitra sedang memeriksa ketersediaan barang Anda. Setelah disetujui, admin menetapkan ongkir final.' },
  ready_for_quote: { tone: 'info', step: 1, title: 'Admin Sedang Menyiapkan Ongkir Final', desc: `Stok toko sudah siap. Admin menetapkan ongkir (atau pooling hemat) dengan target ${SUPPORT_CONFIG.slaShipping}.` },
  awaiting_dp: { tone: 'action', step: 1, title: 'Tindakan Anda: Bayar DP via QRIS', desc: 'Pilih nominal pembayaran awal (minimal 50% ongkir hingga lunas) lalu scan QRIS di bawah ini agar pickup segera dijadwalkan.' },
  dp_submitted: { tone: 'info', step: 1, title: 'Memverifikasi Pembayaran Anda', desc: 'Sistem menunggu konfirmasi otomatis dari penyedia pembayaran QRIS.' },
  dp_verified: { tone: 'info', step: 2, title: 'DP Diterima — Menjadwalkan Mitra Pickup', desc: 'Pembayaran awal terkonfirmasi. Admin sedang menugaskan mitra pickup untuk menjemput barang di toko.' },
  delivery: { tone: 'info', step: 2, title: 'Barang Sedang Diantar ke Lokasi Anda', desc: 'Mitra pickup dalam perjalanan menuju alamat pengantaran. Pastikan nomor kontak/penerima siap.' },
  inspection: { tone: 'action', step: 3, title: 'Tindakan Anda: Periksa Barang Saat Tiba', desc: 'Periksa kesesuaian jumlah & kondisi barang bersama mitra pickup, lalu klik tombol konfirmasi pemeriksaan.' },
  cod_pending: { tone: 'info', step: 3, title: 'Menunggu Pencatatan Pelunasan COD', desc: 'Selesaikan sisa pembayaran COD kepada mitra pickup agar mitra dapat mencatat penerimaan.' },
  cod_recorded: { tone: 'action', step: 3, title: 'Tindakan Anda: Konfirmasi Pesanan Diterima', desc: 'Mitra pickup sudah mencatat pelunasan. Klik "Konfirmasi Diterima & COD" untuk menyelesaikan pesanan.' },
  completed: { tone: 'success', step: 4, title: 'Pesanan Selesai', desc: 'Terima kasih telah berbelanja di HATOP! Anda dapat memberi ulasan pada halaman detail produk.' },
  cancelled: { tone: 'danger', step: -1, title: 'Pesanan Dibatalkan', desc: 'Pesanan ini telah dibatalkan. Anda dapat memesan ulang produk lain melalui katalog atau hubungi admin.' },
};

const statusTone = s => {
  if (s === 'cancelled') return 'red';
  if (['awaiting_dp', 'inspection', 'cod_recorded'].includes(s)) return 'gold';
  if (s === 'completed') return 'green';
  if (['delivery', 'dp_verified'].includes(s)) return 'blue';
  return 'gray';
};

const needsBuyerAction = o => ['awaiting_dp', 'inspection', 'cod_recorded'].includes(o.status);

const ICONS = {
  home: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>',
  grid: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  cart: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2.5 3h3l2.2 11.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 7H6.2"/></svg>',
  box: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>',
  help: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>',
  search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  bell: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>',
  store: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.4-4.4A2 2 0 0 1 7.8 2h8.4a2 2 0 0 1 1.4.6L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 7h20v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z"/></svg>',
};

const waLink = text => `https://wa.me/${SUPPORT_CONFIG.whatsapp()}?text=${encodeURIComponent(text)}`;
const formatSyncTime = () => {
  if (!lastSync) return 'Baru saja';
  const d = new Date(lastSync);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const badge = (text, tone = 'green') => `<span class="cloud-pill ${tone}">${esc(text)}</span>`;
const btn = (act, label, props = '') => `<button class="btn btn-primary" data-act="${act}" ${props}>${label}</button>`;

const detail = o => `<div class="cloud-order-items">${orderSO(o).map(so => `<div class="cloud-order-store"><div><b>${esc(shopName(so.store_id))}</b> ${badge(so.status, so.status === 'rejected' ? 'red' : so.status === 'ready' ? 'green' : 'gray')}</div>${orderItems(so).map(i => `<small>${esc(i.name_snapshot)} · ${i.qty} × ${rup(i.unit_price)}</small>`).join('')}</div>`).join('')}</div>`;

const orderPrice = o => `<div class="cloud-prices"><span>Produk <b>${rup(o.subtotal)}</b></span><span>Ongkir ${['awaiting_stores', 'ready_for_quote'].includes(o.status) ? '(estimasi)' : ''} <b>${['awaiting_stores', 'ready_for_quote'].includes(o.status) ? 'Setelah konfirmasi toko' : rup(o.shipping)}</b></span><span>Biaya layanan <b>${rup(o.service_fee)}</b></span><span>Total ${['awaiting_stores', 'ready_for_quote'].includes(o.status) ? 'sementara' : ''} <b>${rup(o.total)}</b></span><span>DP awal QRIS <b>${rup(o.dp)}</b></span><span>Sisa COD <b>${rup(o.cod)}</b></span></div>`;

function orderStepper(o) {
  if (o.status === 'cancelled') return '';
  const stepIdx = statusGuide[o.status]?.step ?? 0;
  const labels = ['Konfirmasi Toko', 'Ongkir & QRIS', 'Diantar Pickup', 'Periksa & COD', 'Selesai'];
  return `<div class="hatop-order-stepper" aria-label="Progres status pesanan">${labels.map((label, idx) => {
    const cls = idx < stepIdx ? 'done' : idx === stepIdx ? 'current' : '';
    return `<div class="hatop-step-node ${cls}"><div class="hatop-step-dot">${idx < stepIdx ? '✓' : idx + 1}</div><span>${label}</span></div>`;
  }).join('')}</div>`;
}

function journeyBar(activeStep) {
  const steps = ['1. Pilih di Keranjang', '2. Isi Alamat & Pesan', '3. Bayar & Pantau Status'];
  return `<div class="hatop-journey-bar" aria-label="Alur pemesanan">${steps.map((label, i) => {
    const cls = i < activeStep ? 'done' : i === activeStep ? 'active' : '';
    return `${i > 0 ? '<span class="hatop-journey-sep"></span>' : ''}<span class="hatop-journey-step ${cls}"><i>${i < activeStep ? '✓' : i + 1}</i>${label}</span>`;
  }).join('')}</div>`;
}

function myOrdersList() {
  if (!me) return [];
  return records('orders').filter(o => o.customer_id === me.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

function detectStatusChanges() {
  if (!me) return;
  const orders = myOrdersList();
  if (!orders.length) return;
  const seen = getSeenStatus();
  const isFirstInit = Object.keys(seen).length === 0;
  let changed = false;
  for (const o of orders) {
    const prev = seen[o.id];
    if (prev && prev !== o.status) {
      const label = stages[o.status] || o.status;
      statusNotifs.unshift({ id: o.id, code: o.code, from: stages[prev] || prev, to: label, at: formatSyncTime() });
      statusNotifs = statusNotifs.slice(0, 6);
      toast(`Status pesanan ${o.code} diperbarui: ${label}`);
      changed = true;
    }
    if (prev !== o.status) {
      seen[o.id] = o.status;
      changed = true;
    }
  }
  if (changed || isFirstInit) saveSeenStatus(seen);
}

function top() {
  const logged = !!me;
  const v = route();
  const cartQty = cart.reduce((a, b) => a + b.qty, 0);
  const activeOrders = myOrdersList().filter(o => !['completed', 'cancelled'].includes(o.status)).length;
  const actionCount = myOrdersList().filter(needsBuyerAction).length;
  const is = paths => paths.includes(v) ? 'active' : '';
  return `<div class="top-strip"><div class="container top-strip-inner"><span class="top-strip-area">📍 ${esc(SUPPORT_CONFIG.area)}</span><span>Jam Admin: ${esc(SUPPORT_CONFIG.hours)}</span><a class="top-strip-sla" href="#/help">⚡ Target Respons Admin: <strong>${esc(SUPPORT_CONFIG.slaChat)}</strong></a></div></div>
  <header class="site-header"><div class="container header-main">
    <a class="brand" href="#/catalog"><img class="brand-logo" src="/hatop-logo.jpeg" alt="Logo HATOP"><span class="brand-copy"><b>HATOP</b><small>Hub Antar Toko & Ojek Pickup</small></span></a>
    <nav class="cloud-head-nav" aria-label="Navigasi utama">
      <a class="${is(['/catalog', '/products'])}" href="#/catalog">${ICONS.home} Beranda & Katalog</a>
      <a class="${is(['/orders'])}" href="#/orders">${ICONS.box} Cek Status ${activeOrders ? `<span class="nav-badge ${actionCount || statusNotifs.length ? 'gold pulse' : ''}">${activeOrders}</span>` : ''}</a>
      <a class="${is(['/cart', '/checkout'])}" href="#/cart">${ICONS.cart} Keranjang ${cartQty ? `<span class="nav-badge">${cartQty}</span>` : ''}</a>
      <a class="${is(['/help'])}" href="#/help">${ICONS.help} Bantuan</a>
      <a class="${is(['/join'])}" href="#/join">${ICONS.store} Jadi Mitra</a>
      ${logged ? `<a class="${is(['/dashboard'])}" href="#/dashboard">Dashboard</a>` : ''}
    </nav>
    <div class="cloud-user">${logged
      ? `<a class="cloud-user-chip" href="#/dashboard" title="Buka Dashboard"><span class="user-avatar">${esc(initials())}</span><span class="cloud-namelabel">${esc(name())}</span></a><button class="btn btn-outline btn-sm" data-act="logout">Keluar</button>`
      : `<button class="btn btn-primary btn-sm" data-act="login">Masuk Google</button>`}
    </div>
  </div></header>`;
}

function mobileBottomNav() {
  const v = route();
  const cartQty = cart.reduce((a, b) => a + b.qty, 0);
  const activeOrders = myOrdersList().filter(o => !['completed', 'cancelled'].includes(o.status)).length;
  const is = paths => paths.includes(v) ? 'active' : '';
  return `<nav class="hatop-mobile-nav" aria-label="Navigasi ponsel">
    <a class="${is(['/catalog'])}" href="#/catalog">${ICONS.home}<span>Beranda</span></a>
    <a class="${is(['/products'])}" href="#/products">${ICONS.grid}<span>Katalog</span></a>
    <a class="${is(['/orders'])}" href="#/orders">${ICONS.box}<span>Status</span>${activeOrders || statusNotifs.length ? `<span class="mobile-badge">${activeOrders || statusNotifs.length}</span>` : ''}</a>
    <a class="${is(['/cart', '/checkout'])}" href="#/cart">${ICONS.cart}<span>Keranjang</span>${cartQty ? `<span class="mobile-badge">${cartQty}</span>` : ''}</a>
    <a class="${is(['/help'])}" href="#/help">${ICONS.help}<span>Bantuan</span></a>
  </nav>`;
}

function notifBanner() {
  if (!statusNotifs.length) return '';
  const latest = statusNotifs[0];
  return `<div class="hatop-notif-banner" role="status">
    <div class="hatop-notif-banner-copy">
      <div class="hatop-notif-dot">${ICONS.bell}</div>
      <div>
        <b>Pembaruan Status Pesanan (${statusNotifs.length})</b>
        <small>Pesanan <b>${esc(latest.code)}</b> berubah menjadi <b>${esc(latest.to)}</b> (${esc(latest.at)})</small>
      </div>
    </div>
    <div class="hatop-notif-actions">
      <a class="btn btn-primary btn-sm" href="#/orders">Lihat Status</a>
      <button class="btn btn-outline btn-sm" data-act="clear_notifs">Tandai Dibaca</button>
    </div>
  </div>`;
}

function shell(body) {
  const v = route();
  app.innerHTML = `${top()}
  <main class="cloud-main container">
    ${error ? `<div class="cloud-alert"><span>${esc(error)}</span><button data-act="dismiss">Tutup</button></div>` : ''}
    ${notifBanner()}
    ${body}
  </main>
  <footer class="hatop-footer">
    <div class="container">
      <div class="hatop-footer-grid">
        <div>
          <b class="footer-brand-name">HATOP</b>
          <p>Hub Antar Toko & Ojek Pickup untuk wilayah Balige, Laguboti, dan Silaen. Belanja mudah, status transparan, respons cepat.</p>
        </div>
        <div>
          <h4>Belanja & Status</h4>
          <div class="hatop-footer-links">
            <a href="#/catalog">Beranda & Katalog</a>
            <a href="#/cart">Keranjang Belanja</a>
            <a href="#/orders">Cek Status Pesanan</a>
            <a href="#/dashboard">Dashboard Akun</a>
          </div>
        </div>
        <div>
          <h4>Kemitraan</h4>
          <div class="hatop-footer-links">
            <a href="#/join">Gabung Mitra Toko</a>
            <a href="#/join">Gabung Mitra Pickup</a>
            <a href="#/help">Pertanyaan Umum (FAQ)</a>
          </div>
        </div>
        <div>
          <h4>Bantuan Cepat</h4>
          <div class="hatop-footer-links">
            <a href="#/help">Pusat Bantuan & Template Chat</a>
            <a href="${waLink('Halo Admin HATOP, saya butuh bantuan mengenai layanan HATOP.')}" target="_blank" rel="noopener noreferrer">WhatsApp Admin (${esc(SUPPORT_CONFIG.slaChat)})</a>
            <small>${esc(SUPPORT_CONFIG.hours)}</small>
          </div>
        </div>
      </div>
      <div class="hatop-footer-bottom">
        <span>© ${new Date().getFullYear()} HATOP · ${esc(SUPPORT_CONFIG.area)}</span>
        <span>Target Respons Admin: ${esc(SUPPORT_CONFIG.slaChat)}</span>
      </div>
    </div>
  </footer>
  ${v !== '/help' ? `<a class="hatop-help-fab" href="#/help" aria-label="Pusat Bantuan Cepat">${ICONS.help} <span>Butuh Bantuan?</span></a>` : ''}
  ${mobileBottomNav()}
  <div id="cloud-toast" class="cloud-toast" hidden></div>`;
}

function catalog() {
  const allItems = listingProducts();
  const items = allItems
    .filter(x => !search || [x.product.name, x.store.name, detailsFor(x).description, detailsFor(x).brand, detailsFor(x).packageSize].join(' ').toLowerCase().includes(search.toLowerCase()))
    .filter(x => category === 'all' || x.product.category === category);
  const myOrders = myOrdersList();
  const activeOrders = myOrders.filter(o => !['completed', 'cancelled'].includes(o.status));
  const latestActive = activeOrders[0] || myOrders[0];

  return `<section class="cloud-hero hatop-hero">
    <div>
      <span class="eyebrow">MARKETPLACE & KEMITRAAN TOBA</span>
      <h1>Belanja mudah. <em>Usaha bertumbuh.</em> Pengiriman lebih terarah.</h1>
      <p>Temukan kebutuhan pertanian dari toko mitra terverifikasi di Toba, pesan dalam satu keranjang, dan pantau status pengantaran secara langsung.</p>
      <form id="hatop-hero-search-form" class="hatop-hero-search">
        ${ICONS.search}
        <input id="hatop-hero-search-input" type="search" placeholder="Cari benih, pupuk dolomit, pakan, alat..." value="${esc(search)}" aria-label="Cari produk di HATOP">
        <button type="submit" class="btn btn-primary btn-sm">Cari Produk</button>
      </form>
      <div class="hatop-hero-actions">
        <a class="btn btn-primary" href="#/products">Jelajahi Katalog</a>
        <a class="btn btn-outline" href="#/orders">Cek Status Pesanan</a>
        <a class="btn btn-soft" href="#/join">Daftar Jadi Mitra</a>
      </div>
      <div class="hatop-hero-pills">
        <span>✓ Belanja lintas toko</span>
        <span>✓ Pantau status real-time</span>
        <span>✓ Admin respons ${esc(SUPPORT_CONFIG.slaChat)}</span>
      </div>
    </div>
    <div class="hatop-hero-flow-card">
      <div class="hatop-flow-card-head">
        <span>ALUR BELANJA MUDAH</span>
        <b>3 Langkah</b>
      </div>
      <div class="hatop-flow-mini-steps">
        <div class="hatop-flow-mini-step">
          <span class="hatop-flow-num">1</span>
          <div><strong>Cari Produk</strong><small>Ketik nama barang atau pilih kategori dari toko mitra Toba.</small></div>
        </div>
        <div class="hatop-flow-mini-step">
          <span class="hatop-flow-num">2</span>
          <div><strong>Pilih & Masuk Keranjang</strong><small>Bandingkan harga, cek stok, lalu gabungkan dari beberapa toko.</small></div>
        </div>
        <div class="hatop-flow-mini-step">
          <span class="hatop-flow-num">3</span>
          <div><strong>Pesan & Pantau Status</strong><small>Isi alamat pengantaran, bayar DP QRIS, dan pantau sampai tiba.</small></div>
        </div>
      </div>
      <div class="hatop-flow-card-foot">
        <span>Butuh bantuan cepat?</span>
        <a href="#/help">Buka Pusat Bantuan →</a>
      </div>
    </div>
  </section>

  <section class="hatop-status-strip">
    <div class="hatop-status-strip-left">
      <div class="hatop-status-icon">${ICONS.box}</div>
      <div>
        ${me && latestActive
          ? `<b>Status Pesanan Terbaru: ${esc(latestActive.code)} — ${esc(stages[latestActive.status] || latestActive.status)}</b>
             <small>${activeOrders.length} pesanan aktif sedang diproses · ${esc(statusGuide[latestActive.status]?.title || 'Pantau perkembangan di halaman Pesanan')}</small>`
          : `<b>Sudah Pernah Memesan? Cek Status Pesanan Anda di Sini</b>
             <small>Lihat progres konfirmasi toko, jadwal ongkir & QRIS, hingga posisi pengantaran mitra pickup.</small>`}
      </div>
    </div>
    <div class="hatop-status-strip-right">
      <a class="btn btn-primary btn-sm" href="#/orders">Cek Status Pesanan</a>
      <a class="btn btn-outline btn-sm" href="#/help">Tanya Admin (${esc(SUPPORT_CONFIG.slaChat)})</a>
    </div>
  </section>

  <section class="hatop-roles">
    <article class="hatop-role-card"><div class="hatop-role-icon">🛒</div><h3>Belanja Produk</h3><p>Cari perlengkapan pertanian dari toko mitra terverifikasi dan pantau status pesanan dengan jelas.</p><a href="#/products">Mulai belanja →</a></article>
    <article class="hatop-role-card"><div class="hatop-role-icon">🏬</div><h3>Jadi Mitra Toko</h3><p>Tampilkan katalog, kelola harga dan stok, serta terima pesanan pelanggan dari satu dashboard.</p><button data-act="join_role" data-role="apply_store">Daftarkan toko →</button></article>
    <article class="hatop-role-card"><div class="hatop-role-icon">🚚</div><h3>Jadi Mitra Pickup</h3><p>Dapatkan akses penugasan pengantaran dan laporkan progres pengiriman secara terstruktur.</p><button data-act="join_role" data-role="apply_driver">Gabung pickup →</button></article>
  </section>

  <section class="hatop-discovery">
    <div class="hatop-section-head">
      <div>
        <span class="eyebrow">LANGKAH 1 · CARI KATEGORI</span>
        <h2>Jelajahi Kategori Kebutuhan</h2>
        <p>Pilih kategori untuk langsung menyaring produk dari toko mitra terverifikasi.</p>
      </div>
    </div>
    <div class="hatop-discovery-grid">${[
      { label: 'Bibit & Benih', name: 'Benih tanaman', category: 'benih' },
      { label: 'Perlengkapan Semai', name: 'Polybag bibit', category: 'alat' },
      { label: 'Pakan Ternak', name: 'Pakan ayam', category: 'pakan' },
      { label: 'Jagung Pakan', name: 'Jagung giling', category: 'pakan' },
      { label: 'Dolomit', name: 'Kapur dolomit', category: 'pupuk' },
      { label: 'Alat Kerja', name: 'Sarung tangan', category: 'alat' },
    ].map(c => `<a class="hatop-discovery-card" href="#/products?category=${encodeURIComponent(c.category)}"><img src="${esc(illustrativePhoto({ name: c.name }))}" alt="Ilustrasi ${esc(c.label)}" loading="lazy" onerror="this.src='/product-assets/benih.svg'"><strong>${esc(c.label)}</strong><small>Lihat produk →</small></a>`).join('')}</div>
  </section>

  <div id="products" class="cloud-heading">
    <div>
      <span class="eyebrow">LANGKAH 2 · PILIH PRODUK</span>
      <h2>Katalog HATOP</h2>
      <p>Menampilkan <b>${items.length}</b> dari ${allItems.length} produk tersedia di toko mitra</p>
    </div>
    <div class="cloud-filters">
      <input id="cloud-search" type="search" placeholder="Cari benih, pupuk, alat, toko..." value="${esc(search)}">
      <select id="cloud-category" aria-label="Pilih kategori produk">
        <option value="all">Semua kategori</option>
        ${records('categories').map(c => `<option value="${esc(c.code)}" ${category === c.code ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      ${search || category !== 'all' ? `<button class="btn btn-outline btn-sm" data-act="reset_filter">Reset Filter</button>` : ''}
    </div>
  </div>

  <div class="hatop-chip-row" role="tablist" aria-label="Filter cepat kategori">
    <button class="hatop-chip ${category === 'all' ? 'active' : ''}" data-act="pick_cat" data-cat="all">Semua (${allItems.length})</button>
    ${records('categories').map(c => `<button class="hatop-chip ${category === c.code ? 'active' : ''}" data-act="pick_cat" data-cat="${esc(c.code)}">${esc(c.name)}</button>`).join('')}
  </div>

  <div class="cloud-products">${items.map(l => {
    const photos = photosFor(l);
    const ratings = ratingFor(l);
    const info = detailsFor(l);
    return `<article class="cloud-product">
      <a class="cloud-product-photo" href="#/product/${encodeURIComponent(l.id)}">
        <img src="${esc(photos[0] || '/hatop-logo.jpeg')}" onerror="this.src='/hatop-logo.jpeg'" alt="${esc(l.product.name)}" loading="lazy"/>
        <span class="hatop-stock-badge ${l.stock < 1 ? 'out' : ''}">${l.stock > 0 ? `Stok: ${l.stock}` : 'Stok habis'}</span>
      </a>
      <div class="cloud-product-body">
        <span class="hatop-store-tag">🏬 ${esc(l.store.name)}</span>
        <h3><a href="#/product/${encodeURIComponent(l.id)}">${esc(l.product.name)}</a></h3>
        <small>${esc(info.unit)}${info.packageSize ? ' · ' + esc(info.packageSize) : ''}</small>
        <small class="hatop-rating">${ratings.count ? `★ ${ratings.average} (${ratings.count} ulasan)` : 'Belum ada ulasan'}</small>
        <strong>${rup(l.demo_price)}</strong>
        <div class="hatop-product-actions">
          <a class="btn btn-outline btn-sm" href="#/product/${encodeURIComponent(l.id)}">Detail</a>
          <button class="btn btn-primary btn-sm" data-act="add" data-id="${l.id}" ${l.stock < 1 ? 'disabled' : ''}>+ Keranjang</button>
        </div>
      </div>
    </article>`;
  }).join('') || `<div class="cloud-card" style="grid-column:1/-1"><h3>Belum ada produk yang sesuai.</h3><p>Coba kata kunci lain, pilih kategori lain, atau reset filter pencarian.</p>${search || category !== 'all' ? `<button class="btn btn-primary btn-sm" data-act="reset_filter">Tampilkan Semua Produk</button>` : ''}</div>`}</div>`;
}

function joinView() {
  return `<section class="hatop-page-intro">
    <span class="eyebrow">KEMITRAAN HATOP</span>
    <h1>Lebih dari sekadar tempat belanja.</h1>
    <p>HATOP menyediakan ruang bagi pemilik toko dan mitra pengiriman untuk melayani pelanggan di wilayah Toba dengan alur pesanan yang jelas.</p>
  </section>
  <div class="hatop-join-grid">
    <article class="cloud-card"><div class="hatop-role-icon">🛒</div><h2>Pembeli</h2><p>Belanja dari toko terdaftar, pantau status pesanan secara jelas, dan dapatkan pengiriman ke lokasi tujuan.</p><a class="btn btn-primary" href="#/catalog">Cari produk</a></article>
    <article class="cloud-card"><div class="hatop-role-icon">🏬</div><h2>Mitra Toko</h2><p>Kelola katalog, harga, stok, foto produk, dan permintaan pesanan langsung dari dashboard toko.</p><button class="btn btn-primary" data-act="join_role" data-role="apply_store">Ajukan Kemitraan Toko</button></article>
    <article class="cloud-card"><div class="hatop-role-icon">🚚</div><h2>Mitra Pickup</h2><p>Terima tugas dari admin atau ambil tugas terbuka, lalu laporkan tahapan pengiriman secara transparan.</p><button class="btn btn-primary" data-act="join_role" data-role="apply_driver">Ajukan Kemitraan Pickup</button></article>
  </div>
  <section class="cloud-card hatop-join-steps">
    <h2>Cara Bergabung (Verifikasi Target ${esc(SUPPORT_CONFIG.slaPartner)})</h2>
    <div><span>1. Masuk dengan akun Google</span><span>2. Lengkapi form pengajuan mitra</span><span>3. Admin verifikasi (${esc(SUPPORT_CONFIG.slaPartner)})</span><span>4. Mulai kelola aktivitas mitra</span></div>
  </section>`;
}

function productDetailView(id) {
  const l = listingProducts().find(x => x.id === id);
  if (!l) return `<section class="cloud-card"><h2>Produk tidak tersedia</h2><p>Produk mungkin sudah nonaktif atau stok sedang kosong.</p><a href="#/catalog" class="btn btn-primary">Kembali ke Katalog</a></section>`;
  const photos = photosFor(l);
  const info = detailsFor(l);
  const display = photos.length ? photos : ['/hatop-logo.jpeg'];
  activePhoto = Math.max(0, Math.min(activePhoto, display.length - 1));
  const r = ratingFor(l);
  const views = records('product_view_counts').find(v => v.listing_id === l.id)?.view_count || 0;
  const reviews = records('product_reviews').filter(x => x.listing_id === l.id).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const done = records('orders').filter(o => o.customer_id === me?.id && o.status === 'completed').map(o => o.id);
  const eligible = records('order_items').find(i => i.listing_id === l.id && done.includes(itemBy('store_orders', i.store_order_id)?.order_id) && !reviews.some(v => v.order_item_id === i.id));
  const askProductMsg = `Halo Admin HATOP, saya ingin bertanya tentang produk "${l.product.name}" dari ${l.store.name} (${rup(l.demo_price)}).`;

  return `<div class="hatop-breadcrumb"><a href="#/catalog">Katalog</a> <span>/</span> <span>${esc(l.product.category)}</span> <span>/</span> <b>${esc(l.product.name)}</b></div>
  <section class="hatop-detail-layout">
    <div class="hatop-gallery">
      <div class="hatop-detail-main-photo"><img src="${esc(display[activePhoto])}" alt="${esc(l.product.name)}" onerror="this.src='/hatop-logo.jpeg'"></div>
      <div class="hatop-thumbs">${display.map((src, i) => `<button type="button" data-act="select_photo" data-index="${i}" class="${activePhoto === i ? 'selected' : ''}"><img src="${esc(src)}" alt="Foto ${i + 1}" onerror="this.src='/hatop-logo.jpeg'"></button>`).join('')}</div>
    </div>
    <div class="hatop-detail-info">
      <span class="eyebrow">${esc(l.product.category)}</span>
      <h1>${esc(l.product.name)}</h1>
      <div class="hatop-detail-meta">
        <span>${r.count ? `★ ${r.average} (${r.count} ulasan)` : 'Belum ada penilaian'}</span>
        <span>🏬 ${esc(l.store.name)}</span>
        <span>👁 ${views} kunjungan</span>
      </div>
      <strong class="hatop-detail-price">${rup(l.demo_price)}</strong>
      <div class="hatop-detail-list">
        <div><span>Merek</span><b>${esc(info.brand || 'Tidak disebutkan')}</b></div>
        ${info.packageSize ? `<div><span>Ukuran kemasan</span><b>${esc(info.packageSize)}</b></div>` : ''}
        <div><span>Satuan</span><b>${esc(info.unit)}</b></div>
        <div><span>Stok tersedia</span><b>${l.stock > 0 ? `${l.stock} tersedia` : 'Habis'}</b></div>
        <div><span>Toko mitra</span><b>${esc(l.store.name)}</b></div>
      </div>
      <div class="hatop-detail-buttons">
        <button class="btn btn-primary btn-lg" data-act="add" data-id="${l.id}" ${l.stock < 1 ? 'disabled' : ''}>+ Tambah ke Keranjang</button>
        <a class="btn btn-outline btn-lg" href="#/cart">Lihat Keranjang</a>
        <a class="btn btn-soft btn-lg" href="${waLink(askProductMsg)}" target="_blank" rel="noopener noreferrer">Tanya Admin</a>
      </div>
    </div>
  </section>
  <section class="cloud-card hatop-detail-section">
    <h2>Deskripsi Produk</h2>
    ${!records('listing_images').some(x => x.listing_id === l.id) ? '<small style="display:block;color:var(--muted);margin-bottom:8px">Foto kategori ilustratif, foto aktual mengikuti unggahan toko.</small>' : ''}
    <p class="hatop-description">${esc(info.description || 'Informasi detail produk akan dilengkapi oleh mitra toko.')}</p>
  </section>
  <section class="cloud-card hatop-detail-section">
    <h2>Ulasan Pembeli</h2>
    ${reviews.length ? reviews.map(v => `<div class="hatop-review"><strong>${'★'.repeat(v.rating)}${'☆'.repeat(5 - v.rating)}</strong><p>${esc(v.comment || 'Penilaian tanpa komentar.')}</p><small>Ulasan dari transaksi yang telah selesai</small></div>`).join('') : '<p>Belum ada ulasan untuk produk ini.</p>'}
    ${eligible ? `<form id="cloud-review" class="hatop-review-form"><input type="hidden" name="listing_id" value="${l.id}"><input type="hidden" name="order_item_id" value="${eligible.id}"><label>Penilaian Anda<select name="rating" required>${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n} bintang</option>`).join('')}</select></label><label>Komentar (opsional)<textarea name="comment" maxlength="500" placeholder="Ceritakan pengalaman dengan produk ini"></textarea></label><button class="btn btn-primary" type="submit">Kirim Ulasan</button></form>` : ''}
  </section>`;
}

function cartView() {
  const subtotal = cart.reduce((n, c) => n + (itemBy('store_listings', c.id)?.demo_price || 0) * c.qty, 0);
  const storeCount = new Set(cart.map(c => itemBy('store_listings', c.id)?.store_id).filter(Boolean)).size;
  return `${journeyBar(0)}
  <div class="cloud-heading"><div><span class="eyebrow">LANGKAH 2 · PILIH & PERIKSA</span><h1>Keranjang Multi-Toko</h1><p>${cart.length ? `${cart.reduce((a, b) => a + b.qty, 0)} barang dari ${storeCount} toko · Satu checkout untuk semua toko` : 'Pilih produk dari katalog untuk mulai memesan'}</p></div></div>
  ${cart.length ? `<div class="cloud-card">${cart.map(c => {
    const l = itemBy('store_listings', c.id);
    const p = l ? itemBy('catalog_products', l.catalog_id) : null;
    const info = listingDetails(l, p || {});
    return l && p ? `<div class="cloud-cart-row"><div><b>${esc(p.name)}</b><small>${esc([info.brand, info.packageSize, info.unit].filter(Boolean).join(' · '))} · ${esc(shopName(l.store_id))}</small></div><div><b>${rup(l.demo_price * c.qty)}</b><small>${rup(l.demo_price)} × ${c.qty}</small></div><div class="cloud-actions"><button class="cloud-icon-btn" data-act="less" data-id="${c.id}" aria-label="Kurangi jumlah">−</button><b>${c.qty}</b><button class="cloud-icon-btn" data-act="more" data-id="${c.id}" aria-label="Tambah jumlah">+</button><button class="cloud-icon-btn" data-act="remove" data-id="${c.id}" aria-label="Hapus dari keranjang">×</button></div></div>` : '';
  }).join('')}<div class="cloud-cart-bottom"><div><small style="display:block;color:var(--muted)">Subtotal produk (belum termasuk ongkir)</small><strong>${rup(subtotal)}</strong></div><div class="cloud-actions"><a class="btn btn-outline" href="#/catalog">Tambah Produk Lain</a><a class="btn btn-primary btn-lg" href="#/checkout">Lanjut ke Checkout →</a></div></div></div>`
    : `<div class="cloud-card"><h2>Keranjang Masih Kosong</h2><p>Belum ada produk yang dipilih. Cari kebutuhan Anda di katalog HATOP.</p><a href="#/catalog" class="btn btn-primary">Jelajahi Katalog</a></div>`}`;
}

function checkoutView() {
  if (!me) return `${journeyBar(1)}<div class="cloud-card"><h2>Masuk Google untuk Melanjutkan Pesanan</h2><p>Login diperlukan agar pesanan tersimpan aman di sistem dan Anda dapat memantau status pengiriman secara langsung.</p>${btn('login', 'Masuk dengan Google')}</div>`;
  if (!cart.length) return `${journeyBar(1)}<div class="cloud-card"><h2>Keranjang Kosong</h2><p>Tambahkan produk terlebih dahulu sebelum mengisi alamat pengantaran.</p><a href="#/catalog" class="btn btn-primary">Kembali ke Katalog</a></div>`;
  const storeCount = new Set(cart.map(c => itemBy('store_listings', c.id)?.store_id)).size;
  const subtotal = cart.reduce((sum, c) => sum + (itemBy('store_listings', c.id)?.demo_price || 0) * c.qty, 0);
  return `${journeyBar(1)}
  <div class="cloud-heading"><div><span class="eyebrow">LANGKAH 3 · PESAN & JADWALKAN</span><h1>Checkout Gabungan</h1><p>Barang dari ${storeCount} toko dalam satu transaksi terpadu</p></div></div>
  <form id="cloud-checkout" class="cloud-card cloud-form">
    <label>Alamat lengkap pengantaran<textarea name="destination" required minlength="5" maxlength="300" placeholder="Desa, jalan, patokan rumah/lahan...">Desa Silaen, Kabupaten Toba</textarea></label>
    <label>Wilayah pengantaran (untuk rekomendasi pooling hemat ongkir)<select name="destination_key"><option value="silaen">Silaen</option><option value="balige">Balige</option><option value="laguboti">Laguboti</option></select></label>
    <label>Tanggal pengantaran yang diinginkan<input type="date" name="scheduled_date" required min="${today()}" value="${nextDay(2)}"></label>
    <label>Catatan untuk toko atau mitra pickup (opsional)<textarea name="notes" maxlength="500" placeholder="Contoh: hubungi nomor WA sebelum tiba, titip di gudang..."></textarea></label>
    <div class="cloud-summary">
      Subtotal produk: <b>${rup(subtotal)}</b><br>
      Langkah selanjutnya setelah klik <b>Buat Pesanan</b>: toko mengonfirmasi stok → admin menetapkan ongkir final (target ${esc(SUPPORT_CONFIG.slaShipping)}) → Anda membayar DP QRIS → barang diantar.
    </div>
    <div class="cloud-actions">
      <a class="btn btn-outline" href="#/cart">← Kembali ke Keranjang</a>
      <button class="btn btn-primary btn-lg" type="submit">Buat Pesanan Sekarang</button>
    </div>
  </form>`;
}

function ordersView() {
  if (!me) {
    return `${journeyBar(2)}
    <div class="cloud-card">
      <span class="eyebrow">CEK STATUS PESANAN</span>
      <h2>Masuk untuk Melihat & Memantau Status Pesanan</h2>
      <p>Setelah masuk dengan Google, Anda bisa melihat progres setiap pesanan, langkah berikutnya, pembayaran QRIS, dan notifikasi perubahan status secara otomatis.</p>
      <div class="cloud-actions">
        <button class="btn btn-primary" data-act="login">Masuk dengan Google</button>
        <a class="btn btn-outline" href="#/help">Butuh Bantuan?</a>
      </div>
    </div>`;
  }

  const allOrders = myOrdersList();
  const counts = {
    all: allOrders.length,
    action: allOrders.filter(needsBuyerAction).length,
    active: allOrders.filter(o => !['completed', 'cancelled'].includes(o.status)).length,
    completed: allOrders.filter(o => o.status === 'completed').length,
    cancelled: allOrders.filter(o => o.status === 'cancelled').length,
  };

  const orders = allOrders
    .filter(o => {
      if (orderFilter === 'action') return needsBuyerAction(o);
      if (orderFilter === 'active') return !['completed', 'cancelled'].includes(o.status);
      if (orderFilter === 'completed') return o.status === 'completed';
      if (orderFilter === 'cancelled') return o.status === 'cancelled';
      return true;
    })
    .filter(o => !orderSearch || [o.code, o.destination, stages[o.status] || o.status].join(' ').toLowerCase().includes(orderSearch.toLowerCase()));

  return `${journeyBar(2)}
  <div class="cloud-heading">
    <div>
      <span class="eyebrow">PANTAU STATUS REAL-TIME</span>
      <h1>Status & Pesanan Saya</h1>
      <p>${allOrders.length} transaksi tercatat · Pembaruan status otomatis aktif setiap 15 detik</p>
    </div>
    <div class="hatop-orders-toolbar">
      <span class="hatop-sync-meta"><span class="hatop-live-dot"></span> Diperbarui: <b>${esc(formatSyncTime())}</b></span>
      <button class="btn btn-outline btn-sm" data-act="refresh_now">${ICONS.refresh} Muat Ulang Status</button>
    </div>
  </div>

  <div class="hatop-orders-toolbar">
    <div class="hatop-chip-row" style="margin:0;padding:0">
      <button class="hatop-chip ${orderFilter === 'all' ? 'active' : ''}" data-act="order_filter" data-filter="all">Semua (${counts.all})</button>
      <button class="hatop-chip ${orderFilter === 'action' ? 'active' : ''}" data-act="order_filter" data-filter="action">Perlu Tindakan (${counts.action})</button>
      <button class="hatop-chip ${orderFilter === 'active' ? 'active' : ''}" data-act="order_filter" data-filter="active">Diproses (${counts.active})</button>
      <button class="hatop-chip ${orderFilter === 'completed' ? 'active' : ''}" data-act="order_filter" data-filter="completed">Selesai (${counts.completed})</button>
      <button class="hatop-chip ${orderFilter === 'cancelled' ? 'active' : ''}" data-act="order_filter" data-filter="cancelled">Dibatalkan (${counts.cancelled})</button>
    </div>
    <div class="cloud-filters">
      <input id="hatop-order-search" type="search" placeholder="Cari kode pesanan atau alamat..." value="${esc(orderSearch)}">
    </div>
  </div>

  ${orders.map(o => {
    const guide = statusGuide[o.status] || { tone: 'info', title: stages[o.status] || o.status, desc: 'Pantau perkembangan pesanan Anda di halaman ini.' };
    const cardCls = o.status === 'cancelled' ? 'status-cancelled' : needsBuyerAction(o) ? 'status-action' : '';
    const askOrderMsg = `Halo Admin HATOP, saya ingin menanyakan status pesanan ${o.code} (status saat ini: ${stages[o.status] || o.status}).`;
    return `<article class="cloud-card cloud-order ${cardCls}">
      <div class="cloud-order-head">
        <div>
          <b>${esc(o.code)}</b>
          <small>📍 ${esc(o.destination)} · Jadwal: ${esc(o.scheduled_date)}</small>
        </div>
        ${badge(stages[o.status] || o.status, statusTone(o.status))}
      </div>

      ${orderStepper(o)}

      <div class="hatop-next-step ${guide.tone}">
        <div class="hatop-next-step-copy">
          <b>Langkah Berikutnya: ${esc(guide.title)}</b>
          <p>${esc(guide.desc)}</p>
        </div>
        <a class="btn btn-outline btn-sm" href="${waLink(askOrderMsg)}" target="_blank" rel="noopener noreferrer">Tanya Admin</a>
      </div>

      ${detail(o)}
      ${orderPrice(o)}

      <div class="cloud-actions">
        ${o.status === 'ready_for_quote' ? '<p class="hatop-payment-pending">Menunggu penetapan ongkir final oleh admin. QRIS akan tersedia setelah jadwal dan biaya pengiriman dikunci.</p>' : ''}
        ${o.status === 'awaiting_dp' ? `<div class="hatop-payment-pending"><b>Pilih Pembayaran Awal melalui QRIS</b><p>Minimal 50% ongkir final. Pembayaran bisa lebih besar sampai lunas seluruh tagihan. Nominal dan sisa COD dihitung ulang oleh database HATOP.</p>${(() => {
          const pay = records('qris_sessions').filter(p => p.order_id === o.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
          const choices = paymentChoices({ subtotal: o.subtotal, shipping: o.shipping, serviceFee: o.service_fee });
          return pay && trustedQrisUrl(pay.qr_url) && pay.status === 'pending'
            ? `<div class="hatop-qris-card"><b>Nominal QRIS: ${rup(pay.amount)}</b><img class="hatop-qris-photo" src="${esc(pay.qr_url)}" alt="QRIS transaksi HATOP" referrerpolicy="no-referrer"><small>Scan menggunakan aplikasi pembayaran yang mendukung QRIS. Konfirmasi dilakukan otomatis setelah webhook provider diterima.</small><a class="btn btn-outline btn-sm" href="${esc(pay.qr_url)}" target="_blank" rel="noopener noreferrer">Buka Gambar QRIS</a></div>`
            : pay && pay.status === 'creating'
              ? '<p>Pembayaran sedang disiapkan. Jangan buat transaksi baru; hubungi admin apabila tetap tertunda.</p>'
              : `<div class="hatop-payment-select"><label>Nominal awal (Rp)<select id="qris-amount-${o.id}">${choices.options.map(n => `<option value="${n}">${rup(n)}${n === choices.min ? ' · DP minimum' : n === choices.total ? ' · Lunas' : ''}</option>`).join('')}</select></label><label>Atau nominal lain (opsional, Rp)<input id="qris-custom-${o.id}" type="number" min="${choices.min}" max="${choices.total}" step="1" placeholder="${choices.min}"></label><small>Minimal ${rup(choices.min)} · maksimal ${rup(choices.total)}. Dengan melanjutkan, nominal yang dipilih akan dikunci untuk tagihan QRIS ini.</small>${btn('pay_selected', 'Lanjutkan ke Pembayaran QRIS', `data-id="${o.id}"`)}</div>`;
        })()}</div>` : ''}
        ${o.status === 'inspection' ? btn('inspect_goods', 'Barang Sesuai Hasil Pemeriksaan', `data-id="${o.id}"`) : ''}
        ${o.status === 'cod_recorded' ? btn('confirm_delivery', 'Konfirmasi Diterima & COD', `data-id="${o.id}"`) : ''}
      </div>
    </article>`;
  }).join('') || `<div class="cloud-card"><h3>${allOrders.length ? 'Tidak ada pesanan pada filter ini.' : 'Belum ada pesanan.'}</h3><p>${allOrders.length ? 'Coba pilih filter "Semua" atau hapus kata kunci pencarian.' : 'Mulai belanja dari katalog toko mitra Toba.'}</p>${allOrders.length ? `<button class="btn btn-outline btn-sm" data-act="order_filter" data-filter="all">Tampilkan Semua Pesanan</button>` : `<a href="#/catalog" class="btn btn-primary">Mulai Belanja</a>`}</div>`}`;
}

function helpView() {
  const latestOrder = myOrdersList()[0];
  const orderCode = latestOrder ? latestOrder.code : '[KODE-PESANAN]';
  const templates = [
    {
      id: 'status',
      title: '1. Tanya Status Pesanan',
      text: `Halo Admin HATOP, saya ingin menanyakan perkembangan pesanan ${orderCode}. Mohon info estimasi proses selanjutnya ya. Terima kasih!`,
    },
    {
      id: 'shipping',
      title: '2. Tanya Ongkir & Jadwal Pooling',
      text: `Halo Admin HATOP, saya berencana memesan untuk tujuan [Balige/Laguboti/Silaen] tanggal ${nextDay(2)}. Apakah tersedia jadwal pooling hemat ongkir?`,
    },
    {
      id: 'qris',
      title: '3. Kendala Pembayaran QRIS',
      text: `Halo Admin HATOP, saya mengalami kendala saat membayar QRIS untuk pesanan ${orderCode}. Mohon bantuannya untuk pengecekan ya.`,
    },
    {
      id: 'partner',
      title: '4. Daftar / Aktivasi Mitra Toko & Pickup',
      text: `Halo Admin HATOP, saya sudah mengajukan pendaftaran sebagai Mitra [Toko/Pickup] atas nama ${me ? name() : '[Nama Anda]'}. Mohon info proses verifikasinya.`,
    },
  ];

  const faqs = [
    {
      q: 'Bagaimana alur belanja di HATOP?',
      a: 'Alurnya sangat sederhana: (1) Cari produk di katalog atau pilih kategori, (2) Pilih barang & masukkan ke keranjang multi-toko, (3) Isi alamat dan tanggal pengantaran lalu buat pesanan, (4) Pantau status di menu "Cek Status" sampai barang tiba.',
    },
    {
      q: 'Bagaimana cara mengecek status pesanan saya?',
      a: 'Buka menu "Cek Status" di bagian atas (atau tombol "Status" di bar bawah ponsel). Setiap pesanan menampilkan 5 tahap progres, kotak "Langkah Berikutnya", dan halaman otomatis memperbarui status setiap 15 detik.',
    },
    {
      q: 'Bagaimana sistem pembayaran DP QRIS dan sisa COD?',
      a: 'Setelah toko menyetujui stok dan admin menetapkan ongkir final, Anda cukup membayar DP awal melalui QRIS (minimal 50% dari ongkir, atau boleh hingga lunas). Sisa tagihan dapat dilunasi secara COD saat barang tiba dan diperiksa.',
    },
    {
      q: 'Apa itu Pooling Pengiriman?',
      a: 'Pooling menggabungkan pesanan dengan wilayah tujuan dan tanggal pengantaran yang sama dalam satu perjalanan pickup sehingga biaya ongkir menjadi jauh lebih hemat.',
    },
    {
      q: 'Berapa lama waktu respons Admin HATOP?',
      a: `Pada jam operasional (${SUPPORT_CONFIG.hours}), admin menargetkan respons chat ${SUPPORT_CONFIG.slaChat}, penetapan ongkir/pooling ${SUPPORT_CONFIG.slaShipping} setelah toko konfirmasi, dan verifikasi mitra baru ${SUPPORT_CONFIG.slaPartner}.`,
    },
    {
      q: 'Bagaimana cara bergabung menjadi Mitra Toko atau Mitra Pickup?',
      a: 'Masuk dengan akun Google, buka menu "Jadi Mitra", lalu pilih "Ajukan Kemitraan Toko" atau "Ajukan Kemitraan Pickup". Setelah diverifikasi admin, dashboard mitra langsung aktif.',
    },
  ];

  return `<section class="hatop-page-intro">
    <span class="eyebrow">PUSAT BANTUAN & RESPONS CEPAT</span>
    <h1>Kami Siap Membantu Anda Lebih Cepat</h1>
    <p>Gunakan kanal bantuan aktif di bawah ini, lihat target waktu respons admin, atau pakai template pesan cepat agar pertanyaan Anda langsung ditangani.</p>
  </section>

  <section class="hatop-sla-grid">
    <div class="hatop-sla-card">
      <small>Target Respons Chat Admin</small>
      <strong>${esc(SUPPORT_CONFIG.slaChat)}</strong>
      <p>Pada jam operasional: ${esc(SUPPORT_CONFIG.hours)}.</p>
    </div>
    <div class="hatop-sla-card">
      <small>Penetapan Ongkir & Pooling</small>
      <strong>${esc(SUPPORT_CONFIG.slaShipping)}</strong>
      <p>Setelah seluruh toko mitra mengonfirmasi ketersediaan stok pesanan.</p>
    </div>
    <div class="hatop-sla-card">
      <small>Verifikasi Pengajuan Mitra</small>
      <strong>${esc(SUPPORT_CONFIG.slaPartner)}</strong>
      <p>Untuk aktivasi akun Mitra Toko dan Mitra Pickup di wilayah Toba.</p>
    </div>
  </section>

  <section class="cloud-card">
    <h2>Kanal Bantuan Aktif</h2>
    <p>Hubungi admin langsung melalui WhatsApp resmi atau pantau status pesanan secara mandiri.</p>
    <div class="cloud-actions">
      <a class="btn btn-wa btn-lg" href="${waLink('Halo Admin HATOP, saya butuh bantuan.')}" target="_blank" rel="noopener noreferrer">💬 Chat WhatsApp Admin</a>
      <a class="btn btn-outline btn-lg" href="#/orders">📦 Cek Status Pesanan</a>
    </div>
    <small style="display:block;color:var(--muted);margin-top:12px">Kontak aktif: <b>${esc(SUPPORT_CONFIG.whatsappDisplay())}</b> · Jam layanan: <b>${esc(SUPPORT_CONFIG.hours)}</b> · Wilayah: ${esc(SUPPORT_CONFIG.area)}</small>
  </section>

  <section class="cloud-card">
    <h2>Template Pesan Cepat ke Admin</h2>
    <p>Klik <b>Kirim via WhatsApp</b> untuk langsung chat dengan format siap pakai, atau <b>Salin Template</b> untuk ditempel di aplikasi lain.</p>
    <div class="hatop-template-grid">
      ${templates.map(t => `<div class="hatop-template-card">
        <b>${esc(t.title)}</b>
        <div class="hatop-template-preview">${esc(t.text)}</div>
        <div class="cloud-actions">
          <a class="btn btn-wa btn-sm" href="${waLink(t.text)}" target="_blank" rel="noopener noreferrer">Kirim WhatsApp</a>
          <button class="btn btn-outline btn-sm" data-act="copy_template" data-text="${esc(t.text)}">Salin Template</button>
        </div>
      </div>`).join('')}
    </div>
  </section>

  <section class="cloud-card">
    <h2>Pertanyaan Umum (FAQ)</h2>
    <p>Jawaban cepat untuk pertanyaan yang paling sering diajukan pembeli dan mitra HATOP.</p>
    <div class="hatop-faq-list">
      ${faqs.map((f, i) => `<details class="hatop-faq-item" ${i === 0 ? 'open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
    </div>
  </section>`;
}

function storeListingForm(l, master) {
  const d = listingDetails(l || {}, master || {});
  const editing = !!l;
  return `<form ${editing ? 'data-type="hatop-edit-listing" data-listing="' + esc(l.id) + '"' : 'id="hatop-add-listing-form"'} class="hatop-shop-form">
    ${editing ? '' : `<label>Jenis produk dari katalog HATOP<select name="catalog_id" required>${records('catalog_products').filter(p => p.local_verified).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>`}
    <div class="hatop-shop-form-grid">
      <label>Harga jual (Rp)<input name="price" type="number" min="0" max="100000000" step="1" value="${editing ? l.demo_price : ''}" required placeholder="10000"></label>
      <label>Stok tersedia<input name="stock" type="number" min="0" max="100000" step="1" value="${editing ? l.stock : ''}" required placeholder="20"></label>
      <label>Merek<input name="brand" maxlength="80" value="${esc(editing ? d.brand : '')}" placeholder="Contoh: Cap Panen"></label>
      <label>Ukuran kemasan<input name="package_size" maxlength="60" value="${esc(editing ? d.packageSize : '')}" placeholder="Contoh: 10 gram / 25 kg"></label>
      <label>Satuan jual<input name="unit" maxlength="50" value="${esc(editing ? d.unit : '')}" placeholder="Contoh: bungkus / karung / kg"></label>
    </div>
    <label>Deskripsi produk<textarea name="description" maxlength="1200" rows="4" placeholder="Jelaskan kegunaan, isi kemasan, dan informasi barang yang sebenarnya">${esc(editing ? d.description : '')}</textarea></label>
    <small>Semua informasi ini khusus produk toko Anda. Nama dan kategori master tetap dikelola admin.</small>
    <button type="submit" class="btn btn-primary">${editing ? 'Simpan Perubahan Produk' : 'Tambahkan ke Etalase'}</button>
  </form>`;
}

function storeView() {
  const owned = myStore();
  if (!owned) return partnerApply('store');
  const sos = records('store_orders').filter(so => so.store_id === owned.id);
  const ownListings = records('store_listings').filter(l => l.store_id === owned.id);
  return `<section class="hatop-page-intro"><span class="eyebrow">DASHBOARD MITRA TOKO</span><h1>${esc(owned.name)}</h1><p>Kelola pesanan masuk, detail barang, harga, stok, serta foto produk etalase Anda.</p></section>
  <div class="cloud-metrics hatop-dashboard-metrics"><div class="cloud-card"><small>Pesanan Masuk</small><h2>${sos.length}</h2></div><div class="cloud-card"><small>Perlu Respons</small><h2>${sos.filter(x => x.status === 'pending').length}</h2></div><div class="cloud-card"><small>Produk Aktif</small><h2>${ownListings.filter(x => x.active).length}</h2></div></div>
  <section class="cloud-card"><h2>Pesanan Masuk</h2>${sos.map(so => { const order = itemBy('orders', so.order_id); return `<div class="cloud-work-row"><div><b>${esc(order?.code || so.id)}</b> ${badge(so.status, so.status === 'pending' ? 'gold' : 'gray')}<small>${order ? esc(order.destination) : ''}</small>${orderItems(so).map(i => `<small>${esc(i.name_snapshot)} · ${i.qty} × ${rup(i.unit_price)}</small>`).join('')}</div><div class="cloud-actions">${so.status === 'pending' ? `${btn('store_accept', 'Terima Stok', `data-id="${so.id}"`)}<button class="btn btn-outline" data-act="store_reject" data-id="${so.id}">Tolak Stok</button>` : ''}${so.status === 'accepted' ? btn('store_ready', 'Barang Siap Dijemput', `data-id="${so.id}"`) : ''}</div></div>`; }).join('') || '<p>Belum ada pesanan masuk.</p>'}</section>
  <section class="cloud-card hatop-shop-section"><div class="hatop-section-head"><div><h2>Etalase Toko</h2><p>Tambah barang dan atur merek, ukuran kemasan, satuan, deskripsi, harga, stok, serta hingga 5 foto.</p></div></div>
  <details class="hatop-shop-add"><summary>+ Tambah Produk ke Etalase</summary>${storeListingForm(null, null)}</details>
  ${ownListings.map(l => { const p = itemBy('catalog_products', l.catalog_id), d = listingDetails(l, p || {}), imgs = records('listing_images').filter(x => x.listing_id === l.id).sort((a, b) => a.position - b.position); return `<article class="hatop-seller-product"><div class="hatop-seller-heading"><div><b>${esc(p?.name || 'Produk')}</b><small>${rup(l.demo_price)} · Stok ${l.stock} · ${imgs.length}/5 foto toko</small><small>${esc(d.brand || 'Tanpa merek')} · ${esc(d.packageSize || 'Ukuran belum diisi')} · ${esc(d.unit)}</small></div><button class="btn btn-outline btn-sm" data-act="edit_listing" data-id="${l.id}">${editingListingId === l.id ? 'Tutup Editor' : 'Ubah Detail Produk'}</button></div>${editingListingId === l.id ? storeListingForm(l, p) : ''}<div class="hatop-thumbs">${imgs.map(i => `<div class="hatop-seller-image"><img src="${esc(photoURL(i.image_path))}" alt="Foto produk"><button type="button" data-act="delete_photo" data-id="${i.id}" title="Hapus foto">×</button></div>`).join('')}</div>${data.mediaReady ? `<form class="hatop-photo-form" data-listing="${l.id}" data-type="cloud-photos"><input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple required aria-label="Unggah 1 sampai 5 foto produk"><button class="btn btn-outline btn-sm" type="submit">Unggah Foto</button><small>JPG, PNG, WebP · Maks. 4 MB/foto · Total 5 foto</small></form>` : '<small>Fitur foto toko perlu diaktifkan melalui pengaturan katalog media.</small>'}</article>`; }).join('') || '<p>Belum ada produk di etalase.</p>'}</section>`;
}

function driverView() {
  const driver = myDriver();
  if (!driver || !driver.approved) return partnerApply('driver');
  const shs = records('shipments').filter(s => s.status === 'open' || s.driver_id === driver.id);
  return `<div class="cloud-heading"><div><span class="eyebrow">PORTAL MITRA PICKUP</span><h1>${esc(driver.name)}</h1><p>Penugasan admin atau ambil tugas pengantaran terbuka</p></div></div>${shs.map(s => {
    const orders = records('shipment_orders').filter(x => x.shipment_id === s.id).map(x => itemBy('orders', x.order_id)).filter(Boolean);
    return `<section class="cloud-card cloud-order"><div class="cloud-order-head"><b>Trip ${esc(s.id.slice(0, 8))}</b>${badge(s.status, s.status === 'open' ? 'gold' : 'blue')}</div><p>${orders.length} pesanan · ${orders.map(x => esc(x.destination)).join(' · ')}</p><div class="cloud-order-items">${orders.map(o => `<div class="cloud-order-store"><b>${esc(o.code)} | ${esc(o.destination)}</b>${orderSO(o).filter(so => so.status !== 'rejected').map(so => `<small>Ambil barang: ${esc(shopName(so.store_id))}</small>`).join('')}<small>Sisa pembayaran: ${rup(o.cod)}</small>${o.status === 'cod_pending' ? btn('record_cod', o.cod === 0 ? 'Konfirmasi Tanpa COD' : 'Catat Penerimaan COD', `data-id="${o.id}"`) : ''}</div>`).join('')}</div><div class="cloud-actions">${s.status === 'open' ? btn('claim', 'Ambil Tugas Ini', `data-id="${s.id}"`) : ''}${s.status === 'assigned' ? btn('move_picked', 'Semua Barang Sudah Diambil', `data-id="${s.id}"`) : ''}${s.status === 'picked_up' ? btn('move_arrived', 'Tiba di Lokasi Customer', `data-id="${s.id}"`) : ''}</div></section>`;
  }).join('') || '<div class="cloud-card">Belum ada tugas pengantaran tersedia saat ini.</div>'}`;
}

function partnerApply(wanted) {
  const mine = records('partner_applications').filter(a => a.user_id === me.id && a.desired_role === wanted);
  return `<section class="hatop-page-intro"><span class="eyebrow">BERGABUNG DENGAN HATOP</span><h1>Daftar Mitra ${wanted === 'store' ? 'Toko' : 'Pickup'}</h1><p>Lengkapi profil usahamu. Tim HATOP akan memeriksa pengajuan dengan target verifikasi ${esc(SUPPORT_CONFIG.slaPartner)}.</p></section>${mine.length ? `<section class="cloud-card">Status pengajuan terakhir: ${badge(mine[mine.length - 1].status, mine[mine.length - 1].status === 'approved' ? 'green' : 'gold')}</section>` : ''}<form id="cloud-partner" class="cloud-card cloud-form hatop-partner-form"><input type="hidden" name="role" value="${wanted}"><label>${wanted === 'store' ? 'Nama Toko' : 'Nama Mitra Pickup'}<input type="text" name="name" minlength="3" maxlength="100" required placeholder="Nama sesuai profil usaha"></label><label>Wilayah Layanan<select name="area"><option>Balige</option><option>Laguboti</option><option>Silaen</option></select></label><button class="btn btn-primary" type="submit">Kirim Pengajuan</button></form>`;
}

function adminView() {
  const pending = records('qris_sessions').filter(p => ['pending', 'creating'].includes(p.status));
  const orders = records('orders');
  const apps = records('partner_applications').filter(x => x.status === 'pending');
  const ready = orders.filter(o => o.status === 'ready_for_quote' && !o.pooling_group_id);
  const suggestions = poolingCandidates(ready, 3);
  const needsDispatch = orders.filter(o => o.status === 'dp_verified' && !records('shipment_orders').some(x => x.order_id === o.id));
  const shs = records('shipments').filter(s => s.status === 'open' || s.status === 'assigned' || s.status === 'picked_up');
  const drivers = records('drivers').filter(d => d.approved && d.available);
  return `<div class="cloud-heading"><div><span class="eyebrow">PANEL OPERASIONAL</span><h1>Admin HATOP</h1><p>Pusat pengelolaan pesanan, kemitraan, dan pengiriman</p></div></div>
  <div class="cloud-metrics"><div class="cloud-card"><small>Semua Pesanan</small><h2>${orders.length}</h2></div><div class="cloud-card"><small>QRIS Menunggu</small><h2>${pending.length}</h2></div><div class="cloud-card"><small>Pengajuan Mitra</small><h2>${apps.length}</h2></div><div class="cloud-card"><small>Trip Aktif</small><h2>${shs.length}</h2></div></div>
  <section class="cloud-card"><h2>1. Status Pembayaran</h2><p>DP berhasil hanya setelah konfirmasi pembayaran resmi diterima dari payment gateway.</p>${pending.map(p => { const o = itemBy('orders', p.order_id); return `<div class="cloud-work-row"><div><b>${esc(o?.code)}</b><small>${rup(p.amount)} · ${esc(o?.destination)} · Status ${esc(p.status)}</small></div><div class="cloud-actions"><small>Status diperbarui otomatis oleh provider</small></div></div>`; }).join('') || '<p>Tidak ada DP yang menunggu.</p>'}</section>
  <section class="cloud-card"><h2>2. Rekomendasi Pooling Otomatis</h2><p>Sistem menyarankan pesanan berdasarkan wilayah dan tanggal. Admin menetapkan biaya aktual per perjalanan setelah memeriksa rute dan kapasitas.</p>${suggestions.map((g, i) => `<div class="cloud-work-row"><div><b>${esc(g[0].destination_key)} · ${esc(g[0].scheduled_date)}</b><small>${g.length} pesanan searah · ${g.map(o => esc(o.code)).join(', ')}</small></div><button class="btn btn-primary" data-act="pool" data-index="${i}">Setujui Pooling</button></div>`).join('') || '<p>Belum ada minimal dua pesanan siap pooling pada tanggal dan tujuan yang sama.</p>'}</section>
  <section class="cloud-card"><h2>3. Pengiriman</h2>${ready.map(o => `<div class="cloud-work-row"><div><b>${esc(o.code)}</b><small>${esc(o.destination)} · Tarif dapat disesuaikan menurut jarak dan jenis barang</small></div>${btn('finalize_quote', 'Tetapkan Pengiriman Tunggal', `data-id="${o.id}"`)}</div>`).join('') || '<p>Tidak ada ongkir tunggal yang perlu ditetapkan.</p>'}</section>
  <section class="cloud-card"><h2>Pengiriman Setelah DP</h2>${needsDispatch.map(o => `<div class="cloud-work-row"><div><b>${esc(o.code)}</b><small>${esc(o.destination)} · ${o.pooling_group_id ? 'Gabungan pooling' : 'Trip mandiri'}</small></div>${btn('dispatch', 'Buka Tugas Pickup', `data-id="${o.id}"`)}</div>`).join('') || '<p>Tidak ada pesanan yang bisa dikirim.</p>'}${shs.filter(s => s.status === 'open').map(s => `<div class="cloud-work-row"><div><b>Trip ${esc(s.id.slice(0, 8))}</b><small>Terbuka untuk pickup mandiri</small></div><div class="cloud-actions"><select id="driver-${s.id}"><option value="">Pilih mitra pickup</option>${drivers.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select>${btn('assign', 'Tugaskan', `data-id="${s.id}"`)}</div></div>`).join('')}</section>
  <section class="cloud-card"><h2>4. Pengajuan Mitra</h2>${apps.map(a => `<div class="cloud-work-row"><div><b>${esc(a.display_name)}</b><small>${esc(a.desired_role)} · ${esc(a.area)}</small></div><div class="cloud-actions">${btn('partner_approve', 'Aktifkan', `data-id="${a.id}"`)}<button class="btn btn-outline" data-act="partner_reject" data-id="${a.id}">Tolak</button></div></div>`).join('') || '<p>Belum ada permohonan.</p>'}</section>
  <section class="cloud-card"><h2>5. Tambah Master Produk</h2><p>Admin dapat membuat jenis produk. Produk baru tampil untuk dijual setelah toko mitra terverifikasi memasukkan harga, stok, dan foto aktualnya.</p><form id="hatop-catalog-form" class="hatop-catalog-form"><label>Nama produk<input name="name" required minlength="3" maxlength="120" placeholder="Contoh: Sarung tangan kerja"></label><label>Kategori<select name="category">${records('categories').map(c => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('')}</select></label><label>Satuan<input name="unit" required placeholder="pasang / kg / bungkus"></label><label>Merek (opsional)<input name="brand" placeholder="Sesuai kemasan"></label><label>Deskripsi<textarea name="description" placeholder="Ukuran, fungsi, dan spesifikasi yang diketahui"></textarea></label><button class="btn btn-primary" type="submit">Simpan Master Produk</button></form></section>
  <section class="cloud-card"><h2>6. Rekonsiliasi COD dan Penyaluran Mitra</h2><p>Pembayaran QRIS yang berhasil bukan berarti dana telah dicairkan ke bank. Catatan di bawah hanya dibuat setelah bukti penerimaan/transfer diperiksa oleh admin. Penyaluran tidak dilakukan otomatis oleh HATOP.</p>${orders.filter(o => o.status === 'completed').map(o => { const movements = records('hatop_money_movements').filter(x => x.order_id === o.id); const has = (kind, store = null) => movements.some(x => x.movement_kind === kind && (kind !== 'store_paid' || x.store_id === store)); const stores = orderSO(o).filter(so => so.status !== 'rejected'); return `<div class="cloud-work-row"><div><b>${esc(o.code)}</b><small>QRIS ${rup(o.dp)} · COD ${rup(o.cod)} · Barang ${rup(o.subtotal)} · Ongkir ${rup(o.shipping)}</small><small>COD disetor: ${o.cod === 0 ? 'Tidak diperlukan' : has('cod_remitted') ? 'Tercatat' : 'Belum dicatat'}</small>${stores.map(so => `<small>${esc(shopName(so.store_id))}: ${rup(orderItems(so).reduce((sum, item) => sum + item.qty * item.unit_price, 0))} · ${has('store_paid', so.store_id) ? 'Sudah dicatat' : 'Belum dicatat'}</small>`).join('')}</div><div class="cloud-actions" style="flex-wrap:wrap">${o.cod > 0 && !has('cod_remitted') ? btn('record_finance', 'Catat COD Disetor', `data-id="${o.id}" data-kind="cod_remitted"`) : ''}${stores.filter(so => !has('store_paid', so.store_id)).map(so => btn('record_finance', `Catat Bayar ${esc(shopName(so.store_id))}`, `data-id="${o.id}" data-kind="store_paid" data-store="${so.store_id}"`)).join('')}${!has('pickup_paid') ? btn('record_finance', 'Catat Bayar Pickup', `data-id="${o.id}" data-kind="pickup_paid"`) : ''}</div></div>`; }).join('') || '<p>Belum ada pesanan selesai untuk direkonsiliasi.</p>'}</section>
  <section class="cloud-card"><h2>7. Rekap Transaksi</h2><p>Nilai pesanan tercatat: <b>${rup(orders.reduce((a, b) => a + b.total, 0))}</b>. Angka ini bukan pendapatan yang sudah diterima.</p></section>`;
}

function dashboard() {
  if (!me) return '<section class="cloud-card"><h2>Dashboard HATOP</h2><p>Silakan masuk menggunakan akun Google untuk mengakses layanan pembeli atau mengajukan kemitraan.</p><button class="btn btn-primary" data-act="login">Masuk Google</button></section>';
  const tabs = [['farmer', 'Pembeli'], ...(state().store ? [['store', 'Toko']] : []), ...(state().driver ? [['driver', 'Pickup']] : []), ...(state().admin ? [['admin', 'Admin']] : [])];
  if (!tabs.some(x => x[0] === role) && !['apply_store', 'apply_driver'].includes(role)) role = 'farmer';
  const myOrders = myOrdersList();
  return `<section class="hatop-dashboard-welcome"><span class="eyebrow">PUSAT AKTIVITAS HATOP</span><h1>Selamat datang, ${esc(name())}</h1><p>Kelola aktivitas belanja, pantau status pesanan, penjualan toko, dan pengantaran dari satu tempat.</p></section>
  <div class="cloud-tabs hatop-dashboard-tabs">${tabs.map(([id, label]) => `<button data-act="switch_role" data-role="${id}" class="${role === id ? 'on' : ''}">${label}</button>`).join('')}</div>
  ${role === 'farmer' ? `<div class="cloud-metrics hatop-dashboard-metrics"><div class="cloud-card"><small>Total Pesanan</small><h2>${myOrders.length}</h2></div><div class="cloud-card"><small>Sedang Diproses</small><h2>${myOrders.filter(o => !['completed', 'cancelled'].includes(o.status)).length}</h2></div><div class="cloud-card"><small>Pesanan Selesai</small><h2>${myOrders.filter(o => o.status === 'completed').length}</h2></div></div><div class="hatop-dashboard-grid"><section class="cloud-card"><div><h2>Aktivitas Belanja & Status</h2><p>Periksa status pesanan terbaru, langkah berikutnya, atau temukan produk lain dari toko mitra.</p></div><div class="cloud-actions"><a class="btn btn-primary" href="#/orders">Cek Status Pesanan</a><a class="btn btn-outline" href="#/catalog">Belanja Produk</a></div></section><section class="cloud-card hatop-partner-cta"><div><h2>Ingin Menjadi Mitra?</h2><p>Punya toko atau layanan pickup? Bergabung dan kelola operasional langsung dari HATOP.</p></div><div class="cloud-actions"><button class="btn btn-primary" data-act="switch_role" data-role="apply_store">Daftar Toko</button><button class="btn btn-outline" data-act="switch_role" data-role="apply_driver">Daftar Pickup</button></div></section></div>`
    : role === 'store' ? storeView()
      : role === 'driver' ? driverView()
        : role === 'admin' ? adminView()
          : role === 'apply_store' ? partnerApply('store')
            : partnerApply('driver')}`;
}

function loading(msg = 'Memuat data dari Supabase...') {
  app.innerHTML = `<div class="cloud-loading"><img src="/hatop-logo.jpeg" alt="HATOP"><h2>HATOP</h2><p>${esc(msg)}</p></div>`;
}

function render() {
  const view = route();
  let body = '';
  if (view === '/cart') body = cartView();
  else if (view === '/checkout') body = checkoutView();
  else if (view === '/orders') body = ordersView();
  else if (view === '/dashboard') body = dashboard();
  else if (view === '/join') body = joinView();
  else if (view === '/help') body = helpView();
  else if (view.startsWith('/product/')) body = productDetailView(decodeURIComponent(view.slice('/product/'.length)));
  else body = catalog();
  shell(body);
}

async function refresh({ silent = false } = {}) {
  if (!silent) loading();
  try {
    const [categories, catalog_products, store_listings, stores] = await Promise.all([
      loadTable('categories', 'select=*&order=name.asc', false),
      loadTable('catalog_products', 'select=*', false),
      loadTable('store_listings', 'select=*', false),
      loadTable('stores', 'select=*', false),
    ]);
    data = { ...data, categories, catalog_products, store_listings, stores };
    const visibleIds = new Set(listingProducts().map(x => x.id));
    cart = cart.filter(x => visibleIds.has(x.id));
    saveCart();
    const [imageRows, reviewRows] = await Promise.all([
      loadTable('listing_images', 'select=*', false).catch(() => null),
      loadTable('product_reviews', 'select=*', false).catch(() => null),
    ]);
    data.listing_images = imageRows || [];
    data.product_reviews = reviewRows || [];
    data.mediaReady = imageRows !== null;
    data.product_view_counts = await loadTable('product_view_counts', 'select=*', false).catch(() => []);
    if (getSession()) {
      const id = await getIdentity();
      const tables = ['profiles', 'user_roles', 'drivers', 'partner_applications', 'orders', 'store_orders', 'order_items', 'payments', 'pooling_groups', 'shipments', 'shipment_orders'];
      const values = await Promise.all(tables.map(t => loadTable(t, 'select=*')));
      tables.forEach((t, i) => { data[t] = values[i]; });
      data.qris_sessions = await loadTable('hatop_qris_sessions', 'select=*').catch(() => []);
      data.hatop_money_movements = await loadTable('hatop_money_movements', 'select=*').catch(() => []);
      me = records('profiles').find(x => x.id === id) || { id, full_name: 'Pengguna' };
      roles = records('user_roles').filter(x => x.user_id === id).map(x => x.role);
      detectStatusChanges();
    } else {
      me = null;
      roles = [];
    }
    lastSync = Date.now();
    error = '';
  } catch (e) {
    error = e.message;
    if (!silent) console.error('HATOP load:', e);
  }
  render();
}

async function command(cmd, payload = {}) {
  if (busy) return;
  busy = true;
  try {
    await action(cmd, payload);
    await refresh({ silent: true });
    toast('Perubahan berhasil dicatat di Supabase.');
  } catch (e) {
    toast(e.message, 'err');
    console.error('HATOP action:', e);
  } finally {
    busy = false;
  }
}

async function commandRpc(rpcName, payload = {}) {
  if (busy) return;
  busy = true;
  try {
    await apiFetch(`/rest/v1/rpc/${rpcName}`, { method: 'POST', body: payload });
    await refresh({ silent: true });
    toast('Perubahan tersimpan.');
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    busy = false;
  }
}

async function click(e) {
  const b = e.target.closest('[data-act]');
  if (!b || busy) return;
  const act = b.dataset.act;
  const id = b.dataset.id;

  if (act === 'pick_cat') { category = b.dataset.cat || 'all'; render(); return; }
  if (act === 'reset_filter') { search = ''; category = 'all'; render(); return; }
  if (act === 'order_filter') { orderFilter = b.dataset.filter || 'all'; render(); return; }
  if (act === 'clear_notifs') { statusNotifs = []; render(); return; }
  if (act === 'refresh_now') { await refresh({ silent: true }); toast('Status pesanan berhasil diperbarui.'); return; }
  if (act === 'copy_template') {
    const text = b.dataset.text || '';
    try {
      if (globalThis.navigator?.clipboard?.writeText) await globalThis.navigator.clipboard.writeText(text);
      toast('Template pesan berhasil disalin! Siap ditempel di chat.');
    } catch {
      toast('Salin manual teks template di kotak atas.', 'err');
    }
    return;
  }

  if (act === 'join_role') { if (!me) { sessionStorage.setItem('hatop_join_goal', b.dataset.role); try { await startGoogleLogin(); } catch (err) { toast(err.message, 'err'); } return; } role = b.dataset.role; location.hash = '#/dashboard'; render(); return; }
  if (act === 'select_photo') { activePhoto = Number(b.dataset.index) || 0; render(); return; }
  if (act === 'delete_photo') { const photo = records('listing_images').find(x => x.id === id); if (!photo || !confirm('Hapus foto produk ini?')) return; try { await deleteListingPhoto(photo.image_path); await apiFetch(`/rest/v1/listing_images?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }); await refresh({ silent: true }); toast('Foto dihapus.'); } catch (err) { toast(err.message, 'err'); } return; }
  if (act === 'login') { try { await startGoogleLogin(); } catch (err) { toast(err.message, 'err'); } return; }
  if (act === 'logout') { await logout(); cart = []; statusNotifs = []; saveCart(); await refresh(); location.hash = '#/catalog'; return; }
  if (act === 'dismiss') { error = ''; render(); return; }
  if (act === 'add') { const l = itemBy('store_listings', id); if (!l || !l.active || l.stock < 1) return; const curr = cart.find(x => x.id === id); if (curr) { if (curr.qty < l.stock) curr.qty++; } else cart.push({ id, qty: 1 }); saveCart(); render(); toast('Ditambahkan ke keranjang.'); return; }
  if (['less', 'more', 'remove'].includes(act)) { const c = cart.find(x => x.id === id); if (!c) return; if (act === 'remove') cart = cart.filter(x => x.id !== id); else c.qty = Math.min(itemBy('store_listings', id)?.stock || 100, Math.max(0, c.qty + (act === 'more' ? 1 : -1))); cart = cart.filter(x => x.qty > 0); saveCart(); render(); return; }
  if (act === 'switch_role') { role = b.dataset.role; render(); return; }
  if (act === 'pay_selected') {
    const o = itemBy('orders', id); if (!o) return;
    const custom = document.getElementById(`qris-custom-${id}`)?.value.trim();
    const selected = document.getElementById(`qris-amount-${id}`)?.value;
    const amount = Number(custom || selected);
    const min = Math.floor(o.shipping / 2);
    if (!Number.isSafeInteger(amount) || amount < min || amount > o.total) return toast(`Pembayaran harus antara ${rup(min)} dan ${rup(o.total)}`, 'err');
    if (!confirm(`Lanjutkan pembayaran QRIS ${rup(amount)} untuk pesanan ${o.code}? Setelah QRIS diterbitkan, nominal tidak dapat diganti.`)) return;
    busy = true;
    try {
      const result = await apiFetch('/functions/v1/hatop-qris', { method: 'POST', body: { order_id: id, amount } });
      await refresh({ silent: true });
      toast(result?.status === 'pending' ? 'QRIS pembayaran tersedia.' : 'Pembayaran tercatat.');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      busy = false;
    }
    return;
  }

  if (act === 'inspect_goods') return command('inspect_goods', { order_id: id });
  if (act === 'confirm_delivery') return command('confirm_delivery', { order_id: id });
  if (act === 'store_accept') return command('store_decision', { store_order_id: id, decision: 'accepted' });
  if (act === 'store_reject') return command('store_decision', { store_order_id: id, decision: 'rejected' });
  if (act === 'store_ready') return command('store_ready', { store_order_id: id });

  if (act === 'record_finance') {
    const kind = b.dataset.kind;
    const store = b.dataset.store || null;
    const reference = prompt('Masukkan referensi bukti transfer atau penerimaan kas yang SUDAH DIVERIFIKASI (min. 4 karakter):');
    if (reference === null) return;
    return commandRpc('hatop_record_movement', { p_order_id: id, p_kind: kind, p_store_id: store, p_reference: reference });
  }
  if (act === 'finalize_quote') {
    const shipping = prompt('Ongkir FINAL pesanan ini (Rp), sesuai kesepakatan mitra dan tujuan:', '20000');
    if (shipping === null) return;
    const fee = prompt('Biaya layanan HATOP (0 sampai 20000):', '20000');
    if (fee === null) return;
    if (!/^\d+$/.test(shipping) || !/^\d+$/.test(fee)) return toast('Isi angka rupiah bulat', 'err');
    return commandRpc('hatop_quote_order', { p_order_id: id, p_shipping: Number(shipping), p_fee: Number(fee) });
  }
  if (act === 'dispatch') return command('dispatch', { order_id: id });
  if (act === 'claim') return command('claim_shipment', { shipment_id: id });
  if (act === 'assign') { const driver = document.getElementById(`driver-${id}`)?.value; if (!driver) return toast('Pilih driver terlebih dahulu', 'err'); return command('assign_driver', { shipment_id: id, driver_id: driver }); }
  if (act === 'move_picked') return command('move_shipment', { shipment_id: id, event: 'picked_up' });
  if (act === 'move_arrived') return command('move_shipment', { shipment_id: id, event: 'arrived' });
  if (act === 'record_cod') return command('record_cod', { order_id: id });
  if (act === 'partner_approve') return command('review_partner', { id, decision: 'approved' });
  if (act === 'partner_reject') return command('review_partner', { id, decision: 'rejected' });
  if (act === 'pool') {
    const ready = records('orders').filter(o => o.status === 'ready_for_quote' && !o.pooling_group_id);
    const groups = poolingCandidates(ready, 3);
    const group = groups[Number(b.dataset.index)];
    if (!group) return toast('Grup tidak ditemukan', 'err');
    const shipping = prompt(`Masukkan ongkir TOTAL satu perjalanan untuk ${group.length} pesanan pooling (Rp):`, '40000');
    if (shipping === null) return;
    const fee = prompt('Biaya layanan setiap pesanan (0-20000):', '20000');
    if (fee === null) return;
    if (!/^\d+$/.test(shipping) || !/^\d+$/.test(fee)) return toast('Masukkan angka bulat', 'err');
    if (!confirm(`Setujui pooling ${group.length} pesanan dengan ongkir total ${rup(Number(shipping))}?`)) return;
    return commandRpc('hatop_pool_orders', { p_orders: group.map(o => o.id), p_trip_shipping: Number(shipping), p_fee: Number(fee) });
  }
  if (act === 'edit_listing') { editingListingId = editingListingId === id ? null : id; render(); return; }
}

async function submit(e) {
  const form = e.target;
  if (form.id === 'hatop-hero-search-form') {
    e.preventDefault();
    const input = document.getElementById('hatop-hero-search-input');
    search = (input?.value || '').trim();
    render();
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (form.id === 'hatop-add-listing-form' || form.dataset.type === 'hatop-edit-listing') {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(form), price = String(fd.get('price') ?? ''), stock = String(fd.get('stock') ?? '');
    if (!/^\d+$/.test(price) || !/^\d+$/.test(stock)) return toast('Harga dan stok harus angka bulat non-negatif.', 'err');
    const payload = {
      p_listing_id: form.dataset.listing || null,
      p_catalog_id: fd.get('catalog_id') || null,
      p_price: Number(price), p_stock: Number(stock),
      p_brand: String(fd.get('brand') || ''),
      p_package_size: String(fd.get('package_size') || ''),
      p_unit: String(fd.get('unit') || ''),
      p_description: String(fd.get('description') || ''),
    };
    busy = true;
    try { await apiFetch('/rest/v1/rpc/hatop_shop_save_listing', { method: 'POST', body: payload }); editingListingId = null; await refresh({ silent: true }); toast('Informasi produk toko berhasil disimpan.'); }
    catch (err) { toast(err.message, 'err'); } finally { busy = false; }
    return;
  }
  if (form.id === 'hatop-catalog-form') { e.preventDefault(); const fd = new FormData(form); return commandRpc('hatop_catalog_create', { p_name: fd.get('name'), p_category: fd.get('category'), p_unit: fd.get('unit'), p_brand: fd.get('brand'), p_description: fd.get('description') }); }
  if (form.dataset.type === 'cloud-photos') {
    e.preventDefault(); if (busy) return; const lid = form.dataset.listing;
    const current = records('listing_images').filter(x => x.listing_id === lid);
    const files = [...(form.elements.photos?.files || [])];
    if (!files.length) return toast('Pilih foto terlebih dahulu.', 'err');
    if (files.length + current.length > 5) return toast('Maksimal 5 foto per produk.', 'err');
    if (files.some(f => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 4 * 1024 * 1024 || f.size === 0)) return toast('Gunakan JPG, PNG, atau WebP maks. 4 MB.', 'err');
    const slots = openPhotoSlots(current, files.length);
    busy = true;
    try {
      for (let i = 0; i < files.length; i++) {
        const path = await uploadListingPhoto(lid, files[i]);
        await apiFetch('/rest/v1/listing_images', { method: 'POST', body: { listing_id: lid, image_path: path, position: slots[i] } });
      }
      await refresh({ silent: true }); toast('Foto produk berhasil ditambahkan.');
    } catch (err) { toast(err.message, 'err'); } finally { busy = false; }
    return;
  }
  if (form.id === 'cloud-review') {
    e.preventDefault(); if (busy) return; const fd = new FormData(form);
    const rating = Number(fd.get('rating')); if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
    busy = true;
    try { await apiFetch('/rest/v1/product_reviews', { method: 'POST', body: { listing_id: fd.get('listing_id'), order_item_id: fd.get('order_item_id'), customer_id: me.id, rating, comment: String(fd.get('comment') || '').slice(0, 500) } }); await refresh({ silent: true }); toast('Ulasan terkirim.'); }
    catch (err) { toast(err.message, 'err'); } finally { busy = false; }
    return;
  }
  if (form.id === 'cloud-checkout') {
    e.preventDefault(); if (busy) return; const fd = new FormData(form);
    const payload = { destination: fd.get('destination'), destination_key: fd.get('destination_key'), scheduled_date: fd.get('scheduled_date'), notes: fd.get('notes'), items: cart.map(i => ({ listing_id: i.id, qty: i.qty })) };
    busy = true;
    try { await action('checkout', payload); cart = []; saveCart(); location.hash = '#/orders'; await refresh({ silent: true }); toast('Pesanan tercatat. Menunggu konfirmasi semua toko.'); }
    catch (err) { toast(err.message, 'err'); } finally { busy = false; }
    return;
  }
  if (form.id === 'cloud-partner') { e.preventDefault(); const fd = new FormData(form); const payload = { role: fd.get('role'), name: fd.get('name'), area: fd.get('area'), store_id: fd.get('store_id') || null }; return command('apply_partner', payload); }
}

document.addEventListener('click', e => { click(e).catch(err => toast(err.message, 'err')); });
document.addEventListener('submit', e => { submit(e).catch(err => toast(err.message, 'err')); });
document.addEventListener('change', e => {
  if (e.target.id === 'cloud-category') { category = e.target.value; render(); }
  if (e.target.id === 'cloud-search') { search = e.target.value; render(); const s = document.getElementById('cloud-search'); if (s) { s.focus(); s.setSelectionRange(search.length, search.length); } }
});
document.addEventListener('input', e => {
  if (e.target.id === 'cloud-search') { search = e.target.value; render(); const s = document.getElementById('cloud-search'); if (s) { s.focus(); s.setSelectionRange(search.length, search.length); } }
  if (e.target.id === 'hatop-order-search') { orderSearch = e.target.value; render(); const s = document.getElementById('hatop-order-search'); if (s) { s.focus(); s.setSelectionRange(orderSearch.length, orderSearch.length); } }
});
window.addEventListener('hashchange', () => {
  activePhoto = 0;
  const param = hashParams().get('category');
  if (param !== null) category = param || 'all';
  render();
  if (route() === '/products') document.getElementById('products')?.scrollIntoView({ block: 'start' });
  if (route().startsWith('/product/') && getSession()) apiFetch('/rest/v1/rpc/hatop_view_product', { method: 'POST', body: { p_listing_id: decodeURIComponent(route().slice(9)) } }).catch(() => {});
});

if (!configured()) {
  error = 'Konfigurasi Supabase URL dan Publishable Key tidak valid. Periksa Environment Variables Vercel.';
  shell('<div class="cloud-card">Periksa konfigurasi pada Vercel, lalu deploy ulang.</div>');
} else {
  (async () => {
    try {
      await handleGoogleReturn();
      const target = sessionStorage.getItem('hatop_join_goal');
      if (target === 'apply_store' || target === 'apply_driver') {
        role = target;
        sessionStorage.removeItem('hatop_join_goal');
        location.hash = '#/dashboard';
      }
    } catch (e) {
      error = e.message;
      console.error(e);
    }
    await refresh();
  })();
  setInterval(() => {
    if (Date.now() - lastSync > 14000 && !busy && document.visibilityState === 'visible' && getSession()) refresh({ silent: true });
  }, 15000);
}
