/* Juice Therapy — live delivery: what the delivery boy pressed and where he is.

   A delivery boy logs in with his phone number only, and the database does not let such a phone change an order
   (checked 24 Dec 2026: only kotStatus/stock fields). So his phone writes to his OWN record, customers/{his phone}.rider:
     jobs.{orderId} = { s: 'out' | 'delivered', out, done, cod, m: {out, delivered} }   what he pressed, when, and how many metres from the outlet / the customer
     pos            = { lat, lng, acc, at, n }                      where he is, only while he has an order on the way (n = how many)
   The POS and Admin are signed in: whichever is open copies jobs onto the orders (cv2/delivery.js → JTTrack.settle).
   The customer, POS and Admin read pos from the same record for the live map.
   The Android delivery app (JT Delivery) writes pos by itself, also with the screen off; a browser can only while it is open. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const M = () => window.firebaseModules, OLD = 3 * 60000, GONE = 45 * 60000;   // older than 3 min: say so; older than 45 min: do not show it
  const RANK = { confirmed: 1, preparing: 2, out: 3, delivered: 4 }, alive = o => o.orderType === 'delivery' && !['cancelled', 'rejected', 'requested'].includes(o.status);
  const km = (a, b) => { const R = 6371, r = x => x * Math.PI / 180, dy = r(b[0] - a[0]), dx = r(b[1] - a[1]), h = Math.sin(dy / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dx / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const far = d => d < .1 ? 'very near' : d < 1 ? `${Math.round(d * 20) * 50} m` : `${d.toFixed(1)} km`;
  // Minutes to the door. No paid route service: the straight line made a third longer for the road, at 18 km/h through the lanes, one minute to
  // find the door. The time since his last position is taken off. Other drops on the same trip cannot be known, so the text says so.
  const mins = (d, pos) => Math.max(1, Math.ceil(d * 1.35 / 18 * 60 + 1 - Math.min(4, Math.max(0, Date.now() - (pos ? pos.at : Date.now())) / 60000)));
  const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 45 ? 'now' : s < 90 ? '1 min ago' : `${Math.round(s / 60)} min ago`; };
  // Owner's rule (24 Dec 2026): Pick up only works at the outlet, Delivered only at the customer. If he forgot, the outlet marks it in the POS.
  const NEAR = { shop: 200, home: 250 }, metres = (a, b) => Math.round(km(a, b) * 1000), inside = (m, acc, r) => m - Math.min(acc || 0, 100) <= r;   // a phone's own error, up to 100 m, is in his favour
  const okPos = p => p && typeof p.lat === 'number' && typeof p.lng === 'number' && Date.now() - p.at < GONE ? p : null;

  /* ── the delivery boy's side ── */
  async function put(db, phone, dotted) {   // his record may not exist yet at the other outlet
    const { doc, updateDoc, setDoc } = M(), ref = doc(db, 'customers', phone);
    try { await updateDoc(ref, dotted); }
    catch (e) { if (!/not-found|no document|NOT_FOUND/i.test((e.code || '') + ' ' + e.message)) throw e; const o = {}; for (const k in dotted) { const p = k.split('.'); let x = o; p.slice(0, -1).forEach(s => { x = x[s] = x[s] || {}; }); x[p[p.length - 1]] = dotted[k]; } await setDoc(ref, o, { merge: true }); }
  }
  // An order as it looks with his own press on top, until the outlet's screen has taken it over
  function over(o, job, me) {
    if (!job || !alive(o) || (o.riderPhone && o.riderPhone !== me.phone)) return o; const r = RANK[o.dStage] || 0;
    if (job.s === 'delivered' && r < 4) return { ...o, dStage: 'delivered', riderPhone: me.phone, riderName: me.name, pickedAt: o.pickedAt || job.out || job.done, deliveredAt: job.done, codCollected: !!job.cod && o.status !== 'completed', _wait: job.done };
    if (job.s === 'out' && r < 3) return { ...o, dStage: 'out', riderPhone: me.phone, riderName: me.name, pickedAt: job.out, _wait: job.out };
    return o;
  }

  /* ── the outlet's side (signed in): put his presses on the order ── */
  const busy = new Set();
  async function settle(db, phone, rider, find) {
    const jobs = (rider && rider.jobs) || {}, name = (rider && rider.name) || '';
    for (const id in jobs) {
      const j = jobs[id], at = j.done || j.out || 0; if (!j.s || Date.now() - at > 36 * 36e5) continue;
      const known = find(id), need = d => d && alive(d) && (!d.riderPhone || d.riderPhone === phone) && (RANK[d.dStage] || 0) < RANK[j.s], k = id + j.s; if ((known && !need(known)) || busy.has(k)) continue; busy.add(k);
      try {
        const { doc, runTransaction } = M(), ref = doc(db, 'orders', id);
        await runTransaction(db, async t => {
          const s = await t.get(ref); if (!s.exists()) return; const d = s.data(); if (!need(d)) return;   // another screen did it, or it was cancelled or taken by someone else
          const u = { dTracked: true, riderPhone: phone, riderName: name, pickedAt: d.pickedAt || j.out || at, dStage: j.s, dStageAt: { ...(d.dStageAt || {}), ...(j.out && !(d.dStageAt || {}).out ? { out: j.out } : {}), ...(j.s === 'delivered' ? { delivered: j.done } : {}) }, dStageBy: { ...(d.dStageBy || {}), [j.s]: 'rider' } };
          if (j.m) u.dNear = { ...(d.dNear || {}), ...j.m };
          if (j.s === 'delivered') { u.deliveredAt = j.done; u.codCollected = !!j.cod && d.status !== 'completed'; }
          t.update(ref, u);
        });
      } catch (e) { console.warn('Delivery press not taken over yet:', e.message); setTimeout(() => settle(db, phone, rider, find), 15000); }
      finally { setTimeout(() => busy.delete(k), 3000); }
    }
  }
  const seen = {}, keyOf = (db, phone) => ((((db || {}).app || {}).options || {}).projectId || (db || {}).__pid || 'home') + '/' + phone;   // outlet/phone → { rider, unsub, fns }
  function watch(db, phone, fn) {   // live record of one delivery boy; returns "stop"
    const key = keyOf(db, phone), w = seen[key] = seen[key] || { rider: null, fns: new Set() }; w.fns.add(fn); if (w.rider) fn(w.rider);
    if (!w.unsub) { const { doc, onSnapshot } = M(); w.unsub = onSnapshot(doc(db, 'customers', phone), s => { w.rider = (s.exists() && s.data().rider) || {}; w.fns.forEach(f => f(w.rider)); }, () => { }); }
    return () => { w.fns.delete(fn); if (!w.fns.size && seen[key] === w) { w.unsub(); delete seen[key]; } };
  }
  const posOf = phone => okPos(((seen[keyOf(window.db, phone)] || {}).rider || {}).pos);

  /* ── the map ── */
  // The delivery boy on his scooter. TOP: seen from above, like the map itself, nose to the north, turned the way he rides.
  // RIDER: from the side, for the strip on the customer's home page (.go = wheels turning).
  const TOP = '<svg class="jtt-t" viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="32.7" y="3.5" width="6.6" height="15" rx="3.3" fill="#24162f"/><rect x="32.5" y="57" width="7" height="12.5" rx="3.4" fill="#24162f"/><path d="M27.6 21.5c.500-6 3.4-10.8 8.4-10.8s7.9 4.8 8.4 10.8l1 9.5H26.6Z" fill="#c2357f"/><path d="M31.8 13.9c1-1.9 2.4-2.9 4.2-2.9s3.2 1 4.2 2.9c-1.3.800-2.7 1.1-4.2 1.1s-2.9-.3-4.2-1.1Z" fill="#ffd166"/><path d="M25.5 28h21l1.2 24c0 4-3 6.5-7 6.5h-9.4c-4 0-7-2.5-7-6.5Z" fill="#a62a6b"/><path d="M19 21.8c5.5-1.8 11-2.6 17-2.6s11.5.8 17 2.6" fill="none" stroke="#24162f" stroke-width="3" stroke-linecap="round"/><circle cx="21.5" cy="16.3" r="2.5" fill="#5b4a66"/><circle cx="50.5" cy="16.3" r="2.5" fill="#5b4a66"/><path d="M22.2 18.3l1 2.3M49.8 18.3l-1 2.3" stroke="#5b4a66" stroke-width="1.4"/><path d="M30.2 40 28.4 29.5M41.8 40l1.8-10.5" stroke="#2d3a5c" stroke-width="6.4" stroke-linecap="round"/><path d="M23.6 39.5C20 34 18.9 29 19.6 23.2M48.4 39.5C52 34 53.1 29 52.4 23.2" fill="none" stroke="#4a2670" stroke-width="5.6" stroke-linecap="round"/><circle cx="19.7" cy="22.2" r="2.9" fill="#f1c39c"/><circle cx="52.3" cy="22.2" r="2.9" fill="#f1c39c"/><path d="M21.5 40.5c0-5.2 6-8.3 14.5-8.3s14.5 3.1 14.5 8.3c0 4.6-5.5 7-14.5 7s-14.5-2.4-14.5-7Z" fill="#34194f"/><g class="box"><rect x="23.5" y="46.5" width="25" height="20" rx="3.4" fill="#4a2670"/><rect x="25.3" y="48.3" width="21.4" height="16.4" rx="2.4" fill="none" stroke="#7a53a3" stroke-width="1"/><text x="36" y="60" font-family="Plus Jakarta Sans,Arial,sans-serif" font-size="9.5" font-weight="800" text-anchor="middle" fill="#fff">JT</text></g><ellipse cx="36" cy="36" rx="8.8" ry="9.6" fill="#e055a2"/><path d="M28.6 31.5c1.3-3.4 4-5.1 7.4-5.1s6.1 1.7 7.4 5.1c-2.2-1.5-4.6-2.2-7.4-2.2s-5.2.7-7.4 2.2Z" fill="#24162f"/><path d="M36 30.5v14.6" stroke="#f3a3cf" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const RIDER = '<svg class="jtt-r" viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><ellipse cx="37" cy="66" rx="27" ry="3.6" fill="#24162f" opacity=".22"/><g class="w"><circle cx="17" cy="57" r="8" fill="#24162f"/><circle cx="17" cy="57" r="3.6" fill="#e9e2ee"/><path d="M17 50.6v12.8M10.6 57h12.8" stroke="#8d7d99" stroke-width="1.1"/></g><g class="w w2"><circle cx="57" cy="57" r="8" fill="#24162f"/><circle cx="57" cy="57" r="3.6" fill="#e9e2ee"/><path d="M57 50.6v12.8M50.6 57h12.8" stroke="#8d7d99" stroke-width="1.1"/></g><g class="b"><path d="M57 57 51.5 35.5" stroke="#5b4a66" stroke-width="3.4" stroke-linecap="round"/><path d="M8.5 50.5C8 43 12.5 40.5 19 40.5h14.5c2 0 3 1 3.4 3l1.1 5.6c.2 1 .8 1.4 1.8 1.4h5.4c1.4 0 2-.8 2-2.2 0-6-.5-10.6-1.6-15.2-.3-1.4.4-2.3 1.7-2.3h2.3c1.1 0 1.8.6 2.1 1.7l4.2 16.3c.6 2.5-.6 4.2-3 4.7l-5.2 1.2c-1 .2-1.8.300-2.8.300H26.5c0-5.2-4.2-8.5-9.3-8.5-4.3 0-7.2 1.5-8.7 4Z" fill="#c2357f"/><path d="M12.5 41.2c0-2.2 1.4-3.4 3.6-3.4h16c2 0 3 1 3 2.7v.7Z" fill="#24162f"/><path d="M52.8 40.2l4.7.300c1.5.100 2.2-.700 2.1-1.9-.100-1.3-.900-2-2.3-2l-5.3.1Z" fill="#ffd166"/><path d="M50.5 32.3 46.8 27.8" stroke="#24162f" stroke-width="2.6" stroke-linecap="round"/><path d="M27.5 38.5 38 40.8 39.6 50.2" fill="none" stroke="#2d3a5c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M38 51.3h6" stroke="#24162f" stroke-width="3.6" stroke-linecap="round"/><path d="M23 39.5c-.600-7.5 1.8-14.5 6.3-18.7 2.6-2.3 7.3-1.6 8.5 1.7 1.1 3-1.3 9.5-3.4 17Z" fill="#34194f"/><path d="M33.8 23.8 38.6 30.2 46.6 28.3" fill="none" stroke="#4a2670" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="47.2" cy="28.1" r="2.3" fill="#f1c39c"/><path d="M34.2 19.5h5.6v4h-5.6z" fill="#e3ae84"/><path d="M44.6 14.5c0 4-2.7 6.7-6.7 6.7-2.5 0-3.6-.7-3.6-2.7v-5.3h10.1c.200.4.200.9.200 1.3Z" fill="#f1c39c"/><path d="M29.2 16.8C28.4 9.8 32 5.4 37.7 5.4c4.8 0 8 3 8.3 7.4.100 1.1-.500 1.7-1.6 1.7h-5.8c-1.1 0-1.7.5-1.9 1.6l-.5 2.7c-.2 1.1-.800 1.6-1.9 1.6h-2.2c-1.7 0-2.7-1.2-2.9-3.6Z" fill="#e055a2"/><path d="M39.2 14.6h7.2c.7 1.9.200 3.5-1.5 3.6l-4.2.100Z" fill="#24162f" opacity=".82"/><g class="box"><rect x="3" y="19.5" width="19.5" height="18.5" rx="2.8" fill="#34194f"/><rect x="3" y="19.5" width="19.5" height="5.2" rx="2.6" fill="#4a2670"/><text x="12.7" y="34" font-family="Plus Jakarta Sans,Arial,sans-serif" font-size="8.6" font-weight="800" text-anchor="middle" fill="#fff">JT</text></g></g></svg>';
  function css() {
    if (document.getElementById('jttCss')) return; const st = document.createElement('style'); st.id = 'jttCss';
    st.textContent = `.jtt{border-radius:14px;overflow:hidden;background:#fff;border:1px solid rgba(120,100,130,.28);margin:10px 0;color:#24162f}.jtt .mp{height:240px;background:#e9e4ea;z-index:0}.jtt .tx{padding:10px 12px;font-size:13.5px;line-height:1.45}.jtt .tx b{font-weight:800}.jtt .tx small{display:block;color:#6b5b73;font-size:12px;margin-top:2px}.jtt .tx .late{color:#a34b00}.jtt .tx .eta{display:flex;align-items:baseline;gap:8px;margin:2px 0}.jtt .tx .eta b{font-size:24px;line-height:1.15}
.jtt .leaflet-control-attribution{font-size:9px}.jtt-i{display:grid;place-items:center;border-radius:50%;background:#fff;border:3px solid #34194f;font-size:18px;box-shadow:0 2px 8px rgba(0,0,0,.35)}.jtt-i.b{border-color:#1f9d55;font-size:21px}.jtt-i.h{border-color:#c2357f}.jtt-i.old{opacity:.55;border-color:#999}
.jtt-bk{width:64px;height:64px;filter:drop-shadow(0 0 1.2px #fff) drop-shadow(0 0 1.2px #fff) drop-shadow(0 0 1px #fff) drop-shadow(0 2px 3px rgba(0,0,0,.3))}.jtt-bk.old{opacity:.55;filter:grayscale(1) drop-shadow(0 0 1.2px #fff) drop-shadow(0 0 1.2px #fff)}
.jtt-r{display:block;width:100%;height:100%}.jtt-rot{width:100%;height:100%;transition:transform .7s ease}.jtt-t{display:block;width:100%;height:100%}.jtt-rot.dn text{transform:rotate(180deg);transform-origin:36px 56.6px}@media(prefers-reduced-motion:reduce){.jtt-rot{transition:none}}
.go .jtt-r .b{animation:jttBob .5s ease-in-out infinite alternate}.go .jtt-r .w path{animation:jttSpin .7s linear infinite;transform-box:fill-box;transform-origin:center}@keyframes jttBob{to{transform:translateY(-.9px)}}@keyframes jttSpin{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){.go .jtt-r *{animation:none!important}}
.jtt .leaflet-marker-icon.mv{transition:transform 1.2s linear}.jtt .leaflet-zoom-anim .leaflet-marker-icon.mv{transition:none}@media(prefers-reduced-motion:reduce){.jtt .leaflet-marker-icon.mv{transition:none}}`; document.head.appendChild(st);
  }
  let lib = null;
  function leaflet() {
    if (window.L && L.map) return Promise.resolve();
    return lib = lib || new Promise((res, rej) => { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(c); const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = res; s.onerror = () => { lib = null; rej(new Error('map')); }; document.head.appendChild(s); });
  }
  const maps = {}, size = m => { if (m.map && m.el.isConnected) m.map.invalidateSize({ animate: false }); };
  /* One map per key, kept alive while the page around it is redrawn: call show() after every redraw with the place it belongs in.
     d: { shop: {at, name}, homes: [{at, name}], boys: [{phone, name, pos}], text } */
  function show(place, key, d) {
    css(); if (!place) return drop(key);
    let m = maps[key]; if (!m) { m = maps[key] = { el: document.createElement('div'), mk: {}, fit: '' }; m.el.className = 'jtt'; m.el.innerHTML = '<div class="mp"></div><div class="tx" aria-live="polite"></div>'; m.el.addEventListener('click', e => e.stopPropagation()); }
    if (m.el.parentNode !== place) { place.replaceChildren(m.el); if (m.map) setTimeout(() => size(m), 60); }
    const tx = m.el.lastChild; if (tx._h !== d.text) { tx._h = d.text; tx.innerHTML = d.text; } m.d = d; const mp = m.el.firstChild; mp.style.display = d.boys.some(b => b.pos) ? '' : 'none';
    if (d.boys.some(b => b.pos)) leaflet().then(() => { if (maps[key] === m && m.el.isConnected) paint(m); }).catch(() => { mp.style.display = 'none'; });
  }
  const icon = (t, c, z) => t === 'RIDER' ? L.divIcon({ className: '', html: `<div class="jtt-bk ${c}"><div class="jtt-rot">${TOP}</div></div>`, iconSize: [64, 64], iconAnchor: [32, 32] }) : L.divIcon({ className: '', html: `<div class="jtt-i ${c}" style="width:${z}px;height:${z}px">${t}</div>`, iconSize: [z, z], iconAnchor: [z / 2, z / 2] });
  // The way he rides: from his last place to this one; before the first move, towards the first house. Always turned the short way round.
  function turn(m, b, d) {
    const F = m.dir = m.dir || {}, at = [b.pos.lat, b.pos.lng], way = (a, z) => (Math.atan2((z[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), z[0] - a[0]) * 180 / Math.PI + 360) % 360; let q = F[b.phone];
    if (!q) { const h = (d.homes || [])[0]; q = F[b.phone] = { at, deg: h ? way(at, h.at) : 0 }; } else if (metres(q.at, at) > 10) { const w = way(q.at, at); q.deg += ((w - q.deg) % 360 + 540) % 360 - 180; q.at = at; }   // 10 m: standing still he does not spin
    const el = m.mk['b' + b.phone] && m.mk['b' + b.phone]._icon.querySelector('.jtt-rot'), a = (q.deg % 360 + 360) % 360; if (el) { el.style.transform = `rotate(${q.deg.toFixed(1)}deg)`; el.classList.toggle('dn', a > 95 && a < 265); }
  }
  function paint(m) {
    const d = m.d, mp = m.el.firstChild; if (!mp.isConnected) return;
    if (!m.map) { m.map = L.map(mp, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView(d.shop ? d.shop.at : [d.boys.find(b => b.pos).pos.lat, d.boys.find(b => b.pos).pos.lng], 14); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m.map); m.map.on('dragstart zoomstart', e => { if (!m.auto) m.hand = Date.now(); }); setTimeout(() => size(m), 60); if (window.ResizeObserver) { m.ro = new ResizeObserver(() => { if (!mp.clientHeight || !m.map) return; size(m); if (!m.big) { m.big = 1; m.fit = ''; paint(m); } }); m.ro.observe(mp); } }   // a map made inside a closed tab gets its size when the tab opens
    { const b = mp.clientHeight ? 1 : 0; if (b && m.big === 0) { size(m); m.fit = ''; } m.big = b; }   // made inside a closed tab: fit again the first time it is really on screen
    const want = {}; if (d.shop) want.shop = [d.shop.at, '🏪', '', 34, d.shop.name]; (d.homes || []).forEach((h, i) => { want['h' + i] = [h.at, '🏠', 'h', 34, h.name]; }); d.boys.forEach(b => { if (b.pos) want['b' + b.phone] = [[b.pos.lat, b.pos.lng], 'RIDER', Date.now() - b.pos.at > OLD ? 'old' : 'go', 64, b.name]; });
    for (const k in m.mk) if (!want[k]) { m.mk[k].remove(); delete m.mk[k]; }
    for (const k in want) { const [at, t, c, z, n] = want[k], sig = c + z; if (!m.mk[k]) { m.mk[k] = L.marker(at, { icon: icon(t, c, z), zIndexOffset: k[0] === 'b' ? 1000 : 0 }).addTo(m.map); if (n) m.mk[k].bindTooltip(esc(n), { direction: 'top', offset: [0, -z / 2] }); if (k[0] === 'b') m.mk[k]._icon.classList.add('mv'); m.mk[k]._s = sig; } else { m.mk[k].setLatLng(at); if (m.mk[k]._s !== sig) { m.mk[k].setIcon(icon(t, c, z)); if (k[0] === 'b') m.mk[k]._icon.classList.add('mv'); m.mk[k]._s = sig; } } }
    d.boys.forEach(b => { if (b.pos) turn(m, b, d); });
    // keep the delivery boy and the houses in view, unless someone is looking around the map by hand
    const pts = Object.keys(want).filter(k => k !== 'shop' || Object.keys(want).length < 3).map(k => want[k][0]), box = L.latLngBounds(pts), who = Object.keys(want).join();
    if (Date.now() - (m.hand || 0) > 30000 && (m.fit !== who || !m.map.getBounds().pad(-.08).contains(box))) { m.fit = who; m.auto = 1; m.map.fitBounds(box.pad(.25), { maxZoom: 16, animate: false }); m.auto = 0; }
  }
  function drop(key) { const m = maps[key]; if (!m) return; delete maps[key]; if (m.ro) m.ro.disconnect(); const g = m.map; m.map = null; if (g) { g.stop(); g.remove(); } m.el.remove(); }

  window.JTTrack = { RIDER, NEAR, metres, inside, mins, put, over, settle, watch, posOf, okPos, show, drop, km, far, ago, esc, RANK, OLD, keys: () => Object.keys(maps), _maps: maps };
})();
