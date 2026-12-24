/* Juice Therapy — delivery boy panel.
   Admin adds delivery boys (name + phone) in Admin → 🛵 Deliveries; the list lives in settings/riders.
   A delivery boy logs in on the normal customer screen with that phone number; cv2.start() asks
   JTRider.check(phone) first and, if he is on the list, this panel opens instead of the customer app.
   Pick up / Delivered are written to his own record and put on the order by the outlet's screens (cv2/track.js explains why):
   dStage 'out' (+ riderPhone, riderName, pickedAt, dStageBy.out = 'rider'), then 'delivered' (+ deliveredAt, codCollected).
   Until that has happened this panel shows the order with his press on top. A press without network is kept and sent later.
   While he has an order on the way, his location is shared: by the Android app (window.JTNative) or, less well, by this page.
   ONE PANEL FOR BOTH OUTLETS: Nimta and Birati keep separate databases but share the delivery boys. Whichever outlet's
   link he opens, this panel also connects to the other outlet and shows both lists together, each order marked with the
   outlet it has to be picked up from. Being on one outlet's list is enough; switching him Off at an outlet hides that outlet. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => (typeof STATE !== 'undefined' && STATE.storeSettings) || {};
  const OUT = () => Object.assign({}, window.CV2_OUTLET || {});
  const BRAND = () => OUT().brand || 'Juice Therapy Cafe';
  const OUTLET = () => OUT().outlet || (S().name || '').replace(/juice\s*therapy(\s*caf[eé])?/i, '').trim();
  const tm = ms => ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
  const msOf = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : 0;
  const kotOn = o => o.kotStatus === 'preparing' || o.kotStatus === 'completed';
  const R = { me: null, orders: [], tab: 'now', only: '', src: {}, seen: new Set(), locs: {}, hist: {}, days: 7, hBusy: false, gone: [], jobs: {} };
  // what must survive the phone closing the app while he is on the road: who he is, his orders on the way, notices not yet read
  const LS = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('jtr_' + k)); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('jtr_' + k, JSON.stringify(v)); } catch (e) { } } };

  // ── the two outlets (public web config, the same values each outlet's own page uses) ──
  const OUTLETS = [
    { id: 'pos-majherhati', name: 'Nimta', phone: '8100403384', at: [22.66259288943178, 88.40855189654023], cfg: { apiKey: 'AIzaSyDaBliTCScl1DyMc1h96Pe6_79lKWyB-VQ', authDomain: 'pos-majherhati.firebaseapp.com', projectId: 'pos-majherhati', appId: '1:245807455645:web:3a27d443062a60ae8fe374' } },
    { id: 'jt-s-pos', name: 'Birati', phone: '9007952259', at: [22.66258, 88.43201], cfg: { apiKey: 'AIzaSyCbHeWurSgxdE1cYFvTGsoyzpK7PQ_1Z0o', authDomain: 'jt-s-pos.firebaseapp.com', projectId: 'jt-s-pos', appId: '1:365172962139:web:eaad048f98d2af1ff8207e' } },
  ];
  const homeId = () => { try { return window.db.app.options.projectId; } catch (e) { return ''; } };
  const shopAt = () => { const q = S(); return typeof q.outletLat === 'number' && typeof q.outletLng === 'number' ? { at: [q.outletLat, q.outletLng] } : {}; };   // Admin → Settings may correct the shop's point
  const home = () => { const o = OUTLETS.find(o => o.id === homeId()); return o ? { ...o, ...shopAt() } : { id: 'home', name: OUTLET(), phone: S().phone || '', at: typeof OUTLET_SHOP_LAT === 'number' ? [OUTLET_SHOP_LAT, OUTLET_SHOP_LNG] : null, ...shopAt() }; };
  const other = () => { const h = homeId(); return OUTLETS.some(o => o.id === h) ? OUTLETS.find(o => o.id !== h) : null; };
  async function dbOf(o) {
    if (o.id === home().id) return window.db;
    const V = 'https://www.gstatic.com/firebasejs/11.0.2/', [A, F] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-firestore.js')]);
    return F.getFirestore(A.getApps().find(a => a.name === 'jt-' + o.id) || A.initializeApp(o.cfg, 'jt-' + o.id));
  }
  // the other outlet's delivery list, read once over plain HTTPS so a customer's login never loads a second database
  async function otherList() {
    const o = other(); if (!o) return [];
    const ac = new AbortController(), k = setTimeout(() => ac.abort(), 2500);
    try {
      const q = await fetch(`https://firestore.googleapis.com/v1/projects/${o.id}/databases/(default)/documents/settings/riders?key=${o.cfg.apiKey}`, { signal: ac.signal, cache: 'no-store' });
      if (q.status === 404) return [];   // no list there yet
      if (!q.ok) return null;
      const f = (await q.json()).fields || {}, v = x => x == null ? undefined : 'booleanValue' in x ? x.booleanValue : 'stringValue' in x ? x.stringValue : 'integerValue' in x ? +x.integerValue : undefined;
      return (((f.list || {}).arrayValue || {}).values || []).map(x => { const m = (x.mapValue || {}).fields || {}; return { name: v(m.name), phone: v(m.phone), active: v(m.active) }; });
    } catch (e) { return null; } finally { clearTimeout(k); }
  }
  async function homeList() {
    try { const { doc, getDoc } = window.firebaseModules; const s = await getDoc(doc(window.db, 'settings', 'riders')); return (s.exists() && s.data().list) || []; } catch (e) { return null; }
  }

  async function check(phone) {
    const p = String(phone || '').replace(/\D/g, '').slice(-10); if (p.length !== 10) return null;
    const [h, o] = await Promise.all([homeList(), otherList()]), at = l => (l || []).find(r => r.phone === p), a = at(h), b = at(o), on = r => !!r && r.active !== false;
    if (on(a) || on(b)) { const me = Object.assign({}, on(a) ? a : b, { atHome: !a || on(a), atOther: !b || on(b) }); LS.set('me', me); return me; }
    const old = LS.get('me', null);   // no network at this moment: he is still the delivery boy he was a minute ago, not a customer
    if (old && old.phone === p && (h === null || o === null) && !a && !b) return old;
    if (old && old.phone === p) LS.set('me', null);
    return null;
  }

  function css() {
    if ($('#jtrCss')) return;
    const st = document.createElement('style'); st.id = 'jtrCss';
    st.textContent = `
#jtr{position:fixed;inset:0;z-index:160;overflow-y:auto;background:#fdf7fa;color:#24162f;font-family:'Plus Jakarta Sans',system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
#jtr *{box-sizing:border-box}#jtr button{font-family:inherit;cursor:pointer}
#jtr .wrap{max-width:520px;margin:0 auto;padding-bottom:40px}
#jtr .hd{color:#fff;padding:14px 16px 18px;border-radius:0 0 24px 24px;background:radial-gradient(circle at 108% -12%,rgba(224,85,162,.6) 0 110px,transparent 111px),linear-gradient(160deg,#41205f,#2a1240)}
#jtr .h1{display:flex;align-items:center;gap:12px}
#jtr .lg{width:48px;height:48px;border-radius:50%;background:#fff;display:grid;place-items:center;flex:0 0 48px;box-shadow:0 0 0 3px #e055a2}
#jtr .lg img{width:42px;height:42px;object-fit:contain}
#jtr .h1 b{display:block;font-size:17px}#jtr .h1 small{display:block;font-size:12px;opacity:.85;margin-top:2px}
#jtr .lo{margin-left:auto;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);color:#fff;border-radius:10px;padding:7px 10px;font-weight:700;font-size:12px}
#jtr .tabs{display:flex;gap:6px;margin:14px 16px 4px;background:#fff;border:1px solid #f0e2ea;border-radius:14px;padding:4px}
#jtr .tabs button{flex:1;border:0;background:none;border-radius:10px;padding:10px 4px;font-weight:800;font-size:13px;color:#7a6a7c}
#jtr .tabs button.on{background:#34194f;color:#fff}
#jtr .tabs i{font-style:normal;display:inline-block;min-width:18px;padding:0 5px;margin-left:4px;border-radius:9px;background:#e055a2;color:#fff;font-size:11px}
#jtr .list{padding:8px 16px}
#jtr .card{background:#fff;border:1px solid #f0e2ea;border-radius:18px;padding:14px;margin-bottom:12px;box-shadow:0 4px 14px rgba(52,25,79,.06)}
#jtr .top{display:flex;justify-content:space-between;gap:8px}
#jtr .top b{font-size:16px}#jtr .top small{display:block;color:#7a6a7c;font-size:12px;margin-top:2px}
#jtr .amt{text-align:right;font-weight:800;font-size:17px}#jtr .amt small{display:block;font-size:11px;font-weight:800;margin-top:2px}
#jtr .cod{color:#c0392b}#jtr .paid{color:#1f9d55}
#jtr .tag{display:inline-block;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;margin-top:6px}
#jtr .t-ready{background:#effaf3;color:#1f9d55}#jtr .t-prep{background:#e4f0ff;color:#1d5fbf}#jtr .t-out{background:#fff0e6;color:#d9480f}#jtr .t-done{background:#f1e7f6;color:#34194f}
#jtr .addr{margin:10px 0;padding:10px;border-radius:12px;background:#fbf3f8;font-size:13px}
#jtr .addr b{display:block;font-size:12px;color:#7a6a7c;margin-bottom:2px}
#jtr .items{font-size:13px;color:#4a3d52;margin-bottom:10px}
#jtr .acts{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
#jtr .acts a,#jtr .acts button{display:block;text-align:center;text-decoration:none;border:1px solid #f0e2ea;background:#fff;color:#34194f;border-radius:12px;padding:10px 4px;font-weight:800;font-size:12.5px}
#jtr .big{grid-column:1/-1;border:0!important;color:#fff!important;font-size:15px!important;padding:14px!important}
#jtr .pick{background:#34194f!important}#jtr .deliv{background:#1f9d55!important}
#jtr .from{display:flex;align-items:center;gap:8px;margin:0 0 10px;padding:8px 10px;border-radius:12px;font-size:12.5px;font-weight:700;background:var(--ob);color:var(--oc)}
#jtr .from b{font-size:14px;font-weight:800}#jtr .from a{margin-left:auto;color:inherit;text-decoration:none;font-weight:800;border:1px solid currentColor;border-radius:9px;padding:5px 9px;white-space:nowrap}
#jtr .o1{--oc:#a01b66;--ob:#fdeaf4}#jtr .o2{--oc:#a34b00;--ob:#fff1e0}
#jtr .flt{display:flex;gap:6px;margin:8px 16px 0}#jtr .flt button{border:1px solid #f0e2ea;background:#fff;color:#7a6a7c;border-radius:999px;padding:7px 13px;font-weight:800;font-size:12.5px}#jtr .flt button.on{background:#e055a2;border-color:#e055a2;color:#fff}
#jtr .day{display:flex;justify-content:space-between;align-items:baseline;margin:14px 2px 8px}#jtr .day b{font-size:15px}#jtr .day span{font-size:12.5px;font-weight:700;color:#7a6a7c}
#jtr .hl{background:#fff;border:1px solid #f0e2ea;border-radius:16px;overflow:hidden}#jtr .hr{display:flex;justify-content:space-between;gap:10px;padding:12px 14px;border-top:1px solid #f6ebf1}#jtr .hr:first-child{border-top:0}#jtr .hr b{font-size:14.5px}#jtr .hr small{display:block;color:#7a6a7c;font-size:12px;margin-top:2px}#jtr .hr .amt{font-size:15.5px;white-space:nowrap}#jtr .hr .amt small.cod{color:#c0392b}#jtr .hr .amt small.paid{color:#1f9d55}
#jtr .more{display:block;width:100%;margin:16px 0 0;border:1px solid #f0e2ea;background:#fff;color:#34194f;border-radius:14px;padding:13px;font-weight:800;font-size:13.5px}
#jtr .sec{display:flex;align-items:center;gap:7px;margin:16px 2px 9px;font-size:16px;font-weight:800}#jtr .sec:first-child{margin-top:8px}#jtr .sec i{font-style:normal;min-width:24px;text-align:center;border-radius:999px;padding:2px 8px;background:#e055a2;color:#fff;font-size:13px}#jtr .sec.z{color:#7a6a7c}#jtr .sec.z i{background:#eadfe9;color:#7a6a7c}#jtr .none{margin:0 2px 6px;color:#8a7a94;font-size:13.5px}
#jtr .gone{margin:12px 16px 0;padding:13px 14px;border-radius:16px;background:#ffe9ed;border:1.5px solid #f3a3b3;color:#7c1230}#jtr .gone b{display:block;font-size:16px}#jtr .gone span{display:block;font-size:13.5px;margin:4px 0 10px}#jtr .gone div{display:flex;gap:8px}#jtr .gone a,#jtr .gone button{flex:1;text-align:center;text-decoration:none;border:0;border-radius:11px;padding:11px;font-weight:800;font-size:13.5px;background:#7c1230;color:#fff}#jtr .gone button{background:#fff;color:#7c1230}
#jtr .sb{margin:12px 16px 0;padding:12px 14px;border-radius:16px;background:#eaf8f0;border:1px solid #bfe6cf;color:#14532d;font-size:13px}#jtr .sb b{display:block;font-size:14px}#jtr .sb span{display:block;margin-top:3px}#jtr .sb a,#jtr .sb button{display:block;width:100%;margin-top:10px;text-align:center;text-decoration:none;border:0;border-radius:11px;padding:12px;font-weight:800;font-size:13.5px;background:#1f7a48;color:#fff}#jtr .sb.bad{background:#ffe9ed;border-color:#f3a3b3;color:#7c1230}#jtr .sb.bad button{background:#7c1230}
#jtr .waitn{margin-top:6px;font-size:12px;color:#8a4b00;font-weight:700}
#jtr .warn{margin:10px 16px 0;padding:9px 12px;border-radius:12px;background:#fff4e0;color:#8a4b00;font-size:12.5px;font-weight:700}
#jtr .empty{text-align:center;color:#7a6a7c;padding:40px 10px}
#jtr .m{position:fixed;inset:0;z-index:170;background:rgba(20,8,30,.6);display:flex;align-items:center;justify-content:center;padding:16px}
#jtr .m .in{background:#fff;border-radius:18px;padding:18px;max-width:360px;width:100%}
#jtr .m h3{margin:0 0 6px}#jtr .m p{margin:0 0 14px;color:#4a3d52;font-size:14px}
#jtr .m .cl{display:block;text-align:center;margin-top:10px;padding:12px;border-radius:12px;border:1px solid #f0e2ea;text-decoration:none;color:#34194f;font-weight:800}
#jtr .m .row{display:flex;gap:8px}#jtr .m .row button{flex:1;border:0;border-radius:12px;padding:13px;font-weight:800}
#jtr .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#24162f;color:#fff;padding:10px 16px;border-radius:12px;font-size:13px;display:none;z-index:180}`;
    document.head.appendChild(st);
  }
  function toast(t) { const el = $('#jtr .toast'); if (!el) return; el.textContent = t; el.style.display = 'block'; clearTimeout(R._tt); R._tt = setTimeout(() => el.style.display = 'none', 2800); }
  function chime() {
    try { R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)(); const ac = R.ac; if (ac.state === 'suspended') ac.resume(); const t = ac.currentTime;
      [[988, 0], [1319, .18], [1760, .36]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.4, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .45); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + .5); });
      if (navigator.vibrate) navigator.vibrate([250, 120, 250]); } catch (e) { }
  }

  // which list an order belongs to, for this delivery boy
  const live = o => o.orderType === 'delivery' && !['cancelled', 'rejected', 'requested'].includes(o.status);
  const dayStart = () => { const d = new Date(); if (d.getHours() < 5) d.setDate(d.getDate() - 1); d.setHours(5, 0, 0, 0); return d.getTime(); };   // the shop's day, not midnight
  const toPick = o => live(o) && !['out', 'delivered'].includes(o.dStage) && msOf(o.timestamp) >= dayStart() && (o.dStage || kotOn(o) || o.status === 'pending' || o.status === 'completed');
  // on the way: picked up by him, or sent out by the outlet without anybody's name on it (then every delivery boy sees it)
  const mine = o => live(o) && o.dStage === 'out' && (!o.riderPhone || o.riderPhone === R.me.phone);
  const doneAt = o => o.deliveredAt || (o.dStageAt && o.dStageAt.delivered) || 0;
  const doneMine = o => o.dStage === 'delivered' && o.riderPhone === R.me.phone;
  const doneHere = o => doneMine(o) || (live(o) && o.dStage === 'delivered' && !o.riderPhone);   // also what the outlet marked delivered without a name

  // ── his own past deliveries, from both outlets (today's come from the live list) ──
  async function loadHist() {
    if (R.hBusy) return; R.hBusy = true;
    try {
      const { collection, query, where, getDocs } = window.firebaseModules, from = Date.now() - R.days * 864e5;
      await Promise.all(Object.values(R.src).filter(x => x.db).map(async x => {
        try { const s = await getDocs(query(collection(x.db, 'orders'), where('pickedAt', '>=', from))); R.hist[x.o.id] = s.docs.map(d => ({ ...d.data(), id: d.id, _o: x.o.id, _k: x.o.id + '~' + d.id })).filter(doneMine); } catch (e) { }
      }));
    } finally { R.hBusy = false; R.hAt = Date.now(); render(); }
  }
  const dayOf = v => { const d = new Date(v), a = new Date(), k = x => x.toDateString(); if (k(d) === k(a)) return 'Today'; a.setDate(a.getDate() - 1); return k(d) === k(a) ? 'Yesterday' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const row = o => { const loc = locOf(o); return `<div class="hr"><div><b>${esc(o.customerName || 'Customer')}</b><small>${Object.keys(R.src).length > 1 ? esc((R.src[o._o] || { o: {} }).o.name) + ' · ' : ''}${loc && loc.addr ? esc(loc.addr) + ' · ' : ''}${tm(doneAt(o))}${o.riderPhone ? '' : ' · marked by the outlet'}</small></div><div class="amt">₹${o.total}<small class="${o.codCollected ? 'cod' : 'paid'}">${o.codCollected ? 'CASH TAKEN' : o.status === 'completed' ? 'PAID' : 'NOT PAID'}</small></div></div>`; };
  function history(today) {
    const m = new Map(); Object.values(R.hist).flat().filter(o => !R.only || o._o === R.only).forEach(o => m.set(o._k, o)); today.forEach(o => m.set(o._k, o));
    const L = [...m.values()].sort((a, b) => doneAt(b) - doneAt(a)), cash = l => l.filter(o => o.codCollected).reduce((s, o) => s + (Number(o.total) || 0), 0), G = new Map();
    L.forEach(o => { const d = dayOf(doneAt(o) || msOf(o.timestamp)); G.set(d, (G.get(d) || []).concat(o)); }); if (!G.has('Today')) { const e = [...G]; G.clear(); G.set('Today', []); e.forEach(([k, v]) => G.set(k, v)); }
    return [...G].map(([d, l]) => `<div class="day"><b>${d}</b><span>${l.length} delivered${cash(l) ? ` · cash ₹${cash(l)}` : ''}</span></div>${l.length ? `<div class="hl">${l.map(row).join('')}</div>` : '<div class="empty" style="padding:14px 10px">Nothing delivered yet today.</div>'}`).join('')
      + `<button class="more" data-jtrmore>${R.hBusy ? 'Loading…' : R.days === 7 ? 'Show the last 30 days' : 'Last 30 days shown · refresh'}</button>`;
  }

  function locOf(o) {
    if (o.deliveryLoc && typeof o.deliveryLoc.lat === 'number') return o.deliveryLoc;
    return R.locs[o._o + o.phone] || null;
  }
  async function loadLoc(o) {   // app orders without a pin on the order: use the customer's saved pin
    const k = o._o + o.phone; if (locOf(o) || R.locs[k] === null || o.orderSource !== 'customer') return;
    R.locs[k] = null;
    try { const { doc, getDoc } = window.firebaseModules; const c = await getDoc(doc(R.src[o._o].db, 'customers', String(o.phone)));
      const l = c.exists() && c.data().lastDeliveryLoc; if (l && typeof l.lat === 'number') { R.locs[k] = l; render(); } } catch (e) { }
  }

  function card(o) {
    const loc = locOf(o); loadLoc(o);
    const ph = String(o.phone || '').replace(/\D/g, '').slice(-10);
    const paid = o.status === 'completed';
    const ready = o.kotStatus === 'completed';
    const tag = o.dStage === 'delivered' ? `<span class="tag t-done">✔ Delivered ${tm(doneAt(o))}</span>`
      : o.dStage === 'out' ? `<span class="tag t-out">➤ On the way · ${o.riderPhone ? 'picked ' + tm(o.pickedAt || (o.dStageAt || {}).out) : 'sent out by the outlet ' + tm((o.dStageAt || {}).out)}</span>`
      : ready ? '<span class="tag t-ready">✅ Food ready — pick up now</span>' : '<span class="tag t-prep">♨ Being prepared</span>';
    const due = o.etaAt ? ` · deliver by ${tm(o.etaAt)}` : '';
    const map = loc ? `https://maps.google.com/?q=${loc.lat},${loc.lng}` : '';
    const addr = loc ? `${loc.house ? esc(loc.house) + '<br>' : ''}${esc(loc.addr || 'Pinned location')}` : (o.orderSource === 'customer' ? 'Loading the customer pin…' : 'Manual order — ask the outlet for the address');
    const acts = [`<a href="tel:+91${ph}">☎ Call</a>`, `<a href="https://wa.me/91${ph}" target="_blank" rel="noopener">💬 WhatsApp</a>`, map ? `<a href="${map}" target="_blank" rel="noopener">🧭 Map</a>` : '<button disabled style="opacity:.4">🧭 Map</button>'];
    if (toPick(o)) acts.push(`<button class="big pick" data-jtrpick="${o._k}">🛵 Pick up this order</button>`);
    if (mine(o)) acts.push(`<button class="big deliv" data-jtrdone="${o._k}">✔ Mark delivered${paid ? '' : ' · collect ₹' + o.total}</button>`);
    const q = R.src[o._o].o, from = many() ? `<div class="from ${q.id === 'jt-s-pos' ? 'o2' : 'o1'}"><span>🏪 Pick up from</span><b>${esc(q.name)}</b>${q.phone ? `<a href="tel:+91${esc(q.phone)}">☎ Outlet</a>` : ''}</div>` : '';
    return `<div class="card">${from}<div class="top"><div><b>${esc(o.customerName || 'Customer')}</b><small>+91 ${esc(ph)} · ordered ${tm(msOf(o.timestamp))}${due}</small>${tag}${o._wait && Date.now() - o._wait > 6000 ? '<div class="waitn">⏳ Telling the outlet…</div>' : ''}</div>
      <div class="amt">₹${o.total}<small class="${paid ? 'paid' : 'cod'}">${paid ? 'PAID' : 'COLLECT CASH'}</small></div></div>
      <div class="addr"><b>📍 Deliver to</b>${addr}</div>
      <div class="items">${(o.items || []).map(i => `${i.qty} × ${esc(i.name)}`).join('<br>')}</div>
      <div class="acts">${acts.join('')}</div></div>`;
  }

  const many = () => Object.keys(R.src).length > 1;
  const names = () => Object.values(R.src).map(x => x.o.name).filter(Boolean).join(' + ');
  function render() {
    const root = $('#jtr'); if (!root) return;
    const nm = names() || OUTLET(), hb = $('#jtr .jtrB'); if (hb) hb.textContent = BRAND() + (nm ? ' · ' + nm : '');   // outlet names arrive after the first paint
    document.title = 'Delivery · ' + BRAND() + (nm ? ' · ' + nm : '');
    R.orders = Object.values(R.src).flatMap(x => x.orders).sort((a, b) => msOf(b.timestamp) - msOf(a.timestamp));
    if (R.only && !R.src[R.only]) R.only = '';
    const see = R.orders.filter(o => !R.only || o._o === R.only), pick = see.filter(toPick), my = see.filter(mine), today = see.filter(o => doneHere(o) && dayOf(doneAt(o) || msOf(o.timestamp)) === 'Today').sort((a, b) => doneAt(b) - doneAt(a));
    const n = { now: pick.length + my.length, done: today.length };
    root.querySelectorAll('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === R.tab); const i = b.querySelector('i'); if (i) { i.textContent = n[b.dataset.t]; i.style.display = n[b.dataset.t] ? '' : 'none'; } });
    const inTab = o => R.tab === 'done' ? doneHere(o) : toPick(o) || mine(o), cnt = id => R.orders.filter(o => o._o === id && inTab(o)).length;
    $('#jtr .flt').innerHTML = many() ? `<button data-jtro="" class="${R.only ? '' : 'on'}">Both outlets</button>` + Object.values(R.src).map(x => `<button data-jtro="${x.o.id}" class="${R.only === x.o.id ? 'on' : ''}">${esc(x.o.name)}${R.tab === 'done' ? '' : ` (${cnt(x.o.id)})`}</button>`).join('') : '';
    share(); bar();
    const wait = Object.values(R.src).some(x => x.first && !x.err), ds = dayStart();
    $('#jtr .wl').innerHTML = R.gone.map((g, i) => `<div class="gone"><b>❌ ${esc(g.name)} · ₹${g.total}</b><span>${g.why === 'cancelled' ? 'The outlet cancelled this order.' : g.why === 'given' ? 'This order was given to ' + esc(g.to || 'someone else') + '.' : 'The outlet removed this order.'} Call the outlet before you go.</span><div><a href="tel:+91${esc(g.ph)}">☎ ${esc(g.shop)} outlet</a><button data-jtrgone="${i}">OK</button></div></div>`).join('')
      + Object.values(R.src).filter(x => x.err).map(x => `<div class="warn">⚠ ${esc(x.o.name)}: orders could not load. Check the internet, or call the outlet.</div>`).join('');
    const sec = (ic, t, l, body, none) => `<h4 class="sec ${l ? '' : 'z'}">${ic} ${t}<i>${l}</i></h4>${l ? body : `<div class="none">${none}</div>`}`;
    $('#jtr .list').innerHTML = R.tab === 'done' ? (wait && !today.length ? '<div class="empty">Loading…</div>' : history(see.filter(doneHere)))
      : sec('🛵', 'On the way', my.length, my.map(card).join(''), wait ? 'Loading…' : 'No order with you right now.')
      + sec('📦', 'To pick up', pick.length, pick.map(card).join(''), wait ? 'Loading…' : 'Nothing waiting. New orders appear here with a sound. 🔔')
      + sec('✔', 'Delivered today', today.length, `<div class="hl">${today.map(row).join('')}</div>`, 'Nothing delivered yet today.');
  }
  // His orders on the way are remembered on the phone. If one stops being his without being delivered, he is told why.
  function remember(x) {
    const k0 = 'on_' + x.o.id, was = LS.get(k0, []), now = x.orders.filter(o => live(o) && o.dStage === 'out' && o.riderPhone === R.me.phone);
    was.forEach(w => { if (now.some(o => o.id === w.id) || w.rider !== R.me.phone) return; const o = x.orders.find(q => q.id === w.id);
      const why = !o ? (w.at > Date.now() - 20 * 36e5 ? 'removed' : '') : o.status === 'cancelled' || o.status === 'rejected' ? 'cancelled' : o.dStage === 'delivered' ? '' : o.riderPhone && o.riderPhone !== R.me.phone ? 'given' : '';
      if (why) { R.gone.unshift({ name: w.name, total: w.total, why, to: o && o.riderName, shop: x.o.name, ph: x.o.phone, at: Date.now() }); R.gone = R.gone.slice(0, 5); LS.set('gone', R.gone); chime(); } });
    LS.set(k0, now.map(o => ({ id: o.id, rider: R.me.phone, name: o.customerName || 'Customer', total: o.total, at: msOf(o.timestamp), full: JSON.parse(JSON.stringify({ ...o, timestamp: msOf(o.timestamp) })) })));
  }

  function ask(title, text, okLabel, okColor) {
    return new Promise(res => {
      const m = document.createElement('div'); m.className = 'm';
      m.innerHTML = `<div class="in"><h3>${title}</h3><p>${text}</p><div class="row"><button class="no" style="background:#f1e7f6;color:#34194f">Cancel</button><button class="yes" style="background:${okColor};color:#fff">${okLabel}</button></div></div>`;
      $('#jtr').appendChild(m);
      m.querySelector('.no').onclick = () => { m.remove(); res(false); };
      m.querySelector('.yes').onclick = () => { m.remove(); res(true); };
    });
  }

  // ── his presses: on the phone first, then to his record, then the outlet's screen puts them on the order ──
  const jobsOf = oid => R.jobs[oid] = R.jobs[oid] || LS.get('jobs_' + oid, {});
  function keepJobs(oid) { const J = jobsOf(oid); for (const id in J) if (Date.now() - (J[id].done || J[id].out || 0) > 24 * 36e5) delete J[id]; LS.set('jobs_' + oid, J); }
  function press(o, job) { const J = jobsOf(o._o); J[o.id] = { ...(J[o.id] || {}), ...job, new: 1 }; keepJobs(o._o); const x = R.src[o._o]; relook(x); remember(x); render(); return send(o._o); }
  async function send(oid) {
    const x = R.src[oid], J = jobsOf(oid), ids = Object.keys(J).filter(id => J[id].new); if (!x || !x.db || !ids.length || !R.me) return true;
    const all = {}; for (const id in J) { const { new: _, ...j } = J[id]; all[id] = j; }
    try { await JTTrack.put(x.db, R.me.phone, { 'rider.name': R.me.name, 'rider.jobs': all }); ids.forEach(id => { if (J[id]) delete J[id].new; }); LS.set('jobs_' + oid, J); render(); return true; }
    catch (e) { console.warn('press kept for later:', e.message); return false; }
  }
  function relook(x) { if (x && x.raw) x.orders = x.raw.map(q => JTTrack.over(q, jobsOf(x.o.id)[q.id], R.me)); }
  setInterval(() => { if (R.me) Object.keys(R.src).forEach(send); }, 15000);

  // ── Pick up works at the outlet, Delivered at the customer (JTTrack.NEAR) ──
  const fix = age => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ at: [p.coords.latitude, p.coords.longitude], acc: Math.round(p.coords.accuracy || 0) }), e => W.now && Date.now() - W.nowAt < 60000 && e.code !== 1 ? ok({ at: [W.now.lat, W.now.lng], acc: W.now.acc }) : no(e), { enableHighAccuracy: true, timeout: 15000, maximumAge: age }) : no({ code: 2 }));
  // → metres from the place, or null when he is not there (he has then been told why)
  async function near(place, r, what, o) {
    const shop = R.src[o._o].o, call = `<a class="cl" href="tel:+91${esc(shop.phone || '')}">☎ ${esc(shop.name || 'Outlet')} outlet</a>`;
    for (let again = false; ; again = true) {
      const w = note('📍 Checking where you are…', ''); let p = null, e = null; try { p = await fix(again ? 0 : 3000); } catch (x) { e = x; } w.remove();
      if (p) { const m = JTTrack.metres(p.at, place); if (JTTrack.inside(m, p.acc, r)) return m;
        if (!await tell(`📍 You are not at ${what} yet`, `You are <b>${m < 1000 ? m + ' m' : (m / 1000).toFixed(1) + ' km'}</b> away. This button works within ${r} m.<br><br>Already there and it still says this? Wait a few seconds and try again, or call the outlet: they can mark it from the POS.`, call)) return null;
      } else if (!await tell(e && e.code === 1 ? '📍 Location is not allowed' : '📍 Your location was not found', `${e && e.code === 1 ? 'Allow location for this app in the phone settings.' : 'Switch on location (GPS) and stand in the open for a moment.'} Without it the button cannot work. The outlet can still mark the order from the POS.`, call)) return null;
    }
  }
  function note(h, t) { const m = document.createElement('div'); m.className = 'm'; m.innerHTML = `<div class="in"><h3>${h}</h3>${t ? `<p>${t}</p>` : ''}</div>`; $('#jtr').appendChild(m); return m; }
  function tell(h, t, call) { return new Promise(res => { const m = note(h, t); m.firstChild.insertAdjacentHTML('beforeend', `<div class="row"><button class="no" style="background:#f1e7f6;color:#34194f">Close</button><button class="yes" style="background:#34194f;color:#fff">Try again</button></div>${call}`); m.querySelector('.no').onclick = () => { m.remove(); res(false); }; m.querySelector('.yes').onclick = () => { m.remove(); res(true); }; }); }

  async function pickUp(id) {
    const o = R.orders.find(x => x._k === id); if (!o) return; const db = R.src[o._o].db, shop = { ...R.src[o._o].o, ...(o._o === home().id ? shopAt() : {}) }, m = shop.at ? await near(shop.at, JTTrack.NEAR.shop, `the ${esc(shop.name)} outlet`, o) : 0; if (m == null) return;
    if (!await ask('🛵 Pick up?', `${many() ? `From <b>${esc(R.src[o._o].o.name)}</b> outlet<br>` : ''}${esc(o.customerName || '')} · ₹${o.total}${o.status === 'completed' ? ' (paid)' : ' — collect cash'}<br>Everyone will see that you are on the way.`, 'Yes, picked up', '#34194f')) return;
    try {   // someone else may have been quicker; without network we trust the list on the screen
      const { doc, getDoc } = window.firebaseModules, q = await Promise.race([getDoc(doc(db, 'orders', o.id)), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]), d = q.exists() ? q.data() : null;
      if (!d) return toast('The outlet removed this order'); if (!live(d)) return toast('The outlet cancelled this order');
      if (d.riderPhone && d.riderPhone !== R.me.phone) return toast('Already picked up by ' + (d.riderName || 'someone else')); if (d.dStage === 'delivered') return toast('This order is already delivered');
    } catch (e) { }
    R.tab = 'now'; const sent = await press(o, { s: 'out', out: Date.now(), m: { out: m } });
    toast(sent ? 'Picked up. Have a safe ride!' : 'Picked up. It will reach the outlet when the internet is back'); $('#jtr').scrollTop = 0;
  }
  async function delivered(id) {
    const o = R.orders.find(x => x._k === id); if (!o) return; const h = locOf(o), m = h ? await near([h.lat, h.lng], JTTrack.NEAR.home, 'the customer', o) : -1; if (m == null) return;   // a phone order has no pin: nothing to check against
    if (!await ask('✔ Delivered?', `${esc(o.customerName || '')}${o.status === 'completed' ? ' · already paid' : ` · did you collect <b>₹${o.total}</b>?`}`, o.status === 'completed' ? 'Yes, delivered' : 'Delivered + cash collected', '#1f9d55')) return;
    const sent = await press(o, { s: 'delivered', out: o.pickedAt || (o.dStageAt || {}).out || Date.now(), done: Date.now(), cod: o.status !== 'completed', m: { ...((jobsOf(o._o)[o.id] || {}).m || {}), ...(m >= 0 ? { delivered: m } : {}) } }); R.hAt = 0;
    toast(sent ? 'Marked delivered ✔' : 'Marked delivered. It will reach the outlet when the internet is back');
  }

  // ── sharing where he is, only while an order is on the way ──
  const native = () => window.JTNative && typeof JTNative.track === 'function' ? window.JTNative : null, android = /Android/i.test(navigator.userAgent);
  const W = { id: null, last: null, at: 0, sig: '', lock: null, err: '' };
  function share() {
    const on = R.me ? Object.values(R.src).flatMap(x => x.orders).filter(o => live(o) && o.dStage === 'out' && o.riderPhone === R.me.phone) : [], outs = [...new Set(on.map(o => o._o))], sig = on.map(o => o._k).sort().join(); if (sig === W.sig) return; const was = W.outs || []; W.sig = sig; W.n = on.length; W.outs = outs;
    const T = outs.map(id => ({ p: id, k: ((OUTLETS.find(q => q.id === id) || {}).cfg || {}).apiKey || '', o: on.filter(o => o._o === id).map(o => o.id) }));
    if (native()) { try { if (on.length) JTNative.track(JSON.stringify({ phone: R.me.phone, name: R.me.name, n: on.length, t: T })); else JTNative.stop(); } catch (e) { console.warn(e); } }
    else { if (on.length && W.id == null && navigator.geolocation) W.id = navigator.geolocation.watchPosition(moved, e => { W.err = e.code === 1 ? 'off' : 'none'; bar(); }, { enableHighAccuracy: true, maximumAge: 5000 }); if (!on.length && W.id != null) { navigator.geolocation.clearWatch(W.id); W.id = null; W.last = null; } if (on.length && W.last) moved(null, true); }
    was.filter(id => !outs.includes(id) && R.src[id] && R.src[id].db).forEach(id => JTTrack.put(R.src[id].db, (R.me || W.me || {}).phone, { 'rider.pos': null }).catch(() => { })); W.me = R.me || W.me;
    awake(on.length > 0); bar();
  }
  function moved(p, again) {   // this page only: every 25 m, or once a minute standing still
    if (p) { W.err = ''; W.now = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy || 0) }; W.nowAt = Date.now(); bar(); } if (!W.now || !W.n || W.now.acc > 500) return;
    const d = W.last ? JTTrack.km([W.last.lat, W.last.lng], [W.now.lat, W.now.lng]) * 1000 : 1e9, dt = Date.now() - W.at; if (!again && (dt < 8000 || (d < 25 && dt < 60000))) return; W.last = W.now; W.at = Date.now();
    (W.outs || []).forEach(id => { const x = R.src[id]; if (x && x.db) JTTrack.put(x.db, R.me.phone, { 'rider.pos': { ...W.now, at: Date.now(), n: W.n } }).catch(() => { }); });
  }
  // back in the app, or "Allow" was just pressed: if the phone has stopped sending although an order is on the way, start it again
  function recheck() { if (!R.me) return; try { if (native() && W.n) { const s = JSON.parse(JTNative.state() || '{}'); if (s.on === false && s.perm) { W.sig = ''; share(); } } } catch (e) { } bar(); }
  async function awake(on) { try { if (on && !W.lock && navigator.wakeLock && !native()) W.lock = await navigator.wakeLock.request('screen'); if (!on && W.lock) { W.lock.release(); W.lock = null; } } catch (e) { W.lock = null; } }
  function bar() {
    const b = $('#jtr .shr'); if (!b) return; let st = {}; try { if (native() && JTNative.state) st = JSON.parse(JTNative.state() || '{}'); } catch (e) { } let h = '';
    if (native()) {
      if (st.perm === false) h = `<div class="sb bad"><b>📍 Location is not allowed.</b><span>The customer and the outlet cannot see you coming.</span><button data-jtrn="perm">Allow location</button></div>`;
      else if (st.gps === false) h = `<div class="sb bad"><b>📍 Location is switched off on this phone.</b><button data-jtrn="gps">Switch it on</button></div>`;
      else if (W.n) h = `<div class="sb"><b>📍 Your location is shared</b><span>With the outlet and the customer, until you mark delivered. You can lock the phone or use Maps.</span>${st.battery === false ? '<button data-jtrn="battery">Keep it running with the screen off</button>' : ''}</div>`;
    } else if (W.n) h = W.err === 'off' ? '<div class="sb bad"><b>📍 Location is blocked for this page.</b><span>Allow it in the browser settings, so the customer can see you coming.</span></div>' : `<div class="sb"><b>📍 Your location is shared while this page is open</b><span>It stops when the phone is locked or Maps is open.</span>${android ? '<a href="https://juicetherapy.pages.dev/jt-delivery.apk">📲 Install the delivery app</a>' : ''}</div>`;
    else if (android) h = '<div class="sb"><b>📲 Get the delivery app</b><span>Then the customer can follow you also when your phone is locked.</span><a href="https://juicetherapy.pages.dev/jt-delivery.apk">Install</a></div>';
    if (b._h !== h) { b._h = h; b.innerHTML = h; }
  }

  // one live list per outlet; if one cannot load, the other keeps working
  async function listen(o) {
    const was = R.src[o.id], saved = LS.get('on_' + o.id, []).filter(w => w.rider === R.me.phone && w.full).map(w => ({ ...w.full, id: w.id, _o: o.id, _k: o.id + '~' + w.id }));   // his orders are on the screen before the network answers
    const x = R.src[o.id] = { o, orders: was ? was.orders : saved, first: was ? was.first : true, err: '', unsub: null, db: null, at: Date.now() }, gone = () => R.src[o.id] !== x;
    if (was && was.unsub) was.unsub();
    try {
      const { collection, query, where, onSnapshot, Timestamp } = window.firebaseModules, db = x.db = await dbOf(o); if (gone()) return;
      if (was && was.unmail) was.unmail(); x.unmail = JTTrack.watch(db, R.me.phone, rec => { const J = jobsOf(o.id), S = (rec && rec.jobs) || {}; let n = 0; for (const id in S) if (!J[id] || (!J[id].new && (S[id].done || 0) > (J[id].done || 0))) { J[id] = S[id]; n++; } if (n) { keepJobs(o.id); relook(x); render(); } }); send(o.id);   // presses made on another phone
      x.unsub = onSnapshot(query(collection(db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(new Date(Date.now() - 24 * 36e5)))), snap => {   // the last 24 hours, so an order taken before midnight stays
        if (gone()) return; const cached = snap.metadata && snap.metadata.fromCache; if (cached && !snap.docs.length) return;   // offline start: keep what is on the screen
        x.err = ''; x.at = Date.now(); x.raw = snap.docs.map(d => ({ ...d.data(), id: d.id, _o: o.id, _k: o.id + '~' + d.id })).filter(q => q.orderType === 'delivery'); relook(x);
        const fresh = x.orders.filter(toPick).filter(q => !R.seen.has(q._k));
        x.orders.forEach(q => R.seen.add(q._k));
        if (fresh.length && !x.first) { chime(); toast('🔔 New order to pick up' + (many() ? ' — ' + o.name : '')); }
        if (!cached) remember(x); x.first = false; render();
      }, e => { x.err = e.message || 'error'; x.unsub = null; render(); again(o, x); });
    } catch (e) { x.err = e.message || 'error'; render(); again(o, x); }
  }
  // back from Maps, a call or a dead zone: phones freeze pages in the background, so ask for the list again
  function wake() { if (!R.me || document.visibilityState === 'hidden') return; W.lock = null; if (W.n) awake(true); recheck(); Object.keys(R.src).forEach(send); Object.values(R.src).forEach(x => { if (x.err || Date.now() - x.at > 20000) listen(x.o); }); render(); }
  function again(o, x) { setTimeout(() => { if (R.src[o.id] === x && x.err) { if (x.unsub) x.unsub(); listen(o); } }, 20000); }   // keep trying quietly

  function start(me) {
    R.me = me; css(); R.gone = LS.get('gone', []).filter(g => g.at > Date.now() - 12 * 36e5);
    if (!$('#cv2font')) { const f = document.createElement('link'); f.id = 'cv2font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap'; document.head.appendChild(f); }
    let root = $('#jtr');
    if (!root) {
      root = document.createElement('div'); root.id = 'jtr';
      root.innerHTML = `<div class="wrap"><div class="hd"><div class="h1"><div class="lg"><img src="logo-192.png" alt=""></div>
        <div><b class="jtrB">${esc(BRAND())}${OUTLET() ? ' · ' + esc(OUTLET()) : ''}</b><small>Delivery panel · ${esc(me.name)}</small></div><button class="lo" data-jtrlo>Logout</button></div></div>
        <div class="tabs"><button data-t="now" class="on">Orders<i></i></button><button data-t="done">History<i></i></button></div>
        <div class="flt"></div><div class="wl"></div><div class="shr"></div>
        <div class="list"><div class="empty">Loading orders…</div></div></div><div class="toast"></div>`;
      document.body.appendChild(root);
      root.addEventListener('click', e => {
        const t = e.target.closest('[data-t],[data-jtro],[data-jtrpick],[data-jtrdone],[data-jtrlo],[data-jtrmore],[data-jtrgone],[data-jtrn]'); if (!t) return;
        if (t.dataset.jtrn) { try { JTNative.fix(t.dataset.jtrn); } catch (e) { } return; }
        if (t.dataset.t) { R.tab = t.dataset.t; render(); if (R.tab === 'done' && !(R.hAt > Date.now() - 60000)) loadHist(); return; }
        if (t.dataset.jtrgone != null) { R.gone.splice(+t.dataset.jtrgone, 1); LS.set('gone', R.gone); render(); return; }
        if (t.dataset.jtrmore != null) { R.days = 30; loadHist(); render(); return; }
        if (t.dataset.jtro != null) { R.only = t.dataset.jtro; render(); return; }
        if (t.dataset.jtrpick) return pickUp(t.dataset.jtrpick);
        if (t.dataset.jtrdone) return delivered(t.dataset.jtrdone);
        if (t.dataset.jtrlo != null) { LS.set('me', null); stop(); if (window.logout) window.logout(); }
      });
      document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); window.addEventListener('pageshow', wake); window.addEventListener('jtnative', recheck);
      document.addEventListener('pointerdown', () => { try { R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)(); if (R.ac.state === 'suspended') R.ac.resume(); } catch (e) { } }, { passive: true });
    }
    root.style.display = ''; document.body.classList.add('cv2on');
    if (!Object.keys(R.src).length) { if (me.atHome !== false) listen(home()); const o = other(); if (o && me.atOther !== false) listen(o); }
    render();
  }
  function stop() { const src = R.src; Object.values(src).forEach(x => { if (x.unsub) x.unsub(); if (x.unmail) x.unmail(); }); if (W.n) { const me = R.me; (W.outs || []).forEach(id => { if (src[id] && src[id].db && me) JTTrack.put(src[id].db, me.phone, { 'rider.pos': null }).catch(() => { }); }); if (native()) try { JTNative.stop(); } catch (e) { } if (W.id != null) navigator.geolocation.clearWatch(W.id); Object.assign(W, { id: null, last: null, now: null, sig: '', n: 0, outs: [] }); awake(false); } R.src = {}; R.jobs = {}; R.only = ''; R.hist = {}; R.hAt = 0; R.days = 7; R.tab = 'now'; R.me = null; R.seen.clear(); const r = $('#jtr'); if (r) r.style.display = 'none'; document.body.classList.remove('cv2on'); }

  window.JTRider = { check, start, stop, active: () => !!(R.me && Object.keys(R.src).length),
    // for the outlet's own screens: the delivery boys who are only on the other outlet's list
    otherBoys: async () => ({ name: (other() || {}).name || '', list: (await otherList()) || [] }),
    _preview(orders) { const o = home(); R.src = { [o.id]: { o, orders: orders.map(q => ({ ...q, _o: o.id, _k: o.id + '~' + q.id })), first: false, err: '', db: window.db } }; render(); } };   // local design preview only (no Firestore)
})();
