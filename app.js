/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n || 0).toLocaleString('ru-RU') + ' лей';
const hhmm = t => t ? new Date(t).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) : '';
const dmy = t => new Date(t).toLocaleDateString('ru-RU', {day:'numeric', month:'long'});
const ago = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : hhmm(t); };
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return n + ' ' + (m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c); };
const uid6 = () => Math.random().toString(36).slice(2, 8);
const ls = {get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
            set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }};
const imgUrl = p => !p ? '' : (/^https:\/\//.test(p) || /^photos\/[\w.-]+$/.test(p)) ? p : '';
function ph(item, cls = '', extra = '') {
  const u = imgUrl(item && item.photo);
  return `<div class="ph ${cls}" style="--h:${+(item && item.h) || 220}" ${extra}><span class="emo" aria-hidden="true">${esc(item && item.icon || '🛍️')}</span>${u ? `<img src="${u}" alt="${esc(item.name)}" loading="lazy" onerror="this.remove()">` : ''}</div>`;
}

/* ================= map (OpenStreetMap data, drawn on canvas) ================= */
let MAP = null;
const MAPCFG = {}, mapViews = {}, ALLMAPS = new Set();
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ё/g, 'е').replace(/[.,]/g, ' ').replace(/\b(ул|улица|str|strada|пер|stradela)\b/g, ' ').replace(/\s+/g, ' ').trim();
fetch('map.json').then(r => r.ok ? r.json() : null).then(m => { if (!m) return;
  const n = m.graph.n, adj = Array.from({length: n.length / 2}, () => []);
  for (let i = 0; i < m.graph.e.length; i += 2) { const a = m.graph.e[i], b = m.graph.e[i + 1], d = Math.hypot(n[2 * a] - n[2 * b], n[2 * a + 1] - n[2 * b + 1]); adj[a].push(b, d); adj[b].push(a, d); }
  m.adj = adj;
  m.index = m.addr.map(([si, num, x, y]) => ({label: m.names[si] + ', ' + num, street: m.names[si], num, x, y, key: norm(m.names[si] + ' ' + (m.alt[si] || '') + ' ' + num)}));
  MAP = m; ALLMAPS.forEach(v => v.draw()); changed();
}).catch(() => {});

function nearestNode(x, y) { const n = MAP.graph.n; let bi = 0, bd = Infinity; for (let i = 0; i < n.length; i += 2) { const d = (n[i] - x) ** 2 + (n[i + 1] - y) ** 2; if (d < bd) { bd = d; bi = i / 2; } } return bi; }
const routeCache = {};
function route(from, to) {
  if (!MAP || !from || !to) return null;
  const k = [from.x, from.y, to.x, to.y].join(); if (routeCache[k]) return routeCache[k];
  const s = nearestNode(from.x, from.y), t = nearestNode(to.x, to.y), n = MAP.graph.n, N = n.length / 2;
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1); dist[s] = 0;
  const heap = [[0, s]];
  const push = it => { heap.push(it); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) { const [d, u] = pop(); if (u === t) break; if (d > dist[u]) continue; const a = MAP.adj[u];
    for (let j = 0; j < a.length; j += 2) { const v = a[j], nd = d + a[j + 1]; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); } } }
  const pts = [[to.x, to.y]]; for (let u = t; u !== -1; u = prev[u]) pts.push([n[2 * u], n[2 * u + 1]]); pts.push([from.x, from.y]); pts.reverse();
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return routeCache[k] = {pts, cum, len: cum[cum.length - 1]};
}
function along(r, f) { const L = r.len * Math.max(0, Math.min(1, f)); let i = 1; while (i < r.cum.length - 1 && r.cum[i] < L) i++; const seg = r.cum[i] - r.cum[i - 1] || 1, k = (L - r.cum[i - 1]) / seg; return [r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * k, r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * k]; }
function reverseGeo(x, y) {
  let best = null, bd = Infinity; for (const a of MAP.index) { const d = (a.x - x) ** 2 + (a.y - y) ** 2; if (d < bd) { bd = d; best = a; } }
  return best && bd < 70 * 70 ? {...best, x, y} : {label: 'Точка на карте' + (best ? ' возле: ' + best.label : ''), street: '', num: '', x, y, approx: true};
}
function searchAddr(q) { const t = norm(q).split(' ').filter(Boolean); if (!t.length || !MAP) return []; return MAP.index.filter(a => t.every(w => a.key.includes(w))).sort((a, b) => a.label.localeCompare(b.label, 'ru', {numeric: true})).slice(0, 7); }
const kmText = m => (m / 1000).toFixed(1).replace('.', ',') + ' км';
const rideMin = m => Math.max(4, Math.round(m / 250) + 3);

class MapView {
  constructor(cv, key) {
    this.cv = cv; this.key = key; this.ctx = cv.getContext('2d'); this.ptrs = new Map();
    const c = MAPCFG[key] ? MAPCFG[key]() : {};
    this.resize();
    if (mapViews[key]) Object.assign(this, mapViews[key]); else this.fit(c.fit || []);
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); this.moved = 0; });
    cv.addEventListener('pointermove', e => { if (!this.ptrs.has(e.pointerId)) return; const prevPts = [...this.ptrs.values()]; const old = this.ptrs.get(e.pointerId); this.ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (this.ptrs.size === 1) { this.cx -= (e.offsetX - old[0]) / this.s; this.cy -= (e.offsetY - old[1]) / this.s; this.moved += Math.abs(e.offsetX - old[0]) + Math.abs(e.offsetY - old[1]); }
      else if (this.ptrs.size === 2) { const now = [...this.ptrs.values()]; const d0 = Math.hypot(prevPts[0][0] - prevPts[1][0], prevPts[0][1] - prevPts[1][1]), d1 = Math.hypot(now[0][0] - now[1][0], now[0][1] - now[1][1]); if (d0 > 0) this.zoomAt(d1 / d0, (now[0][0] + now[1][0]) / 2, (now[0][1] + now[1][1]) / 2); this.moved += 99; }
      this.save(); this.draw(); });
    const up = e => { if (!this.ptrs.has(e.pointerId)) return; this.ptrs.delete(e.pointerId); if (this.moved < 6 && e.type === 'pointerup') this.tap(e.offsetX, e.offsetY); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); this.save(); this.draw(); }, {passive: false});
    ALLMAPS.add(this); this.draw();
  }
  resize() { const r = this.cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; this.w = r.width || 300; this.h = r.height || 200; this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr); this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  fit(pts) { if (!pts.length) pts = [[0, 0]]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const pad = 120, bw = Math.max(x1 - x0 + pad * 2, 500), bh = Math.max(y1 - y0 + pad * 2, 400); this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2; this.s = Math.min(this.w / bw, this.h / bh); this.save(); }
  save() { mapViews[this.key] = {cx: this.cx, cy: this.cy, s: this.s}; }
  zoomAt(k, px, py) { const ns = Math.max(0.04, Math.min(6, this.s * k)); const [wx, wy] = this.world(px, py); this.s = ns; this.cx = wx - (px - this.w / 2) / ns; this.cy = wy - (py - this.h / 2) / ns; }
  world(px, py) { return [this.cx + (px - this.w / 2) / this.s, this.cy + (py - this.h / 2) / this.s]; }
  scr(x, y) { return [(x - this.cx) * this.s + this.w / 2, (y - this.cy) * this.s + this.h / 2]; }
  tap(px, py) { const c = MAPCFG[this.key] ? MAPCFG[this.key]() : {}; for (const m of (c.markers || [])) { const [sx, sy] = this.scr(m.x, m.y); if (Math.hypot(sx - px, sy - py) < 20 && m.onTap) return m.onTap(); } if (c.onTap) c.onTap(...this.world(px, py)); }
  draw() {
    if (!this.cv.isConnected) { ALLMAPS.delete(this); return; }
    const ctx = this.ctx, cs = getComputedStyle(document.documentElement), V = n => cs.getPropertyValue(n).trim();
    ctx.fillStyle = V('--sunk'); ctx.fillRect(0, 0, this.w, this.h);
    if (!MAP) { ctx.fillStyle = V('--muted'); ctx.font = '600 13px Manrope,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Загружаем карту…', this.w / 2, this.h / 2); return; }
    const s = this.s, poly = (f, close) => { ctx.beginPath(); for (let i = 0; i < f.length; i += 2) { const x = (f[i] - this.cx) * s + this.w / 2, y = (f[i + 1] - this.cy) * s + this.h / 2; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } if (close) ctx.closePath(); };
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.fillStyle = V('--mint-soft'); MAP.green.forEach(f => { poly(f, true); ctx.fill(); });
    ctx.fillStyle = ctx.strokeStyle = V('--accent-soft'); MAP.water.forEach(f => { poly(f, true); ctx.fill(); }); ctx.lineWidth = Math.max(2, 6 * s); MAP.rivers.forEach(f => { poly(f); ctx.stroke(); });
    if (s > 0.25) { ctx.fillStyle = V('--line'); MAP.buildings.forEach(f => { poly(f, true); ctx.fill(); }); }
    const W = [14, 11, 8, 6, 2.5], MINW = [3, 2.5, 1.8, 1.2, .8];
    for (const pass of [0, 1]) for (let c = 4; c >= 0; c--) { MAP.roads.forEach(r => { if (r[0] !== c) return; const w = Math.max(MINW[c], W[c] * s);
      ctx.lineWidth = pass ? w : w + 2; ctx.strokeStyle = pass ? (c === 4 ? V('--line') : V('--surface')) : V('--line'); if (c === 4 && !pass) return; poly(r[2]); ctx.stroke(); }); }
    const cfg = MAPCFG[this.key] ? MAPCFG[this.key]() : {};
    if (cfg.route) { ctx.strokeStyle = V('--accent'); ctx.lineWidth = 5; ctx.setLineDash([]); poly(cfg.route.pts.flat()); ctx.stroke(); }
    if (s > 0.6) { ctx.font = '600 11px Manrope,sans-serif'; ctx.fillStyle = V('--muted'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const done = new Set();
      MAP.roads.forEach(r => { if (r[1] < 0 || r[0] > 2 || done.has(r[1])) return; const f = r[2]; let bi = -1, bl = 0;
        for (let i = 0; i + 3 < f.length; i += 2) { const l = Math.hypot(f[i + 2] - f[i], f[i + 3] - f[i + 1]); if (l > bl) { bl = l; bi = i; } }
        const name = MAP.names[r[1]].replace(/^ул\. /, ''), tw = ctx.measureText(name).width; if (bl * s < tw + 16) return;
        const [ax, ay] = this.scr(f[bi], f[bi + 1]), [bx, by] = this.scr(f[bi + 2], f[bi + 3]), mx = (ax + bx) / 2, my = (ay + by) / 2; if (mx < 0 || my < 0 || mx > this.w || my > this.h) return;
        let ang = Math.atan2(by - ay, bx - ax); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang); ctx.lineWidth = 3; ctx.strokeStyle = V('--sunk'); ctx.strokeText(name, 0, 0); ctx.fillText(name, 0, 0); ctx.restore(); done.add(r[1]); }); }
    (cfg.markers || []).forEach(m => { const [x, y] = this.scr(m.x, m.y); ctx.beginPath(); ctx.arc(x, y, m.r || 15, 0, 7); ctx.fillStyle = m.fill ? V(m.fill) : V('--surface'); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = V(m.stroke || '--accent'); ctx.stroke();
      if (m.icon) { ctx.font = '14px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.icon, x, y + 1); }
      if (m.label && s > 0.35) { ctx.font = '700 11px Manrope,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = V('--surface'); ctx.strokeText(m.label, x, y + (m.r || 15) + 10); ctx.fillStyle = V('--fg'); ctx.fillText(m.label, x, y + (m.r || 15) + 10); } });
    if (cfg.courier) { const p = cfg.courier(); if (p) { const [x, y] = this.scr(p[0], p[1]); ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = V('--coral'); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = V('--surface'); ctx.stroke(); } }
  }
}
function mapBox(key, cls = '', hint = '') {
  return `<div class="mapbox ${cls}"><canvas data-map="${key}" aria-label="Карта Рышкан"></canvas>${hint ? `<span class="maphint">${hint}</span>` : ''}<div class="zoom"><button data-a="mz" data-k="${key}" data-z="1.6" aria-label="Приблизить">+</button><button data-a="mz" data-k="${key}" data-z="0.62" aria-label="Отдалить">−</button></div><span class="attr">© OpenStreetMap</span></div>`;
}
function mountMaps() { document.querySelectorAll('canvas[data-map]').forEach(cv => { if (!cv._ctl && MAPCFG[cv.dataset.map]) cv._ctl = new MapView(cv, cv.dataset.map); }); }
window.addEventListener('resize', () => ALLMAPS.forEach(v => { v.resize(); v.draw(); }));
setInterval(() => ALLMAPS.forEach(v => { const c = MAPCFG[v.key] && MAPCFG[v.key](); if (c && c.animate) v.draw(); }), 120);

/* ================= state ================= */
const D = {uid:null, role:null, myShop:null, email:'', anon:true, status:'loading',
  shops:[], products:[], promos:[], orders:[], reviews:[], staff:[], credits:[], profile:null};
const isAdmin = () => D.role === 'admin';
const S = {role:'customer', view:'home', shopId:null, trackId:null, cat:'all', q:'', shopQ:'', sort:'pop', sec:'all',
  cart: ls.get('wv-cart', {shop:null, items:{}}), pay:'card', comment:'', tip:0, promoIn:'', promo:null, promoErr:'',
  storeShop:'all', adminTab:'products', adminShop:'', hint: !ls.get('wv-hint', false)};
const localId = ls.get('wv-local-id', null) || (() => { const id = 'local-' + uid6() + uid6(); ls.set('wv-local-id', id); return id; })();
const me = () => D.uid || localId;
const saveCart = () => ls.set('wv-cart', S.cart);

const getShop = id => D.shops.find(s => s.id === id);
const getProd = id => D.products.find(p => p.id === id);
const shopProds = id => D.products.filter(p => p.shop === id);
const loggedIn = () => !!(D.profile && D.profile.name && D.profile.phone);
const myAddr = () => { const p = D.profile; if (!p || !p.addresses || !p.addresses.length) return null; return p.addresses.find(a => a.id === p.addrId) || p.addresses[0]; };
const addrText = a => a ? [a.street, a.apt && 'кв. ' + a.apt, a.entrance && 'подъезд ' + a.entrance, a.floor && 'этаж ' + a.floor].filter(Boolean).join(', ') : '';

function shopRating(s) {
  const rs = D.reviews.filter(o => o.shop === s.id);
  const base = +s.rating || 4.5;
  return {value: (base * 10 + rs.reduce((a, o) => a + o.rating, 0)) / (10 + rs.length), count: rs.length + (+s.ratingCount || 0)};
}

const STATUS = {
  new:{label:'Новый', cust:'Ждём подтверждения магазина'},
  accepted:{label:'Собирается', cust:'Магазин собирает заказ'},
  ready:{label:'Готов к выдаче', cust:'Заказ собран, ищем курьера'},
  picked:{label:'В пути', cust:'Курьер везёт заказ'},
  delivered:{label:'Доставлен', cust:'Заказ доставлен. Приятного дня!'},
  cancelled:{label:'Отменён', cust:'Магазин отменил заказ'},
};
const FLOW = ['new','accepted','ready','picked','delivered'];

/* ================= data layer (Supabase) ================= */
const CFG = window.WAVERO_CONFIG || {};
const sb = (window.supabase && CFG.url && CFG.anonKey) ? window.supabase.createClient(CFG.url, CFG.anonKey, {auth:{persistSession:true, autoRefreshToken:true}}) : null;
let dirty = false;
function changed() { dirty = true; }
const ms = t => t ? Date.parse(t) : 0;
const mapOrder = r => ({...r, createdAt: ms(r.created_at), shopName: r.shop_name, courierId: r.courier_id || '', customerId: r.customer_id,
  customerName: r.customer_name, customerPhone: r.customer_phone, from: r.from_xy, to: r.to_xy, subtotal: +r.subtotal, delivery: +r.delivery,
  service: +r.service, tip: +r.tip, discount: +r.discount, total: +r.total});
const mapShop = r => ({...r, ratingCount: r.rating_count, fee: +r.fee, min: +r.min, rating: +r.rating});
const mapProd = r => ({...r, desc: r.descr, price: +r.price});
const mapReview = r => ({...r, createdAt: ms(r.created_at), customerName: r.name, shopName: r.shop_name});
const errMsg = e => (e && (e.message || e.error_description)) || 'Ошибка сети';

async function load(table) {
  if (table === 'shops') { const {data, error} = await sb.from('shops').select('*').order('sort'); if (error) throw error; D.shops = data.map(mapShop); }
  if (table === 'products') { const {data, error} = await sb.from('products').select('*').order('id'); if (error) throw error; D.products = data.map(mapProd); }
  if (table === 'promos') { const {data, error} = await sb.from('promos').select('*'); if (error) throw error; D.promos = data; }
  if (table === 'orders') { if (!D.uid) { D.orders = []; return; } const {data, error} = await sb.from('orders').select('*').order('created_at', {ascending:false}).limit(300); if (error) throw error; D.orders = data.map(mapOrder); }
  if (table === 'reviews') { const {data, error} = await sb.from('public_reviews').select('*').order('created_at', {ascending:false}).limit(500); if (!error) D.reviews = data.map(mapReview); }
  if (table === 'staff') { D.staff = []; if (isAdmin()) { const {data} = await sb.rpc('staff_list'); D.staff = data || []; } }
  changed();
}
const reloadT = {};
const reload = t => { clearTimeout(reloadT[t]); reloadT[t] = setTimeout(() => load(t).catch(e => console.warn(e)), 250); };

async function whoAmI() {
  const {data:{session}} = await sb.auth.getSession();
  const u = session && session.user;
  D.uid = u ? u.id : null; D.anon = !u || !!u.is_anonymous; D.email = u && u.email || '';
  D.role = null; D.myShop = null; D.profile = null;
  if (!u) return;
  const [st, pr] = await Promise.all([sb.from('staff').select('*').eq('user_id', u.id).maybeSingle(), sb.from('profiles').select('*').eq('id', u.id).maybeSingle()]);
  if (st.data) { D.role = st.data.role; D.myShop = st.data.shop; D.staffName = st.data.name; }
  if (pr.data) D.profile = {name: pr.data.name, phone: pr.data.phone, addresses: pr.data.addresses || [], addrId: pr.data.addr_id};
  if (!D.role && S.role !== 'customer') S.role = 'customer';
  if (D.role === 'store') S.storeShop = D.myShop || 'all';
}
async function ensureSession() {
  if (D.uid) return true;
  const {error} = await sb.auth.signInAnonymously();
  if (error) { toast('Не удалось начать сессию: ' + errMsg(error)); return false; }
  await whoAmI(); return true;
}

(async function init() {
  render();
  fetch('credits.json').then(r => r.json()).then(c => { D.credits = c; }).catch(() => {});
  if (!sb) { D.status = 'config'; render(); return; }
  try {
    await whoAmI();
    if (!D.uid) await ensureSession();
    await Promise.all(['shops', 'products', 'promos', 'orders', 'reviews', 'staff'].map(load));
    D.status = 'live';
  } catch (e) { console.warn(e); D.status = 'error'; }
  changed();
  sb.channel('wavero')
    .on('postgres_changes', {event:'*', schema:'public', table:'orders'}, () => { reload('orders'); reload('reviews'); })
    .on('postgres_changes', {event:'*', schema:'public', table:'products'}, () => reload('products'))
    .on('postgres_changes', {event:'*', schema:'public', table:'shops'}, () => reload('shops'))
    .on('postgres_changes', {event:'*', schema:'public', table:'promos'}, () => reload('promos'))
    .subscribe();
  setInterval(() => { if (document.visibilityState === 'visible') reload('orders'); }, 30000);
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') whoAmI().then(() => Promise.all(['orders', 'staff'].map(load))).then(changed); });
})();

async function saveProfile(p) {
  if (!(await ensureSession())) return;
  D.profile = p;
  const {error} = await sb.from('profiles').upsert({id: D.uid, name: p.name, phone: p.phone, addresses: p.addresses || [], addr_id: p.addrId || '', updated_at: new Date().toISOString()});
  if (error) toast('Не удалось сохранить профиль: ' + errMsg(error));
  render();
}
async function write(fn, okMsg) {
  try { const r = await fn(); if (r && r.error) throw r.error; if (okMsg) toast(okMsg); return r || true; }
  catch (e) { console.warn(e); toast(errMsg(e)); return false; }
}
async function setStatus(o, status) {
  const ok = await write(() => sb.rpc('set_order_status', {p_id: o.id, p_status: status}));
  if (ok) reload('orders'); return ok;
}

/* ================= render shell ================= */
function render() {
  const nNew = D.orders.filter(o => o.status === 'new').length;
  const nReady = D.orders.filter(o => o.status === 'ready' && !o.courierId).length;
  const roles = [['customer','Покупатель',0]];
  if (D.role === 'store' || isAdmin()) roles.push(['store','Магазин',nNew]);
  if (D.role === 'courier' || isAdmin()) roles.push(['courier','Курьер',nReady]);
  if (isAdmin()) roles.push(['admin','Админ',0]);
  $('#roles').hidden = roles.length < 2;
  $('#roles').innerHTML = roles.map(([r, l, n]) => `<button data-a="role" data-r="${r}" aria-pressed="${S.role === r}">${l}${n ? `<span class="badge">${n}</span>` : ''}</button>`).join('');
  $('#acct').innerHTML = loggedIn()
    ? `<button class="acct" data-a="nav" data-v="profile"><span class="ava">${esc((D.profile.name || '?')[0].toUpperCase())}</span>${esc(D.profile.name.split(' ')[0])}</button>`
    : `<button class="btn primary" data-a="login">Войти</button>`;
  let html;
  if (D.status === 'loading') html = `<div class="shops" style="padding-top:10px">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
  else if (D.status === 'config') html = `<div class="empty card"><div class="big">⚙️</div><h2>Сайт ещё не подключён к базе данных</h2><p class="muted" style="max-width:52ch;margin:0">Заполните адрес проекта Supabase и публичный ключ в файле config.js. Инструкция в README.md.</p></div>`;
  else if (D.status === 'error' || (D.status === 'timeout' && !D.shops.length)) html = `<div class="empty card"><div class="big">📡</div><h2>Не получается загрузить магазины</h2><p class="muted" style="margin:0">Проверьте интернет. Страница подключится сама, как только связь появится.</p></div>`;
  else html = S.role === 'customer' ? customerView() : S.role === 'store' ? storeView() : S.role === 'courier' ? courierView() : adminView();
  $('#main').innerHTML = (S.hint && S.role === 'customer' ? `<div class="notice"><p><b>WAVERO</b> привозит заказы из магазинов Рышкан. Выберите магазин, добавьте товары в корзину и укажите адрес.</p><button class="x" data-a="hidehint" aria-label="Скрыть">×</button></div>` : '') + html;
  mountMaps();
  const fl = 'class="btn ghost sm" style="padding:0;font-size:inherit;text-decoration:underline"';
  $('#foot').innerHTML = `WAVERO · доставка по Рышканам · Карта © участники OpenStreetMap · Фото: Wikimedia Commons · <button ${fl} data-a="credits">авторы фото</button> · ${D.anon ? `<button ${fl} data-a="staff">вход для сотрудников</button>` : `${esc(D.email)} · <button ${fl} data-a="signout">выйти</button>`}`;
}

/* ================= customer ================= */
const cartCount = () => Object.values(S.cart.items).reduce((a, b) => a + b, 0);
const cartLines = () => Object.entries(S.cart.items).map(([pid, q]) => ({p:getProd(pid), q})).filter(l => l.p);
const cartSub = () => cartLines().reduce((a, l) => a + l.p.price * l.q, 0);

function customerView() {
  const n = cartCount();
  const tabs = [['home','Магазины'],['cart','Корзина' + (n ? ` · ${n}` : '')],['orders','Мои заказы'],['profile', loggedIn() ? 'Профиль' : 'Вход']];
  const cur = S.view === 'shop' ? 'home' : S.view === 'track' ? 'orders' : S.view;
  const nav = `<nav class="subnav">${tabs.map(([v, l]) => `<button data-a="nav" data-v="${v}" ${cur === v ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>`;
  const v = {home:homeView, shop:shopView, cart:cartView, orders:ordersView, track:trackView, profile:profileView}[S.view] || homeView;
  return nav + v();
}

function addrBar() {
  const a = myAddr();
  return `<button class="addrbar" data-a="${loggedIn() ? 'addrpick' : 'login'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
    <span class="muted">Доставка:</span> <b>${a ? esc((a.label ? a.label + ' · ' : '') + a.street) : 'укажите адрес'}</b><span class="muted">▾</span></button>`;
}

function homeView() {
  const active = D.orders.filter(o => o.customerId === me() && !['delivered','cancelled'].includes(o.status));
  const cats = ['all', ...new Set(D.shops.map(s => s.cat))];
  const promos = D.promos.filter(p => p.active);
  const pop = D.products.filter(p => p.popular && p.stock !== false && getShop(p.shop) && !getShop(p.shop).closed);
  if (!D.shops.length) return addrBar() + `<div class="empty card"><div class="big">🏪</div><h2>Магазинов пока нет</h2><span class="muted">Добавьте первый магазин во вкладке «Админ»</span></div>`;
  return `${addrBar()}
    ${active.map(o => `<button class="live" data-a="track" data-id="${o.id}"><i class="dotp"></i>
      <span class="grow"><b>Заказ №${o.num} · ${esc(o.shopName)}</b><br><small class="muted">${custStatus(o)}</small></span>
      <span class="pill ${o.status}">${STATUS[o.status].label}</span></button>`).join('')}
    <input class="searchbox" id="q" type="search" placeholder="Найти магазин или товар" value="${esc(S.q)}" aria-label="Поиск">
    ${promos.length ? `<div class="banners">${promos.map(p => `<button class="banner ${['blue','coral','green'].includes(p.color) ? p.color : 'blue'}" data-a="usepromo" data-code="${esc(p.code)}"><b>${esc(p.title)}</b><span class="code">${esc(p.code)}</span></button>`).join('')}</div>` : ''}
    <div class="hscroll cats"><button class="chip" data-a="homemap" aria-pressed="${!!S.homeMap}">Карта</button>${cats.map(c => `<button class="chip" data-a="cat" data-c="${esc(c)}" aria-pressed="${S.cat === c}">${c === 'all' ? 'Все' : esc(c)}</button>`).join('')}</div>
    ${S.homeMap ? `<div style="margin-top:12px">${homeMapBox()}</div>` : ''}
    <div id="homeres">${homeResults()}</div>
    ${!S.q && pop.length ? `<div class="sec"><h2>Популярное</h2><span class="muted small">Чаще всего заказывают</span></div><div class="poprow">${pop.map(p => prodCard(p, true)).join('')}</div>` : ''}
    ${cartBar()}`;
}

function homeMapBox() {
  MAPCFG.home = () => {
    const shops = D.shops.filter(s => s.x != null && (S.cat === 'all' || s.cat === S.cat));
    const a = myAddr();
    const markers = shops.map(s => ({x:s.x, y:s.y, icon:s.icon, label:s.name, stroke:s.closed ? '--muted' : '--accent', onTap:() => s.closed ? toast(s.name + ': ' + s.closed) : go({view:'shop', shopId:s.id, sec:'all', shopQ:''})}));
    if (a && a.x != null) markers.push({x:a.x, y:a.y, icon:'🏠', fill:'--accent', label:'Вы'});
    return {markers, fit: markers.map(m => [m.x, m.y])};
  };
  return mapBox('home', 'tall', 'Нажмите на магазин, чтобы открыть');
}
function homeResults() {
  const q = S.q.trim().toLowerCase();
  const list = D.shops.filter(s => S.cat === 'all' || s.cat === S.cat).map(s => {
    const hits = q ? shopProds(s.id).filter(p => p.name.toLowerCase().includes(q)) : [];
    return {s, hits, ok: !q || s.name.toLowerCase().includes(q) || hits.length};
  }).filter(x => x.ok).sort((a, b) => (!!a.s.closed - !!b.s.closed) || (a.s.sort || 0) - (b.s.sort || 0));
  const prodHits = q ? D.products.filter(p => p.name.toLowerCase().includes(q) && getShop(p.shop) && !getShop(p.shop).closed) : [];
  return `
    ${q && prodHits.length ? `<div class="sec"><h2>Товары</h2><span class="muted small">${plural(prodHits.length,'совпадение','совпадения','совпадений')}</span></div><div class="poprow">${prodHits.map(p => prodCard(p, true)).join('')}</div>` : ''}
    <div class="sec"><h2>${q ? 'Магазины' : 'Магазины рядом'}</h2></div>
    ${list.length ? `<div class="shops">${list.map(({s, hits}) => { const r = shopRating(s); return `
      <button class="card shop ${s.closed ? 'closed' : ''}" data-a="shop" data-id="${s.id}" ${s.closed ? 'disabled' : ''}>
        ${ph(s, '', '')}
        <div class="body">
          <h3>${esc(s.name)}</h3>
          <div class="meta"><span class="star">★ ${r.value.toFixed(1)}</span><span>${esc(s.cat)}</span><span class="num">доставка ${fmt(s.fee)}</span></div>
          <div class="meta num">${esc(s.eta)} · заказ от ${fmt(s.min)}</div>
          ${hits.length ? `<div class="hit">Есть: ${hits.slice(0, 2).map(p => esc(p.name)).join(', ')}</div>` : ''}
        </div>
      </button>`; }).join('')}</div>` : `<div class="empty"><div class="big">🔍</div><b>Ничего не нашли</b><span class="muted">Попробуйте другое слово или категорию</span></div>`}`;
}

function stepper(pid) {
  const q = S.cart.items[pid] || 0;
  return q ? `<div class="qty"><button data-a="dec" data-id="${pid}" aria-label="Убрать одну">−</button><b class="num">${q}</b><button data-a="add" data-id="${pid}" aria-label="Добавить ещё">+</button></div>`
           : `<button class="add" data-a="add" data-id="${pid}" aria-label="В корзину">+</button>`;
}
function prodCard(p, showShop) {
  const s = getShop(p.shop) || {};
  const oos = p.stock === false;
  return `<div class="card prod ${oos ? 'oos' : ''}">
    ${p.popular && !showShop ? '<span class="tag hitb">Хит</span>' : ''}
    <button class="ph" style="--h:${+s.h || 220}" data-a="prod" data-id="${p.id}" aria-label="${esc(p.name)}"><span class="emo" aria-hidden="true">${esc(p.icon || '🛍️')}</span>${imgUrl(p.photo) ? `<img src="${imgUrl(p.photo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</button>
    <button class="nm" data-a="prod" data-id="${p.id}">${esc(p.name)}</button>
    <div class="muted small">${esc(p.unit)}${showShop ? ' · ' + esc(s.name || '') : ''}</div>
    <div class="foot"><span class="price num">${fmt(p.price)}</span>${oos ? '<span class="muted small" style="font-weight:700">Нет в наличии</span>' : stepper(p.id)}</div>
  </div>`;
}
function cartBar() {
  const n = cartCount();
  if (!n) return '';
  const s = getShop(S.cart.shop);
  return `<button class="cartbar" data-a="nav" data-v="cart"><span>Корзина${s ? ' · ' + esc(s.name) : ''}<small>${plural(n, 'товар', 'товара', 'товаров')}</small></span><span class="num">${fmt(cartSub())} →</span></button>`;
}

function shopView() {
  const s = getShop(S.shopId);
  if (!s) return `<div class="empty"><b>Магазин не найден</b><button class="btn" data-a="nav" data-v="home">К магазинам</button></div>`;
  const r = shopRating(s);
  const all = shopProds(s.id);
  const secs = [...new Set(all.map(p => p.section || 'Другое'))];
  const revs = D.orders.filter(o => o.shop === s.id && o.rating > 0).slice(0, 6);
  return `
    <button class="btn ghost back" data-a="nav" data-v="home">← Все магазины</button>
    ${ph(s, 'hero')}
    <div class="shophead"><div><h1>${esc(s.name)}</h1>
      <div class="meta" style="margin-top:6px;font-size:.9rem"><span class="star">★ ${r.value.toFixed(1)}</span><span>${plural(r.count, 'оценка', 'оценки', 'оценок')}</span><span>${esc(s.eta)}</span><span class="num">доставка ${fmt(s.fee)}</span><span class="num">заказ от ${fmt(s.min)}</span></div>
      ${s.address ? `<div class="muted small" style="margin-top:4px">${esc(s.address)}</div>` : ''}</div>
      ${revs.length ? `<a class="btn sm" href="#reviews">Отзывы</a>` : ''}</div>
    <div class="stickynav">
      <div class="hscroll">${['all', ...secs].map(c => `<button class="chip" data-a="sec" data-c="${esc(c)}" aria-pressed="${S.sec === c}">${c === 'all' ? 'Все товары' : esc(c)}</button>`).join('')}</div>
      <div class="toolsrow"><input id="shopq" class="searchbox" type="search" placeholder="Поиск в «${esc(s.name)}»" value="${esc(S.shopQ)}" aria-label="Поиск в магазине">
        <select id="sort" aria-label="Сортировка"><option value="pop" ${S.sort === 'pop' ? 'selected' : ''}>Сначала популярные</option><option value="cheap" ${S.sort === 'cheap' ? 'selected' : ''}>Сначала дешевле</option><option value="exp" ${S.sort === 'exp' ? 'selected' : ''}>Сначала дороже</option><option value="name" ${S.sort === 'name' ? 'selected' : ''}>По названию</option></select></div>
    </div>
    <div id="prodres">${shopProducts(s)}</div>
    ${revs.length ? `<div class="sec" id="reviews"><h2>Отзывы</h2><span class="muted small">★ ${r.value.toFixed(1)} · ${plural(r.count, 'оценка', 'оценки', 'оценок')}</span></div>
      <div class="reviews">${revs.map(o => `<div class="card review"><div class="row"><b>${esc((o.customerName || 'Покупатель').split(' ')[0])}</b><span class="star">${'★'.repeat(o.rating)}<span style="color:var(--line)">${'★'.repeat(5 - o.rating)}</span></span><span class="muted small" style="margin-left:auto">${dmy(o.createdAt)}</span></div>${o.review ? `<div>${esc(o.review)}</div>` : ''}${(o.tags || []).length ? `<div class="chipset">${o.tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div>` : ''}
    ${cartBar()}`;
}
function shopProducts(s) {
  const q = S.shopQ.trim().toLowerCase();
  let list = shopProds(s.id).filter(p => (S.sec === 'all' || (p.section || 'Другое') === S.sec) && (!q || p.name.toLowerCase().includes(q)));
  const cmp = {pop:(a, b) => (!!b.popular - !!a.popular) || a.name.localeCompare(b.name, 'ru'), cheap:(a, b) => a.price - b.price, exp:(a, b) => b.price - a.price, name:(a, b) => a.name.localeCompare(b.name, 'ru')}[S.sort];
  list.sort((a, b) => ((a.stock === false) - (b.stock === false)) || cmp(a, b));
  if (!list.length) return `<div class="empty"><div class="big">🔍</div><b>Таких товаров нет</b></div>`;
  if (S.sec !== 'all' || q || S.sort !== 'pop') return `<div class="prods" style="margin-top:12px">${list.map(p => prodCard(p)).join('')}</div>`;
  const secs = [...new Set(shopProds(s.id).map(p => p.section || 'Другое'))].filter(sec => list.some(p => (p.section || 'Другое') === sec));
  return secs.map(sec => `<div class="sec"><h2>${esc(sec)}</h2></div><div class="prods">${list.filter(p => (p.section || 'Другое') === sec).map(p => prodCard(p)).join('')}</div>`).join('');
}

function calcTotals() {
  const s = getShop(S.cart.shop); const sub = cartSub();
  if (!s) return null;
  let delivery = +s.fee || 0;
  const service = Math.max(3, Math.round(sub * 0.03));
  let discount = 0, promoNote = '';
  const p = S.promo && D.promos.find(x => x.code === S.promo && x.active);
  if (p) {
    if (p.shop && p.shop !== s.id) promoNote = 'Промокод действует только в «' + ((getShop(p.shop) || {}).name || 'другом магазине') + '»';
    else if (sub < (+p.min || 0)) promoNote = 'Промокод работает от ' + fmt(p.min);
    else if (p.type === 'percent') discount = Math.round(sub * (+p.value || 0) / 100);
    else if (p.type === 'fixed') discount = Math.min(sub, +p.value || 0);
    else if (p.type === 'delivery') { discount = delivery; }
  }
  const tip = S.tip;
  return {s, sub, delivery, service, discount, tip, promo: discount ? p.code : '', promoNote, total: sub + delivery + service + tip - discount};
}

function cartView() {
  if (!cartCount()) return `<div class="empty"><div class="big">🛍️</div><h2>Корзина пуста</h2><span class="muted">Выберите магазин и добавьте товары</span><button class="btn primary" data-a="nav" data-v="home">К магазинам</button></div>`;
  const T = calcTotals(); const s = T.s; const short = (+s.min || 0) - T.sub;
  const a = myAddr();
  return `<div class="two">
    <section class="card pad">
      <div class="sec" style="margin-top:0"><h2>${esc(s.name)}</h2><button class="btn ghost danger sm" data-a="clear">Очистить</button></div>
      ${cartLines().map(({p, q}) => `
        <div class="line">${ph({...p, h:s.h})}
          <div class="grow"><b>${esc(p.name)}</b><div class="muted num small">${esc(p.unit)} · ${fmt(p.price)}</div>${p.stock === false ? '<div class="err">Закончился, уберите из корзины</div>' : ''}</div>
          ${stepper(p.id)}<b class="num" style="min-width:70px;text-align:right">${fmt(p.price * q)}</b></div>`).join('')}
      <button class="btn ghost" data-a="shop" data-id="${s.id}" style="margin-top:6px">+ Добавить ещё</button>
    </section>
    <section class="card pad">
      <h2 style="margin-bottom:14px">Оформление</h2>
      <div class="field"><span>Адрес доставки</span>
        ${loggedIn() ? `<button class="btn" data-a="addrpick" style="justify-content:space-between;text-align:left;white-space:normal">${a ? esc(addrText(a)) : 'Добавить адрес'}<span class="muted">Изменить</span></button>` : `<button class="btn" data-a="login">Войдите, чтобы указать адрес</button>`}</div>
      <div class="field"><span>Оплата</span><div class="opts">
        <label><input type="radio" name="pay" value="card" ${S.pay === 'card' ? 'checked' : ''}> Картой онлайн</label>
        <label><input type="radio" name="pay" value="cash" ${S.pay === 'cash' ? 'checked' : ''}> Наличными</label></div></div>
      <div class="field"><span>Промокод</span><div class="promo"><input type="text" id="promo" value="${esc(S.promoIn)}" placeholder="Например, WAVE15" autocomplete="off"><button class="btn" data-a="promo">Применить</button></div>
        ${S.promoErr ? `<div class="err">${esc(S.promoErr)}</div>` : T.promoNote ? `<div class="err">${esc(T.promoNote)}</div>` : T.discount ? `<div class="small" style="color:var(--mint);font-weight:700">Промокод ${esc(T.promo)} применён</div>` : ''}</div>
      <div class="field"><span>Чаевые курьеру</span><div class="tips">${[0, 5, 10, 20].map(v => `<button data-a="tip" data-v="${v}" aria-pressed="${S.tip === v}">${v ? v + ' лей' : 'Без'}</button>`).join('')}</div></div>
      <label class="field"><span>Комментарий курьеру</span><textarea id="comment" placeholder="Домофон, ориентир, позвонить заранее">${esc(S.comment)}</textarea></label>
      <div class="sum num">
        <div><span>Товары</span><span>${fmt(T.sub)}</span></div>
        <div><span>Доставка</span><span>${fmt(T.delivery)}</span></div>
        <div><span>Сервисный сбор</span><span>${fmt(T.service)}</span></div>
        ${T.tip ? `<div><span>Чаевые</span><span>${fmt(T.tip)}</span></div>` : ''}
        ${T.discount ? `<div class="disc"><span>Скидка</span><span>−${fmt(T.discount)}</span></div>` : ''}
        <div class="tot"><span>Итого</span><span>${fmt(T.total)}</span></div>
      </div>
      <div style="margin-top:14px">${short > 0 ? `<div class="warn">Добавьте товаров ещё на ${fmt(short)}: минимальный заказ здесь ${fmt(s.min)}</div>` : ''}
      <button class="btn primary block" data-a="place" ${short > 0 ? 'disabled' : ''}>${loggedIn() ? 'Заказать за ' + fmt(T.total) : 'Войти и заказать'}</button></div>
    </section></div>`;
}

function custStatus(o) {
  if (o.status === 'ready' && o.courierId) return 'Курьер ' + esc(o.courier) + ' едет в магазин';
  return STATUS[o.status].cust;
}
function ordersView() {
  const mine = D.orders.filter(o => o.customerId === me());
  if (!mine.length) return `<div class="empty"><div class="big">📦</div><h2>Заказов пока нет</h2><span class="muted">Здесь появятся ваши заказы и их статус</span><button class="btn primary" data-a="nav" data-v="home">Сделать первый заказ</button></div>`;
  return `<div class="orders">${mine.map(o => { const s = getShop(o.shop) || {}; return `
    <button class="card orow" data-a="track" data-id="${o.id}">${ph(s)}
      <div class="grow"><b>№${o.num} · ${esc(o.shopName)}</b><div class="muted num small">${dmy(o.createdAt)}, ${hhmm(o.createdAt)} · ${fmt(o.total)}</div>
      ${o.status === 'delivered' && !o.rating ? '<div class="small" style="color:var(--accent);font-weight:700">Оцените заказ</div>' : ''}</div>
      <span class="pill ${o.status}">${STATUS[o.status].label}</span></button>`; }).join('')}</div>`;
}

const PICK_MS = 14000;
function trackView() {
  const o = D.orders.find(x => x.id === S.trackId);
  if (!o) return `<div class="empty"><b>Заказ не найден</b><button class="btn" data-a="nav" data-v="orders">К заказам</button></div>`;
  const s = getShop(o.shop) || {};
  const idx = FLOW.indexOf(o.status), cancelled = o.status === 'cancelled';
  const T = o.t || {};
  const st = [
    ['new','Заказ оформлен','Магазин получил заказ', T.new],
    ['accepted','Магазин собирает','Проверяем наличие и упаковываем', T.accepted],
    ['ready','Заказ собран', o.courierId ? 'Курьер ' + o.courier + ' едет в магазин' : 'Ищем курьера', T.ready],
    ['picked','Курьер в пути','Забрал заказ и едет к вам', T.picked],
    ['delivered','Доставлен','Заказ у вас', T.delivered]];
  const steps = st.map(([k, a, b, t], i) => {
    const cls = cancelled ? (k === 'new' ? 'done' : '') : (i < idx || o.status === 'delivered') ? 'done' : i === idx ? 'now' : '';
    return `<li class="${cls}"><span class="mk"></span><div><b>${a}</b><small class="muted">${esc(b)}</small></div><small class="num muted">${hhmm(t)}</small></li>`;
  }).join('');
  const showCourier = o.courierId && ['ready','picked','delivered'].includes(o.status);
  return `<div class="two">
    <section class="card pad" style="display:grid;gap:16px">
      <div><div class="eyebrow">Заказ №${o.num} · ${esc(o.shopName)}</div>
        <div class="status-big">${custStatus(o)}</div>
        <div class="muted">${o.status === 'delivered' ? 'Доставлен в ' + hhmm(T.delivered) : cancelled ? (o.pay === 'card' ? 'Деньги вернутся на карту в течение 1–3 дней' : 'Оплата не списана') : 'Ожидаемое время: ' + esc(s.eta || '30–45 мин')}</div></div>
      ${trackMap(o, s)}
      ${showCourier ? `<div class="courier"><span class="ava">${esc((o.courier || '?')[0])}</span><div class="grow"><b>${esc(o.courier)}</b><div class="muted small">Курьер WAVERO · на велосипеде</div></div><span class="muted small num">+373 69 ${String(o.num).slice(-6).replace(/(\d{3})(\d{3})/, '$1 $2')}</span></div>` : ''}
      <ol class="steps">${steps}</ol>
      ${o.status === 'delivered' ? (o.rating ? `<div class="card pad" style="background:var(--sunk);border:0"><b>Ваша оценка: <span class="star">${'★'.repeat(o.rating)}</span></b>${o.review ? `<div class="muted">${esc(o.review)}</div>` : ''}</div>` : `<button class="btn primary block" data-a="rate" data-id="${o.id}">Оценить заказ</button>`) : ''}
    </section>
    <section class="card pad">
      <h2 style="margin-bottom:8px">Состав заказа</h2>
      ${(o.items || []).map(i => { const p = getProd(i.pid) || {icon:'🛍️', name:i.name}; return `<div class="line">${ph({...p, h:s.h})}<div class="grow"><b>${esc(i.name)}</b><div class="muted num small">${i.qty} × ${fmt(i.price)}</div></div><b class="num">${fmt(i.qty * i.price)}</b></div>`; }).join('')}
      <div class="sum num" style="margin-top:10px">
        <div><span>Доставка</span><span>${fmt(o.delivery)}</span></div>
        <div><span>Сервисный сбор</span><span>${fmt(o.service)}</span></div>
        ${o.tip ? `<div><span>Чаевые</span><span>${fmt(o.tip)}</span></div>` : ''}
        ${o.discount ? `<div class="disc"><span>Скидка ${esc(o.promo)}</span><span>−${fmt(o.discount)}</span></div>` : ''}
        <div class="tot"><span>Итого · ${o.pay === 'card' ? 'картой' : 'наличными'}</span><span>${fmt(o.total)}</span></div></div>
      <p class="muted small" style="margin:12px 0">Адрес: ${esc(o.address)}${o.comment ? '<br>Комментарий: ' + esc(o.comment) : ''}</p>
      ${['delivered','cancelled'].includes(o.status) ? `<button class="btn block" data-a="repeat" data-id="${o.id}">Повторить заказ</button>` : `<button class="btn block" data-a="nav" data-v="home">Продолжить покупки</button>`}
    </section></div>`;
}
function trackCfg(oid) {
  return () => {
    const o = D.orders.find(x => x.id === oid); if (!o || !o.from || !o.to) return {};
    const s = getShop(o.shop) || {}; const r = route(o.from, o.to);
    const dur = rideMin(r ? r.len : 2000) * 60000;
    return {route: r, fit: r ? r.pts : [[o.from.x, o.from.y], [o.to.x, o.to.y]], animate: o.status === 'picked',
      markers: [{x:o.from.x, y:o.from.y, icon:s.icon || '🏪', label:o.shopName}, {x:o.to.x, y:o.to.y, icon:'🏠', fill:'--accent', label:'Вы'}],
      courier: () => !r ? null : o.status === 'picked' ? along(r, Math.min(0.96, (Date.now() - ((o.t || {}).picked || Date.now())) / dur)) : o.status === 'delivered' ? along(r, 1) : null};
  };
}
function trackMap(o, s) {
  if (!o.from || !o.to) return routeSvg(o, s);
  MAPCFG['trk-' + o.id] = trackCfg(o.id);
  const r = route(o.from, o.to);
  return `${mapBox('trk-' + o.id)}${r ? `<div class="routeinfo"><span>Маршрут <b>${kmText(r.len)}</b></span><span>Курьеру в пути <b>~${rideMin(r.len)} мин</b></span></div>` : ''}`;
}
function routeSvg(o, s) {
  return `<svg class="route" viewBox="0 0 340 150" role="img" aria-label="Курьер на маршруте от магазина к вам">
    <g stroke="var(--line)" stroke-width="10" stroke-linecap="round" fill="none">
      <path d="M-10 40H350M-10 112H350M70 -10V160M190 -10V160M290 -10V160"/></g>
    <g fill="var(--surface)" opacity=".8"><rect x="84" y="52" width="92" height="46" rx="6"/><rect x="204" y="52" width="72" height="46" rx="6"/><rect x="10" y="52" width="46" height="46" rx="6"/><rect x="204" y="-8" width="72" height="36" rx="6"/><rect x="84" y="124" width="92" height="36" rx="6"/></g>
    <path id="rp" d="M70 112V40H190V112H290V60" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 8"/>
    <circle cx="70" cy="112" r="14" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.5"/><text x="70" y="117" text-anchor="middle" font-size="13">${esc(s.icon || '🏪')}</text>
    <circle cx="290" cy="52" r="14" fill="var(--accent)"/><text x="290" y="57" text-anchor="middle" font-size="12">🏠</text>
    <circle id="cdot" r="8" fill="var(--coral)" stroke="var(--surface)" stroke-width="3" cx="70" cy="112" ${['picked','delivered'].includes(o.status) ? '' : 'visibility="hidden"'} data-status="${o.status}" data-t="${(o.t || {}).picked || 0}"/>
  </svg>`;
}

function profileView() {
  if (!loggedIn()) return `<div class="empty card"><div class="big">👋</div><h2>Войдите в WAVERO</h2><span class="muted">Сохраним ваши адреса и историю заказов</span><button class="btn primary" data-a="login">Войти по номеру телефона</button></div>`;
  const p = D.profile;
  const mine = D.orders.filter(o => o.customerId === me());
  const spent = mine.filter(o => o.status === 'delivered').reduce((a, o) => a + o.total, 0);
  return `<div class="two">
    <section class="card pad">
      <div class="row" style="margin-bottom:16px"><span class="ava" style="width:52px;height:52px;font-size:1.3rem">${esc(p.name[0].toUpperCase())}</span><div class="grow"><h2>${esc(p.name)}</h2><div class="muted num">${esc(p.phone)}</div></div><button class="btn sm" data-a="editname">Изменить</button></div>
      <div class="stats" style="grid-template-columns:1fr 1fr"><div class="card stat"><span class="eyebrow">Заказов</span><b>${mine.length}</b></div><div class="card stat"><span class="eyebrow">Потрачено</span><b>${fmt(spent)}</b></div></div>
      <button class="btn danger" data-a="logout">Выйти из аккаунта</button>
    </section>
    <section class="card pad">
      <div class="sec" style="margin-top:0"><h2>Мои адреса</h2><button class="btn sm primary" data-a="addaddr">+ Адрес</button></div>
      ${(p.addresses || []).length ? (p.addresses).map(a => `<div class="line"><div class="grow"><b>${esc(a.label || 'Адрес')}</b>${a.id === (myAddr() || {}).id ? ' <span class="pill delivered">основной</span>' : ''}<div class="muted small">${esc(addrText(a))}</div></div>
        ${a.id !== (myAddr() || {}).id ? `<button class="btn sm" data-a="mainaddr" data-id="${a.id}">Сделать основным</button>` : ''}<button class="btn sm ghost" data-a="editaddr" data-id="${a.id}">Изменить</button></div>`).join('') : '<p class="muted">Адресов пока нет</p>'}
    </section></div>`;
}

/* ================= store ================= */
function storeView() {
  const f = S.storeShop;
  const list = D.orders.filter(o => f === 'all' || o.shop === f);
  const today = new Date().setHours(0, 0, 0, 0);
  const live = list.filter(o => o.status !== 'cancelled' && o.createdAt >= today);
  const rev = live.reduce((a, o) => a + o.subtotal, 0);
  const rated = list.filter(o => o.rating > 0);
  const cols = [['new','Новые'],['accepted','Собираются'],['ready','Готовы к выдаче']];
  const card = o => `
    <div class="card ocard">
      <div class="hd"><b>№${o.num}</b><small class="muted num">${hhmm(o.createdAt)} · ${ago((o.t || {})[o.status] || o.createdAt)}</small></div>
      ${f === 'all' ? `<small class="muted">${esc(o.shopName)}</small>` : ''}
      <ul>${(o.items || []).map(i => `<li class="num">${i.qty} × ${esc(i.name)}</li>`).join('')}</ul>
      ${o.comment ? `<small class="muted">«${esc(o.comment)}»</small>` : ''}
      <small class="muted">${esc(o.customerName || 'Покупатель')} · ${esc(o.customerPhone || '')}</small>
      <div class="hd"><span class="muted small">${o.pay === 'card' ? 'Оплачен картой' : 'Наличные курьеру'}</span><b class="num">${fmt(o.subtotal)}</b></div>
      ${o.status === 'new' ? `<div class="acts"><button class="btn primary sm" data-a="st" data-id="${o.id}" data-s="accepted">Принять</button><button class="btn danger sm" data-a="st" data-id="${o.id}" data-s="cancelled">Отклонить</button></div>` : ''}
      ${o.status === 'accepted' ? `<div class="acts"><button class="btn primary sm" data-a="st" data-id="${o.id}" data-s="ready">Собран, готов к выдаче</button></div>` : ''}
      ${o.status === 'ready' ? `<small class="muted">${o.courierId ? 'Курьер ' + esc(o.courier) + ' едет за заказом' : 'Ищем курьера'}</small>` : ''}
    </div>`;
  const sel = getShop(f);
  return `
    <div class="toolbar"><label class="field"><span>Магазин</span><select id="storeShop" ${D.role === 'store' ? 'disabled' : ''}><option value="all">Все магазины</option>${D.shops.map(s => `<option value="${s.id}" ${f === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
</div>
    <div class="stats">
      <div class="card stat"><span class="eyebrow">Заказов сегодня</span><b>${live.length}</b></div>
      <div class="card stat"><span class="eyebrow">Выручка сегодня</span><b>${fmt(rev)}</b></div>
      <div class="card stat"><span class="eyebrow">Средний чек</span><b>${fmt(live.length ? rev / live.length : 0)}</b></div>
      <div class="card stat"><span class="eyebrow">Оценка</span><b>★ ${rated.length ? (rated.reduce((a, o) => a + o.rating, 0) / rated.length).toFixed(1) : '—'}</b></div>
    </div>
    <div class="kanban">${cols.map(([st, l]) => { const os = list.filter(o => o.status === st).sort((a, b) => a.createdAt - b.createdAt); return `
      <div class="col"><header><h3>${l}</h3><span class="pill ${st}">${os.length}</span></header>${os.length ? os.map(card).join('') : '<div class="colempty">Пусто</div>'}</div>`; }).join('')}</div>
    <div class="sec"><h2>Наличие товаров</h2><span class="muted small">${sel ? 'Выключенные товары покупатели видят как «Нет в наличии»' : 'Выберите магазин, чтобы управлять наличием'}</span></div>
    ${sel ? `<div class="assort">${shopProds(f).map(p => `<div class="card arow">${ph({...p, h:sel.h})}<div class="grow"><b class="small">${esc(p.name)}</b><div class="muted num small">${fmt(p.price)}</div></div>
      <label class="switch"><input type="checkbox" data-a="stock" data-id="${p.id}" ${p.stock === false ? '' : 'checked'} aria-label="В наличии: ${esc(p.name)}"></label></div>`).join('')}</div>` : ''}
    ${rated.length ? `<div class="sec"><h2>Последние отзывы</h2></div><div class="reviews">${rated.slice(0, 6).map(o => `<div class="card review"><div class="row"><span class="star">${'★'.repeat(o.rating)}</span><span class="muted small">№${o.num} · ${esc(o.shopName)}</span></div>${o.review ? esc(o.review) : '<span class="muted">Без комментария</span>'}</div>`).join('')}</div>` : ''}`;
}

/* ================= courier ================= */
function courierView() {
  const mineAll = D.orders.filter(o => o.courierId === me());
  const cur = mineAll.find(o => ['ready','picked'].includes(o.status));
  const today = new Date().setHours(0, 0, 0, 0);
  const done = mineAll.filter(o => o.status === 'delivered' && (o.t || {}).delivered >= today);
  const avail = D.orders.filter(o => ['accepted','ready'].includes(o.status) && !o.courierId);
  const job = (o, current) => { const s = getShop(o.shop) || {}; return `
    <div class="card job ${current ? 'current' : ''}">
      <div class="row"><b>№${o.num}</b>${o.from && o.to && route(o.from, o.to) ? `<span class="muted small">${kmText(route(o.from, o.to).len)}</span>` : ''}<span class="grow"></span><span class="pill ${o.status}">${o.status === 'accepted' ? 'Собирается' : o.status === 'ready' ? (current ? 'Заберите в магазине' : 'Готов') : 'Везёте'}</span></div>
      <div class="leg"><i></i><div><b>${esc(o.shopName)}</b><div class="muted small">${esc(s.address || 'Забрать заказ')}</div></div>
        <i class="h"></i><div><b>${esc(o.address)}</b><div class="muted small">${esc(o.customerName || '')} · ${esc(o.customerPhone || '')}${o.comment ? '<br>' + esc(o.comment) : ''}</div></div></div>
      ${current && o.from && o.to ? (MAPCFG['trk-' + o.id] = trackCfg(o.id), mapBox('trk-' + o.id)) : ''}
      <div class="row"><span class="muted small grow">${o.pay === 'cash' ? 'Взять наличными ' + fmt(o.total) : 'Оплачен онлайн'}</span><b class="num">+${fmt((o.delivery || 0) + (o.tip || 0))}</b></div>
      ${current ? (o.status === 'ready' ? `<button class="btn primary block" data-a="pickup" data-id="${o.id}">Забрал заказ</button>` : `<button class="btn primary block" data-a="deliver" data-id="${o.id}">Доставил</button>`)
        : `<button class="btn primary block" data-a="take" data-id="${o.id}" ${cur ? 'disabled title="Сначала завершите текущую доставку"' : ''}>Взять заказ</button>`}
    </div>`; };
  return `
    <div class="stats">
      <div class="card stat"><span class="eyebrow">Заработано сегодня</span><b>${fmt(done.reduce((a, o) => a + (o.delivery || 0) + (o.tip || 0), 0))}</b></div>
      <div class="card stat"><span class="eyebrow">Из них чаевые</span><b>${fmt(done.reduce((a, o) => a + (o.tip || 0), 0))}</b></div>
      <div class="card stat"><span class="eyebrow">Доставок сегодня</span><b>${done.length}</b></div>
      <div class="card stat"><span class="eyebrow">Статус</span><b style="color:var(--ok)">${cur ? 'На заказе' : 'На линии'}</b></div>
    </div>
    ${cur ? `<div class="sec" style="margin-top:0"><h2>Текущая доставка</h2></div><div class="jobs">${job(cur, true)}</div>` : ''}
    <div class="sec"><h2>Доступные заказы</h2><span class="muted small">Заказы, которые магазины принимают или уже собрали</span></div>
    ${avail.length ? `<div class="jobs">${avail.map(o => job(o, false)).join('')}</div>` : `<div class="card empty"><div class="big">🚲</div><b>Свободных заказов нет</b><span class="muted">Новые появятся, как только магазин примет заказ</span></div>`}`;
}

/* ================= admin ================= */
function adminView() {
  const tabs = [['products','Товары'],['shops','Магазины'],['promos','Промокоды'],['staff','Сотрудники']];
  const nav = `<nav class="subnav">${tabs.map(([v, l]) => `<button data-a="atab" data-v="${v}" ${S.adminTab === v ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>`;
  if (S.adminTab === 'shops') return nav + `
    <div class="sec" style="margin-top:0"><h2>Магазины · ${D.shops.length}</h2><button class="btn primary sm" data-a="editshop">+ Магазин</button></div>
    <div class="tablewrap"><table><thead><tr><th></th><th>Название</th><th>Категория</th><th>Доставка</th><th>Мин. заказ</th><th>Время</th><th>Статус</th><th></th></tr></thead><tbody>
    ${D.shops.map(s => `<tr><td>${ph(s)}</td><td><b>${esc(s.name)}</b><div class="muted small">${esc(s.address || '')}</div></td><td>${esc(s.cat)}</td><td class="num">${fmt(s.fee)}</td><td class="num">${fmt(s.min)}</td><td>${esc(s.eta)}</td><td>${s.closed ? `<span class="pill cancelled">${esc(s.closed)}</span>` : '<span class="pill delivered">Открыт</span>'}</td><td><button class="btn sm" data-a="editshop" data-id="${s.id}">Изменить</button></td></tr>`).join('')}
    </tbody></table></div>`;
  if (S.adminTab === 'staff') return nav + `
    <div class="card pad" style="margin-bottom:16px"><h2 style="margin-bottom:6px">Выдать права</h2>
      <p class="muted small" style="margin:0 0 12px">Сотрудник сначала регистрируется через «Вход для сотрудников» внизу сайта, затем вы выдаёте ему роль по email.</p>
      <div class="grid2"><label class="field"><span>Email</span><input type="text" id="st-email" inputmode="email"></label><label class="field"><span>Имя</span><input type="text" id="st-name"></label></div>
      <div class="grid2"><label class="field"><span>Роль</span><select id="st-role"><option value="store">Магазин</option><option value="courier">Курьер</option><option value="admin">Администратор</option></select></label>
        <label class="field" id="st-shopwrap"><span>Магазин</span><select id="st-shop">${D.shops.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label></div>
      <button class="btn primary" data-a="addstaff">Выдать права</button></div>
    <div class="tablewrap"><table><thead><tr><th>Email</th><th>Имя</th><th>Роль</th><th>Магазин</th><th></th></tr></thead><tbody>
    ${D.staff.map(x => `<tr><td>${esc(x.email)}</td><td>${esc(x.name)}</td><td>${({admin:'Администратор', store:'Магазин', courier:'Курьер'})[x.role] || esc(x.role)}</td><td>${esc((getShop(x.shop) || {}).name || '—')}</td><td>${x.user_id === D.uid ? '<span class="muted small">это вы</span>' : `<button class="btn sm danger" data-a="delstaff" data-id="${x.user_id}">Снять права</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Сотрудников пока нет</td></tr>'}
    </tbody></table></div>`;
  if (S.adminTab === 'promos') return nav + `
    <div class="sec" style="margin-top:0"><h2>Промокоды · ${D.promos.length}</h2><button class="btn primary sm" data-a="editpromo">+ Промокод</button></div>
    <div class="tablewrap"><table><thead><tr><th>Код</th><th>Баннер</th><th>Скидка</th><th>От суммы</th><th>Магазин</th><th>Активен</th><th></th></tr></thead><tbody>
    ${D.promos.map(p => `<tr><td><b>${esc(p.code)}</b></td><td>${esc(p.title)}</td><td>${p.type === 'percent' ? (+p.value) + '%' : p.type === 'fixed' ? fmt(p.value) : 'Бесплатная доставка'}</td><td class="num">${fmt(p.min)}</td><td>${p.shop ? esc((getShop(p.shop) || {}).name || '—') : 'Все'}</td>
      <td><label class="switch"><input type="checkbox" data-a="promoactive" data-id="${p.id}" ${p.active ? 'checked' : ''} aria-label="Активен ${esc(p.code)}"></label></td><td><button class="btn sm" data-a="editpromo" data-id="${p.id}">Изменить</button></td></tr>`).join('')}
    </tbody></table></div>`;
  const sid = S.adminShop || (D.shops[0] || {}).id || '';
  const s = getShop(sid) || {};
  return nav + `
    <div class="toolbar"><label class="field"><span>Магазин</span><select id="adminShop">${D.shops.map(x => `<option value="${x.id}" ${x.id === sid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <button class="btn primary" data-a="editprod" ${sid ? '' : 'disabled'} style="margin-bottom:12px">+ Товар</button></div>
    <div class="tablewrap"><table><thead><tr><th>Фото</th><th>Товар</th><th>Раздел</th><th>Цена</th><th>Хит</th><th>В наличии</th><th></th></tr></thead><tbody>
    ${shopProds(sid).map(p => `<tr><td>${ph({...p, h:s.h})}</td><td><b>${esc(p.name)}</b><div class="muted small">${esc(p.unit)}</div></td><td>${esc(p.section || '')}</td><td class="num">${fmt(p.price)}</td><td>${p.popular ? '<span class="tag">Хит</span>' : ''}</td>
      <td><label class="switch"><input type="checkbox" data-a="stock" data-id="${p.id}" ${p.stock === false ? '' : 'checked'} aria-label="В наличии: ${esc(p.name)}"></label></td><td><button class="btn sm" data-a="editprod" data-id="${p.id}">Изменить</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Товаров пока нет</td></tr>'}
    </tbody></table></div>`;
}

/* ================= dialogs ================= */
const dlg = $('#dlg');
function openDlg(html) { $('#dlgbody').innerHTML = html; if (!dlg.open) dlg.showModal(); mountMaps(); const f = dlg.querySelector('input:not([type=hidden]),textarea'); if (f) setTimeout(() => f.focus(), 30); }
function closeDlg() { if (dlg.open) dlg.close(); }
dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(); });
const dhead = t => `<div class="dhead"><h2>${t}</h2><button class="x" data-a="close" aria-label="Закрыть">×</button></div>`;
const val = id => (document.getElementById(id) || {}).value || '';

function loginDlg(msg = '') {
  const p = D.profile || {};
  openDlg(`${dhead(loggedIn() ? 'Имя и телефон' : 'Вход в WAVERO')}
    <p class="muted" style="margin:0 0 12px">Телефон нужен курьеру и магазину, чтобы связаться с вами по заказу.</p>
    <label class="field"><span>Имя</span><input type="text" id="l-name" value="${esc(p.name || '')}" autocomplete="given-name"></label>
    <label class="field"><span>Номер телефона</span><input type="tel" id="l-phone" placeholder="+373 69 123 456" value="${esc(p.phone || '+373 ')}" autocomplete="tel"></label>
    ${msg ? `<div class="err">${msg}</div>` : ''}
    <div class="acts"><button class="btn primary" data-a="l-save">Продолжить</button></div>`);
}
function staffDlg(msg = '') {
  openDlg(`${dhead('Вход для сотрудников')}
    <p class="muted" style="margin:0 0 12px">Для магазинов, курьеров и администратора. Права выдаёт администратор.</p>
    <label class="field"><span>Email</span><input type="text" id="s-email" inputmode="email" autocomplete="username"></label>
    <label class="field"><span>Пароль</span><input type="password" id="s-pass" autocomplete="current-password"></label>
    <label class="field"><span>Имя (для новых сотрудников)</span><input type="text" id="s-name" autocomplete="name"></label>
    ${msg ? `<div class="err">${msg}</div>` : ''}
    <div class="acts"><button class="btn" data-a="s-signup">Зарегистрироваться</button><button class="btn primary" data-a="s-login">Войти</button></div>`);
}
let PICK = null, SUG = [];
MAPCFG.pick = () => ({markers: PICK ? [{x:PICK.x, y:PICK.y, icon:'🏠', fill:'--accent'}] : [], onTap: (x, y) => setPick(reverseGeo(x, y)),
  fit: PICK ? [[PICK.x - 250, PICK.y - 200], [PICK.x + 250, PICK.y + 200]] : D.shops.filter(s => s.x != null).map(s => [s.x, s.y])});
function setPick(g) {
  PICK = {x:g.x, y:g.y}; $('#a-x').value = Math.round(g.x); $('#a-y').value = Math.round(g.y);
  $('#a-street').value = g.approx ? (g.label.replace('Точка на карте возле: ', '')) : g.label; $('#a-sug').innerHTML = '';
  $('#a-err').textContent = g.approx ? 'Номер дома не найден рядом с точкой. Проверьте адрес или добавьте ориентир в комментарий.' : '';
  const cv = document.querySelector('canvas[data-map=pick]'); if (cv && cv._ctl) { cv._ctl.draw(); }
}
function addrDlg(id) {
  const a = ((D.profile || {}).addresses || []).find(x => x.id === id) || {label:'Дом'};
  PICK = a.x != null ? {x:a.x, y:a.y} : null; delete mapViews.pick;
  openDlg(`${dhead(id ? 'Изменить адрес' : 'Новый адрес')}
    <input type="hidden" id="a-id" value="${esc(id || '')}">
    <div class="field"><span>Название</span><div class="opts">${['Дом','Работа','Другое'].map(l => `<label><input type="radio" name="a-label" value="${l}" ${a.label === l ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
    <label class="field"><span>Улица и дом</span><input type="text" id="a-street" value="${esc(a.street || '')}" placeholder="Начните вводить: Индепенденцей 67" autocomplete="off"></label>
    <div id="a-sug"></div><input type="hidden" id="a-x" value="${a.x ?? ''}"><input type="hidden" id="a-y" value="${a.y ?? ''}">
    ${MAP ? `<div class="field"><span>Или отметьте дом на карте</span>${mapBox('pick', '', 'Нажмите на свой дом')}</div>` : ''}
    <div class="grid3"><label class="field"><span>Квартира</span><input type="text" id="a-apt" value="${esc(a.apt || '')}"></label>
      <label class="field"><span>Подъезд</span><input type="text" id="a-ent" value="${esc(a.entrance || '')}"></label>
      <label class="field"><span>Этаж</span><input type="text" id="a-floor" value="${esc(a.floor || '')}"></label></div>
    <div class="err" id="a-err"></div>
    <div class="acts">${id ? `<button class="btn danger" data-a="deladdr" data-id="${esc(id)}">Удалить</button>` : ''}<button class="btn primary" data-a="saveaddr">Сохранить</button></div>`);
}
function addrPickDlg() {
  const p = D.profile, list = p.addresses || [], cur = (myAddr() || {}).id;
  if (!list.length) return addrDlg();
  openDlg(`${dhead('Куда доставить?')}
    <div class="addrlist">${list.map(a => `<label><input type="radio" name="pick" value="${a.id}" ${a.id === cur ? 'checked' : ''} data-a="mainaddr" data-id="${a.id}"><span class="grow"><b>${esc(a.label)}</b><br><span class="muted small">${esc(addrText(a))}</span></span></label>`).join('')}</div>
    <div class="acts"><button class="btn" data-a="addaddr">+ Новый адрес</button><button class="btn primary" data-a="close">Готово</button></div>`);
}
function prodDlg(pid) {
  const p = getProd(pid); if (!p) return; const s = getShop(p.shop) || {};
  const oos = p.stock === false;
  openDlg(`${dhead(esc(p.name))}${ph({...p, h:s.h}, 'big')}
    <div class="row"><b class="num" style="font-size:1.2rem">${fmt(p.price)}</b><span class="muted">${esc(p.unit)}</span>${p.popular ? '<span class="tag">Хит</span>' : ''}</div>
    ${p.desc ? `<p style="margin:8px 0">${esc(p.desc)}</p>` : ''}
    <p class="muted small" style="margin:0 0 8px">${esc(s.name || '')} · ${esc(p.section || '')}</p>
    <div class="acts" id="pd-acts">${oos ? '<span class="muted">Нет в наличии</span>' : (S.cart.items[p.id] ? stepper(p.id) + '<button class="btn primary" data-a="nav" data-v="cart">В корзину</button>' : `<button class="btn primary block" data-a="add" data-id="${p.id}">Добавить за ${fmt(p.price)}</button>`)}</div>`);
}
function rateDlg(oid, rating = 0, tags = []) {
  const o = D.orders.find(x => x.id === oid); if (!o) return;
  const T = ['Быстро','Всё свежее','Вежливый курьер','Хорошая упаковка','Опоздание','Не всё привезли'];
  openDlg(`${dhead('Как прошёл заказ?')}
    <p class="muted" style="margin:0 0 8px">№${o.num} · ${esc(o.shopName)}</p>
    <input type="hidden" id="r-id" value="${o.id}"><input type="hidden" id="r-val" value="${rating}">
    <div class="stars" role="radiogroup" aria-label="Оценка">${[1, 2, 3, 4, 5].map(n => `<button data-a="rstar" data-v="${n}" aria-pressed="${n <= rating}" aria-label="${n} из 5">★</button>`).join('')}</div>
    <div class="chipset" style="margin:12px 0">${T.map(t => `<button class="chip" data-a="rtag" data-v="${t}" aria-pressed="${tags.includes(t)}">${t}</button>`).join('')}</div>
    <label class="field"><span>Отзыв для магазина</span><textarea id="r-text" placeholder="Что понравилось или что улучшить"></textarea></label>
    <div class="err" id="r-err"></div>
    <div class="acts"><button class="btn primary" data-a="rsave">Отправить оценку</button></div>`);
}
function swapDlg(pid) {
  const cur = getShop(S.cart.shop), next = getShop(getProd(pid).shop);
  openDlg(`${dhead('Начать новую корзину?')}
    <p style="margin:0 0 12px">В корзине товары из «${esc(cur.name)}». Заказ можно оформить только из одного магазина. Очистить корзину и добавить товар из «${esc(next.name)}»?</p>
    <div class="acts"><button class="btn" data-a="close">Оставить как есть</button><button class="btn primary" data-a="swap" data-id="${pid}">Очистить и добавить</button></div>`);
}
function helpDlg() {
  openDlg(`${dhead('Как работает WAVERO')}
    <ol style="margin:0 0 12px;padding-left:18px;display:grid;gap:6px">
      <li>Выберите магазин и добавьте товары в корзину. Заказ можно собрать из одного магазина.</li>
      <li>Укажите имя, телефон и адрес: найдите дом поиском или отметьте его на карте.</li>
      <li>Магазин подтвердит и соберёт заказ, курьер привезёт его. Статус и маршрут курьера видны на экране заказа.</li>
      <li>Оплата картой онлайн или наличными курьеру.</li>
    </ol>
    <p class="muted small" style="margin:0">Сайт можно установить на телефон: в меню браузера выберите «Добавить на главный экран».</p>
    <div class="acts"><button class="btn primary" data-a="close">Понятно</button></div>`);
}
function shopDlg(id) {
  const s = getShop(id) || {cat:'Продукты', icon:'🛒', h:220, eta:'30–45 мин', fee:25, min:100, rating:4.8};
  openDlg(`${dhead(id ? 'Магазин' : 'Новый магазин')}
    <input type="hidden" id="f-id" value="${esc(id || '')}"><input type="hidden" id="f-photo" value="${esc(s.photo || '')}">
    ${photoInput(s)}
    <label class="field"><span>Название</span><input type="text" id="f-name" value="${esc(s.name || '')}"></label>
    <div class="grid2"><label class="field"><span>Категория</span><input type="text" id="f-cat" value="${esc(s.cat)}" list="catlist"></label>
      <label class="field"><span>Эмодзи</span><input type="text" id="f-icon" value="${esc(s.icon)}" maxlength="4"></label></div>
    <datalist id="catlist">${[...new Set(D.shops.map(x => x.cat))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <label class="field"><span>Адрес магазина</span><input type="text" id="f-addr" value="${esc(s.address || '')}"></label>
    <div class="grid3"><label class="field"><span>Доставка, лей</span><input type="number" id="f-fee" value="${+s.fee || 0}" min="0"></label>
      <label class="field"><span>Мин. заказ, лей</span><input type="number" id="f-min" value="${+s.min || 0}" min="0"></label>
      <label class="field"><span>Время</span><input type="text" id="f-eta" value="${esc(s.eta)}"></label></div>
    <div class="grid2"><label class="field"><span>Цвет фона (0–360)</span><input type="number" id="f-h" value="${+s.h || 220}" min="0" max="360"></label>
      <label class="field"><span>Закрыт (текст)</span><input type="text" id="f-closed" value="${esc(s.closed || '')}" placeholder="Пусто, если открыт"></label></div>
    <div class="err" id="f-err"></div>
    <div class="acts">${id ? `<button class="btn danger" data-a="delshop" data-id="${id}">Удалить</button>` : ''}<button class="btn primary" data-a="saveshop">Сохранить</button></div>`);
}
function prodEditDlg(id) {
  const sid = S.adminShop || (D.shops[0] || {}).id;
  const p = getProd(id) || {shop:sid, icon:'🛍️', unit:'1 шт', price:0, stock:true, section:''};
  const secs = [...new Set(shopProds(p.shop).map(x => x.section).filter(Boolean))];
  openDlg(`${dhead(id ? 'Товар' : 'Новый товар')}
    <input type="hidden" id="f-id" value="${esc(id || '')}"><input type="hidden" id="f-shop" value="${esc(p.shop)}"><input type="hidden" id="f-photo" value="${esc(p.photo || '')}">
    ${photoInput({...p, h:(getShop(p.shop) || {}).h})}
    <label class="field"><span>Название</span><input type="text" id="f-name" value="${esc(p.name || '')}"></label>
    <div class="grid3"><label class="field"><span>Цена, лей</span><input type="number" id="f-price" value="${+p.price || 0}" min="0"></label>
      <label class="field"><span>Фасовка</span><input type="text" id="f-unit" value="${esc(p.unit)}"></label>
      <label class="field"><span>Эмодзи</span><input type="text" id="f-icon" value="${esc(p.icon)}" maxlength="4"></label></div>
    <label class="field"><span>Раздел</span><input type="text" id="f-sec" value="${esc(p.section || '')}" list="seclist"></label>
    <datalist id="seclist">${secs.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <label class="field"><span>Описание</span><textarea id="f-desc">${esc(p.desc || '')}</textarea></label>
    <div class="row wrapf" style="margin-bottom:12px"><label class="switch"><input type="checkbox" id="f-pop" ${p.popular ? 'checked' : ''}> Хит продаж</label><label class="switch"><input type="checkbox" id="f-stock" ${p.stock === false ? '' : 'checked'}> В наличии</label></div>
    <div class="err" id="f-err"></div>
    <div class="acts">${id ? `<button class="btn danger" data-a="delprod" data-id="${id}">Удалить</button>` : ''}<button class="btn primary" data-a="saveprod">Сохранить</button></div>`);
}
function photoInput(item) {
  return `<div class="field"><span>Фото</span><div class="photo-in"><span id="f-prev">${ph(item)}</span>
    ${isAdmin() ? `<label class="btn sm"><input type="file" id="f-file" accept="image/png,image/jpeg,image/webp" hidden> Загрузить фото</label>${item.photo ? '<button class="btn sm ghost" data-a="nophoto">Убрать</button>' : ''}` : '<span class="muted small">Фото загружает администратор</span>'}</div><div class="muted small" id="f-up"></div></div>`;
}
function promoDlg(id) {
  const p = D.promos.find(x => x.id === id) || {type:'percent', value:10, min:0, active:true, color:'blue', shop:''};
  openDlg(`${dhead(id ? 'Промокод' : 'Новый промокод')}
    <input type="hidden" id="f-id" value="${esc(id || '')}">
    <div class="grid2"><label class="field"><span>Код</span><input type="text" id="f-code" value="${esc(p.code || '')}" style="text-transform:uppercase"></label>
      <label class="field"><span>Цвет баннера</span><select id="f-color">${[['blue','Синий'],['coral','Коралловый'],['green','Зелёный']].map(([v, l]) => `<option value="${v}" ${p.color === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="field"><span>Текст баннера</span><input type="text" id="f-title" value="${esc(p.title || '')}" placeholder="−15% на первый заказ"></label>
    <div class="grid3"><label class="field"><span>Тип</span><select id="f-type"><option value="percent" ${p.type === 'percent' ? 'selected' : ''}>Процент</option><option value="fixed" ${p.type === 'fixed' ? 'selected' : ''}>Сумма, лей</option><option value="delivery" ${p.type === 'delivery' ? 'selected' : ''}>Бесплатная доставка</option></select></label>
      <label class="field"><span>Размер</span><input type="number" id="f-value" value="${+p.value || 0}" min="0"></label>
      <label class="field"><span>От суммы</span><input type="number" id="f-min" value="${+p.min || 0}" min="0"></label></div>
    <label class="field"><span>Магазин</span><select id="f-pshop"><option value="">Все магазины</option>${D.shops.map(s => `<option value="${s.id}" ${p.shop === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <label class="switch" style="margin-bottom:10px"><input type="checkbox" id="f-active" ${p.active ? 'checked' : ''}> Активен и показан на главной</label>
    <div class="err" id="f-err"></div>
    <div class="acts">${id ? `<button class="btn danger" data-a="delpromo" data-id="${id}">Удалить</button>` : ''}<button class="btn primary" data-a="savepromo">Сохранить</button></div>`);
}

/* ================= actions ================= */
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function go(patch) { Object.assign(S, patch); render(); window.scrollTo(0, 0); }

function addToCart(pid) {
  const p = getProd(pid); if (!p || p.stock === false) return false;
  if (S.cart.shop && S.cart.shop !== p.shop && cartCount()) { swapDlg(pid); return false; }
  S.cart.shop = p.shop; S.cart.items[pid] = (S.cart.items[pid] || 0) + 1; saveCart(); return true;
}
function refreshProdDlg(id) { if (dlg.open && $('#pd-acts')) prodDlg(id); }

async function placeOrder() {
  if (!loggedIn()) { S.afterLogin = 'place'; return loginDlg(); }
  const a = myAddr(); if (!a) { S.afterAddr = 'place'; return addrDlg(); }
  if (cartLines().some(l => l.p.stock === false)) return toast('Уберите из корзины товары, которых нет в наличии');
  const T = calcTotals();
  const btn = document.querySelector('[data-a=place]'); if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
  const {data, error} = await sb.rpc('place_order', {p_shop:T.s.id, p_items:cartLines().map(l => ({pid:l.p.id, qty:l.q})), p_promo:T.promo || '', p_tip:T.tip,
    p_pay:S.pay, p_comment:S.comment.trim(), p_address:addrText(a), p_to: a.x != null ? {x:a.x, y:a.y} : {}, p_name:D.profile.name, p_phone:D.profile.phone});
  if (error) { toast(errMsg(error)); render(); return; }
  const o = mapOrder(Array.isArray(data) ? data[0] : data);
  D.orders = [o, ...D.orders.filter(x => x.id !== o.id)];
  S.cart = {shop:null, items:{}}; saveCart(); S.comment = ''; S.tip = 0; S.promo = null; S.promoIn = '';
  toast('Заказ №' + o.num + ' отправлен в магазин');
  go({view:'track', trackId:o.id});
}

async function uploadPhoto(file) {
  const out = $('#f-up'); out.textContent = 'Загружаем…';
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const path = 'u/' + Date.now() + '-' + uid6() + '.jpg';
    const {error} = await sb.storage.from('photos').upload(path, blob, {contentType:'image/jpeg', upsert:false});
    if (error) throw error;
    const url = sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
    $('#f-photo').value = url;
    $('#f-prev').innerHTML = `<div class="ph"><img src="${esc(url)}" alt=""></div>`;
    out.textContent = 'Фото загружено. Нажмите «Сохранить».';
  } catch (e) { console.warn(e); out.textContent = 'Не удалось загрузить фото: ' + errMsg(e); }
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id;
  if (['stock','promoactive'].includes(a)) return;
  if (el.tagName === 'INPUT' && el.type === 'radio' && a !== 'mainaddr') return;
  switch (a) {
    case 'home': go({role:'customer', view:'home'}); break;
    case 'role': go({role:el.dataset.r}); break;
    case 'nav': closeDlg(); go({view:el.dataset.v}); break;
    case 'hidehint': S.hint = false; ls.set('wv-hint', true); render(); break;
    case 'help': helpDlg(); break;
    case 'sug': { const g = SUG[+el.dataset.i]; if (!g) break; setPick(g); const cv = document.querySelector('canvas[data-map=pick]'); if (cv && cv._ctl) { cv._ctl.fit([[g.x - 200, g.y - 160], [g.x + 200, g.y + 160]]); cv._ctl.draw(); } break; }
    case 'mz': { const cv = document.querySelector(`canvas[data-map="${el.dataset.k}"]`); if (cv && cv._ctl) { cv._ctl.zoomAt(+el.dataset.z, cv._ctl.w / 2, cv._ctl.h / 2); cv._ctl.save(); cv._ctl.draw(); } break; }
    case 'homemap': S.homeMap = !S.homeMap; render(); break;
    case 'credits': openDlg(`${dhead('Авторы фото')}<p class="muted small" style="margin:0 0 10px">Фото с Wikimedia Commons, используются по свободным лицензиям.</p>
      <div style="display:grid;gap:8px;max-height:60vh;overflow:auto">${(D.credits || []).map(c => `<div class="small"><b>${esc(c.item)}</b>: ${esc(c.artist || 'автор не указан')} · ${esc(c.license)} · ${/^https:\/\//.test(c.page) ? `<a href="${esc(c.page)}" target="_blank" rel="noopener">источник</a>` : ''}</div>`).join('') || '<span class="muted">Список пуст</span>'}</div>`); break;
    case 'close': closeDlg(); break;
    case 'cat': S.cat = el.dataset.c; render(); break;
    case 'sec': S.sec = el.dataset.c; $('#prodres').innerHTML = shopProducts(getShop(S.shopId)); document.querySelectorAll('[data-a=sec]').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === S.sec)); break;
    case 'shop': go({view:'shop', shopId:id, sec:'all', shopQ:''}); break;
    case 'prod': prodDlg(id); break;
    case 'add': if (addToCart(id)) { render(); refreshProdDlg(id); } break;
    case 'dec': { const q = (S.cart.items[id] || 0) - 1; if (q > 0) S.cart.items[id] = q; else delete S.cart.items[id]; saveCart(); render(); refreshProdDlg(id); break; }
    case 'swap': S.cart = {shop:null, items:{}}; addToCart(id); closeDlg(); render(); toast('Новая корзина: ' + getShop(getProd(id).shop).name); break;
    case 'clear': S.cart = {shop:null, items:{}}; saveCart(); render(); break;
    case 'usepromo': S.promoIn = el.dataset.code; S.promo = el.dataset.code; S.promoErr = ''; toast('Промокод ' + el.dataset.code + ' сохранён, он применится в корзине'); break;
    case 'promo': { const c = val('promo').trim().toUpperCase(); S.promoIn = c; const p = D.promos.find(x => x.code === c && x.active); S.promo = p ? c : null; S.promoErr = c && !p ? 'Такого промокода нет или он закончился' : ''; render(); break; }
    case 'tip': S.tip = +el.dataset.v; render(); break;
    case 'place': placeOrder(); break;
    case 'track': go({view:'track', trackId:id}); break;
    case 'repeat': { const o = D.orders.find(x => x.id === id); S.cart = {shop:o.shop, items:{}}; o.items.forEach(i => { const p = getProd(i.pid); if (p && p.stock !== false) S.cart.items[i.pid] = i.qty; }); saveCart(); toast('Товары добавлены в корзину'); go({view:'cart'}); break; }
    case 'rate': rateDlg(id); break;
    case 'rstar': { const tags = [...document.querySelectorAll('[data-a=rtag][aria-pressed=true]')].map(b => b.dataset.v); const t = val('r-text'); rateDlg(val('r-id'), +el.dataset.v, tags); $('#r-text').value = t; break; }
    case 'rtag': el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true'); break;
    case 'rsave': { const r = +val('r-val'); if (!r) { $('#r-err').textContent = 'Поставьте оценку от 1 до 5 звёзд'; return; }
      const tags = [...document.querySelectorAll('[data-a=rtag][aria-pressed=true]')].map(b => b.dataset.v);
      if (await write(() => sb.rpc('rate_order', {p_id:val('r-id'), p_rating:r, p_review:val('r-text').trim().slice(0, 500), p_tags:tags}), 'Спасибо за оценку!')) { closeDlg(); reload('orders'); reload('reviews'); } break; }
    /* login & profile */
    case 'login': loginDlg(); break;
    case 'editname': loginDlg(); break;
    case 'l-save': { const n = val('l-name').trim(); const ph = val('l-phone').replace(/[^\d+]/g, '');
      if (!n) return loginDlg('Введите имя');
      if (!/^\+373\d{8}$/.test(ph) && !/^0\d{8}$/.test(ph)) return loginDlg('Введите номер в формате +373 69 123 456');
      const norm = (ph.startsWith('0') ? '+373' + ph.slice(1) : ph).replace(/^\+373(\d{2})(\d{3})(\d{3})$/, '+373 $1 $2 $3');
      const base = D.profile || {addresses:[], addrId:''};
      await saveProfile({...base, name:n.slice(0, 40), phone:norm}); afterLogin(); break; }
    case 'logout': await saveProfile({...D.profile, name:'', phone:''}); toast('Имя и телефон удалены'); go({view:'home'}); break;
    case 'staff': staffDlg(); break;
    case 's-login': case 's-signup': { const email = val('s-email').trim(), pass = val('s-pass');
      if (!/^\S+@\S+\.\S+$/.test(email) || pass.length < 8) return staffDlg('Введите email и пароль не короче 8 символов');
      const r = a === 's-login' ? await sb.auth.signInWithPassword({email, password:pass}) : await sb.auth.signUp({email, password:pass});
      if (r.error) return staffDlg(r.error.message === 'Invalid login credentials' ? 'Неверный email или пароль' : esc(errMsg(r.error)));
      if (a === 's-signup' && !r.data.session) return staffDlg('Проверьте почту и подтвердите email, затем войдите');
      await whoAmI();
      if (!D.role) { const {data} = await sb.rpc('claim_admin', {p_name: val('s-name').trim()}); if (data) { await whoAmI(); toast('Вы администратор WAVERO'); } }
      await Promise.all(['orders', 'staff'].map(load)); closeDlg();
      toast(D.role ? 'Вы вошли как ' + ({admin:'администратор', store:'магазин', courier:'курьер'})[D.role] : 'Вы вошли. Попросите администратора выдать вам права');
      go({role: D.role || 'customer'}); break; }
    case 'signout': await sb.auth.signOut(); D.uid = null; await ensureSession(); await Promise.all(['orders', 'staff'].map(load)); go({role:'customer', view:'home'}); toast('Вы вышли'); break;
    case 'addstaff': { const email = val('st-email').trim(), role = val('st-role'), shop = val('st-shop'), name = val('st-name').trim();
      if (!email) return toast('Введите email сотрудника');
      if (role === 'store' && !shop) return toast('Выберите магазин для сотрудника магазина');
      if (await write(() => sb.rpc('add_staff', {p_email:email, p_role:role, p_shop:role === 'store' ? shop : '', p_name:name}), 'Права выданы')) load('staff'); break; }
    case 'delstaff': if (el.dataset.sure) { if (await write(() => sb.from('staff').delete().eq('user_id', id), 'Права сняты')) load('staff'); } else { el.dataset.sure = 1; el.textContent = 'Точно снять?'; } break;
    case 'addrpick': addrPickDlg(); break;
    case 'addaddr': addrDlg(); break;
    case 'editaddr': addrDlg(id); break;
    case 'mainaddr': await saveProfile({...D.profile, addrId:id}); if (dlg.open && document.querySelector('.addrlist')) addrPickDlg(); break;
    case 'saveaddr': { const street = val('a-street').trim(); if (street.length < 4) { $('#a-err').textContent = 'Укажите улицу и номер дома'; return; }
      const aid = val('a-id') || 'a' + uid6(); const label = (document.querySelector('[name=a-label]:checked') || {}).value || 'Дом';
      const ax = val('a-x'), ay = val('a-y');
      if (MAP && ax === '') { $('#a-err').textContent = 'Выберите адрес из подсказок или отметьте дом на карте, чтобы курьер нашёл вас'; return; }
      const rec = {id:aid, label, street:street.slice(0, 120), ...(ax !== '' ? {x:+ax, y:+ay} : {}), apt:val('a-apt').trim().slice(0, 10), entrance:val('a-ent').trim().slice(0, 10), floor:val('a-floor').trim().slice(0, 10)};
      const list = (D.profile.addresses || []).filter(x => x.id !== aid).concat(rec);
      await saveProfile({...D.profile, addresses:list, addrId:val('a-id') ? (D.profile.addrId || aid) : aid}); closeDlg(); toast('Адрес сохранён');
      if (S.afterAddr === 'place') { S.afterAddr = null; } break; }
    case 'deladdr': { const list = D.profile.addresses.filter(x => x.id !== id); await saveProfile({...D.profile, addresses:list, addrId:(list[0] || {}).id || ''}); closeDlg(); break; }
    /* store */
    case 'st': { const o = D.orders.find(x => x.id === id); if (await setStatus(o, el.dataset.s)) toast(`Заказ №${o.num}: ${STATUS[el.dataset.s].label.toLowerCase()}`); break; }
    /* courier */
    case 'take': { const o = D.orders.find(x => x.id === id); const name = loggedIn() ? D.profile.name.split(' ')[0] : 'Курьер';
      if (await write(() => sb.rpc('take_order', {p_id:id}))) { reload('orders'); toast('Заказ №' + o.num + ' ваш. Езжайте в «' + o.shopName + '»'); } break; }
    case 'pickup': { const o = D.orders.find(x => x.id === id); if (o.status !== 'ready') return toast('Магазин ещё собирает заказ'); await setStatus(o, 'picked'); break; }
    case 'deliver': { const o = D.orders.find(x => x.id === id); if (await setStatus(o, 'delivered')) toast('Готово! +' + fmt((o.delivery || 0) + (o.tip || 0))); break; }
    /* admin */
    case 'atab': S.adminTab = el.dataset.v; render(); break;
    case 'editshop': shopDlg(id); break;
    case 'editprod': prodEditDlg(id); break;
    case 'editpromo': promoDlg(id); break;
    case 'nophoto': $('#f-photo').value = ''; $('#f-prev').innerHTML = ph({icon:val('f-icon')}); $('#f-up').textContent = 'Фото будет убрано после сохранения'; break;
    case 'saveshop': { const name = val('f-name').trim(); if (!name) { $('#f-err').textContent = 'Введите название'; return; }
      const sid = val('f-id') || 's' + uid6();
      const g = MAP && val('f-addr').trim() ? searchAddr(val('f-addr'))[0] : null;
      const rec = {name, ...(g ? {x:g.x, y:g.y} : {}), cat:val('f-cat').trim() || 'Другое', icon:val('f-icon') || '🏪', address:val('f-addr').trim(), fee:+val('f-fee') || 0, min:+val('f-min') || 0, eta:val('f-eta').trim(), h:+val('f-h') || 220, closed:val('f-closed').trim(), photo:val('f-photo')};
      const {id: _omit, ...old} = getShop(sid) || {rating:4.8, sort:D.shops.length + 1};
      const row = {id:sid, name:rec.name, cat:rec.cat, icon:rec.icon, address:rec.address, fee:rec.fee, min:rec.min, eta:rec.eta, h:rec.h, closed:rec.closed, photo:rec.photo, sort:old.sort || 0, rating:old.rating || 4.8, ...(rec.x != null ? {x:rec.x, y:rec.y} : {})};
      if (await write(() => sb.from('shops').upsert(row), 'Магазин сохранён')) { closeDlg(); reload('shops'); } break; }
    case 'delshop': if (el.dataset.sure) { if (await write(() => sb.from('shops').delete().eq('id', id), 'Магазин удалён')) { closeDlg(); reload('shops'); } } else { el.dataset.sure = 1; el.textContent = 'Точно удалить?'; } break;
    case 'saveprod': { const name = val('f-name').trim(); if (!name) { $('#f-err').textContent = 'Введите название'; return; }
      const price = +val('f-price'); if (!(price > 0)) { $('#f-err').textContent = 'Укажите цену больше нуля'; return; }
      const pid = val('f-id') || 'p' + uid6();
      const rec = {shop:val('f-shop'), name, price, unit:val('f-unit').trim(), icon:val('f-icon') || '🛍️', section:val('f-sec').trim() || 'Другое', desc:val('f-desc').trim(), popular:$('#f-pop').checked, stock:$('#f-stock').checked, photo:val('f-photo')};
      const {desc, ...prow} = rec;
      if (await write(() => sb.from('products').upsert({id:pid, ...prow, descr:desc}), 'Товар сохранён')) { closeDlg(); reload('products'); } break; }
    case 'delprod': if (el.dataset.sure) { if (await write(() => sb.from('products').delete().eq('id', id), 'Товар удалён')) { closeDlg(); reload('products'); } } else { el.dataset.sure = 1; el.textContent = 'Точно удалить?'; } break;
    case 'savepromo': { const code = val('f-code').trim().toUpperCase().replace(/[^A-ZА-ЯЁ0-9]/g, ''); if (!code) { $('#f-err').textContent = 'Введите код латиницей или цифрами'; return; }
      const pid = val('f-id') || 'pr' + uid6();
      const rec = {code, title:val('f-title').trim() || code, type:val('f-type'), value:+val('f-value') || 0, min:+val('f-min') || 0, shop:val('f-pshop'), color:val('f-color'), active:$('#f-active').checked};
      if (await write(() => sb.from('promos').upsert({id:pid, ...rec, shop:rec.shop || null}), 'Промокод сохранён')) { closeDlg(); reload('promos'); } break; }
    case 'delpromo': if (el.dataset.sure) { if (await write(() => sb.from('promos').delete().eq('id', id), 'Промокод удалён')) { closeDlg(); reload('promos'); } } else { el.dataset.sure = 1; el.textContent = 'Точно удалить?'; } break;
  }
});
function afterLogin() {
  closeDlg(); toast('Спасибо, ' + D.profile.name + '!');
  if (S.afterLogin === 'place') { S.afterLogin = null; if (!myAddr()) { addrDlg(); } else render(); } else render();
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; $('#homeres').innerHTML = homeResults(); }
  if (t.id === 'shopq') { S.shopQ = t.value; $('#prodres').innerHTML = shopProducts(getShop(S.shopId)); }
  if (t.id === 'comment') S.comment = t.value;
  if (t.id === 'a-street') { $('#a-x').value = ''; $('#a-y').value = ''; SUG = searchAddr(t.value);
    $('#a-sug').innerHTML = SUG.length ? `<div class="suggest">${SUG.map((g, i) => `<button data-a="sug" data-i="${i}">${esc(g.label)}</button>`).join('')}</div>` : ''; }
  if (t.id === 'promo') S.promoIn = t.value;
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'storeShop') { S.storeShop = t.value; render(); }
  if (t.id === 'st-role') { const w = $('#st-shopwrap'); if (w) w.hidden = t.value !== 'store'; }
  if (t.id === 'adminShop') { S.adminShop = t.value; render(); }
  if (t.id === 'sort') { S.sort = t.value; $('#prodres').innerHTML = shopProducts(getShop(S.shopId)); }
  if (t.name === 'pay') S.pay = t.value;
  if (t.id === 'f-file' && t.files[0]) uploadPhoto(t.files[0]);
  if (t.dataset.a === 'stock') write(() => sb.rpc('set_stock', {p_pid:t.dataset.id, p_stock:t.checked}), t.checked ? 'Товар снова в наличии' : 'Товар скрыт: нет в наличии').then(() => reload('products'));
  if (t.dataset.a === 'promoactive') write(() => sb.from('promos').update({active:t.checked}).eq('id', t.dataset.id)).then(() => reload('promos'));
});

/* ================= re-render loop ================= */
setInterval(() => {
  const ae = document.activeElement;
  const typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== 'checkbox' && $('#main').contains(ae);
  if (dirty && !typing) { dirty = false; const y = window.scrollY; render(); window.scrollTo(0, y); }
}, 700);

(function moveCourier() {
  const dot = document.getElementById('cdot'), path = document.getElementById('rp');
  if (dot && path) {
    const st = dot.dataset.status, t = +dot.dataset.t;
    const frac = st === 'delivered' ? 1 : st === 'picked' ? Math.min(0.94, (Date.now() - t) / (12 * 60000)) : 0;
    const pt = path.getPointAtLength(frac * path.getTotalLength());
    dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
  }
  requestAnimationFrame(moveCourier);
})();
