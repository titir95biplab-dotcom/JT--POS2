/* Juice Therapy — customer app v2 (modern delivery-style UI).
   Loaded by index.html, but only STARTS when a customer logs in (finalizeCustomerLogin → cv2.start()).
   Admin + outlet POS never call it, so their UI is untouched.
   It re-uses the existing app logic: STATE.custCart, addToCart/updateQty, setCustOrderType,
   placeCustomerOrder (Firestore order + WhatsApp hand-off), deliveryInfoFor, editCustomerOrder…
   Extra data (banners, bestsellers, category photos, delivery radius) lives in settings/customerApp;
   item photos live on each menu doc as images: [url, …] (written by studio.html). */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const EMO = { burger: '🍔', mojito: '🍹', pasta: '🍝', juice: '🧃', pizza: '🍕', sundae: '🍨', wrap: '🌯', momo: '🥟', 'add on': '🧂', fries: '🍟', salad: '🥗', lassi: '🥛', milkshake: '🥤', toast: '🍞', sandwich: '🥪', roll: '🌯', thickshake: '🧋', coffee: '☕', tea: '🍵', maggi: '🍜', noodle: '🍜', soup: '🍲', dessert: '🍰', cake: '🍰', mocktail: '🍹', shake: '🥤' };
  const emo = c => { c = (c || '').toLowerCase(); for (const k in EMO) if (c.includes(k)) return EMO[k]; return '🍽️'; };
  const BG = ['#ffe3d3', '#e3f6e9', '#fff1c9', '#ece3ff', '#ffe0ea', '#dff1ff'];
  const bgOf = s => BG[[...(s || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % BG.length];
  const isNV = i => (typeof i.nonVeg === 'boolean') ? i.nonVeg : /chicken|egg|fish|mutton|prawn|sausage|keema|bacon|ham\b/i.test(i.name || '');
  const HIDE_CATS = /packag|add ?on|\blassi\b/i;   // Lassi is no longer sold (owner, 23 Dec) — hidden from the customer app
  // Drive / lh3 photo URLs accept a size suffix — ask for just what the slot needs.
  // The owner's photos live on Google Drive, but Drive refuses (429) when a phone asks for many at once and the box stays empty.
  // Copies of them ship with the app (cv2/ai/own, listed in the manifest); a photo added later in Studio still comes from Drive.
  const img = (u, w) => { if (!u) return ''; const m = /lh3\.googleusercontent\.com\/d\/([\w-]+)/.exec(u); if (!m) return u;
    if (!cv._aiDone) return '';   // wait for the list of shipped copies (a moment), otherwise the first paint asks Drive for everything
    return (cv.ai.own && cv.ai.own[m[1]]) ? 'cv2/ai/own/' + m[1] + '.webp' : u.replace(/=w\d+.*$/, '') + '=w' + w; };

  const WA_BUBBLE = 'M12.051 21.785h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z';
  const WA_ICON = `<svg class="waI" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="${WA_BUBBLE}"/></svg>`;
  const WAB_ICON = `<svg class="waI" viewBox="0 0 24 24" aria-hidden="true"><path d="${WA_BUBBLE}"/><path fill-rule="evenodd" d="M8.700 6.600h3.900c2 0 3.200 1 3.200 2.600 0 1-.5 1.800-1.400 2.200 1.200.3 1.900 1.200 1.900 2.400 0 1.900-1.400 3-3.600 3h-4zm2.200 1.800v2.200h1.300c.9 0 1.400-.4 1.400-1.100s-.5-1.100-1.400-1.100zm0 3.900v2.700h1.500c1 0 1.600-.5 1.600-1.350s-.6-1.350-1.600-1.350z"/></svg>`;
  const CALL_ICON = '<svg class="callI" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.600 10.800a15.100 15.100 0 0 0 6.600 6.600l2.200-2.200a1 1 0 0 1 1-.25 11.400 11.400 0 0 0 3.600.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.500a1 1 0 0 1 1 1c0 1.250.2 2.450.57 3.570a1 1 0 0 1-.25 1.020z"/></svg>';
  const cv = { app: {}, cat: 'All', q: '', tab: 'home', started: false, map: null, pin: null, ai: { items: {}, banners: [] } };
  // Ready-made photos ship with the app (cv2/ai/…). An item's own photos (Studio) always win; Studio can switch the
  // ready-made one off per item (noAiPhoto). Keys are the item name lower-cased with non-letters → single spaces.
  const nkey = n => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const pics = i => { const own = (i && i.images) || []; if (own.length || !i || i.noAiPhoto) return own; const a = cv.ai.items[nkey(i.name)]; return a ? [a] : []; };
  function loadAI() {
    if (cv._aiLoading) return; cv._aiLoading = true;
    fetch('cv2/ai/manifest.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(m => { if (m) cv.ai = Object.assign({ items: {}, banners: [] }, m); }).catch(() => { })
      .then(() => { cv._aiDone = true; if (cv.started) { renderBanners(); renderAll(); } });
  }
  const LS = 'jt_cv2_loc';
  const OUT = () => Object.assign({ deliveryTime: '12:30 PM - 9:30 PM' }, window.CV2_OUTLET || {});
  const S = () => (typeof STATE !== 'undefined' && STATE.storeSettings) || {};
  // Brand line shown to customers: "Juice Therapy Cafe" + outlet (from settings/store name, e.g. "Juice Therapy Nimta" → "Nimta").
  const BRAND = () => OUT().brand || 'Juice Therapy Cafe';
  const OUTLET = () => OUT().outlet || (S().name || '').replace(/juice\s*therapy(\s*caf[eé])?/i, '').trim();
  const loc = () => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } };
  const radiusKm = () => Number(cv.app.deliveryRadiusKm) || 5;
  const outletLL = () => { const s = S(); return (typeof s.outletLat === 'number' && typeof s.outletLng === 'number') ? [s.outletLat, s.outletLng] : (OUT().latLng || (typeof OUTLET_SHOP_LAT !== 'undefined' ? [OUTLET_SHOP_LAT, OUTLET_SHOP_LNG] : null)); };
  function km(a, b) { const R = 6371, t = x => x * Math.PI / 180, dLa = t(b[0] - a[0]), dLo = t(b[1] - a[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
  function fmtT(t) { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}${m ? ':' + String(m).padStart(2, '0') : ''} ${ap}`; }
  function toast(t) { const el = $('#cv2 .toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(cv._tt); cv._tt = setTimeout(() => el.style.display = 'none', 2600); }

  function items() { return ((typeof STATE !== 'undefined' && STATE.menu) || []).filter(i => !HIDE_CATS.test(i.category || '') && i.available !== false && i.hidden !== true); }
  function cats() {
    const seen = new Set(items().map(i => (i.category || '').trim()));
    const ordered = ((STATE.categories || []).map(c => (c.name || '').trim())).filter(c => seen.has(c));
    seen.forEach(c => { if (!ordered.includes(c)) ordered.push(c); });
    return ordered;
  }
  const qtyOf = id => { const c = (STATE.custCart || []).find(x => x.id === id); return c ? c.qty : 0; };
  const sub = () => (STATE.custCart || []).reduce((s, i) => s + i.price * i.qty, 0);
  const count = () => (STATE.custCart || []).reduce((s, i) => s + i.qty, 0);

  function ph(i, w, cls) {
    const P = pics(i), u = P[0];
    const n = P.length > 1 ? `<span class="n">${P.length} 📷</span>` : '';
    return u ? `<div class="ph ${cls || ''}" style="background-image:url('${esc(img(u, w))}');background-color:${bgOf(i.name)}">${n}</div>`
      : `<div class="ph ${cls || ''}" style="background:${bgOf(i.name)}">${emo(i.category)}</div>`;
  }
  function ctl(i) {
    const q = qtyOf(i.id);
    return q ? `<span class="step"><button data-dec="${i.id}">−</button><span>${q}</span><button data-inc="${i.id}">+</button></span>` : `<button class="add" data-inc="${i.id}">ADD<sup>+</sup></button>`;
  }
  const vg = i => `<span class="vg ${isNV(i) ? 'nv' : ''}"><i></i></span>`;

  function shell() {
    const d = document.createElement('div'); d.id = 'cv2';
    d.innerHTML = `<div class="wrap">
      <div class="pane on" data-p="home">
        <div class="brandHd"><div class="bh1"><div class="lg"><img src="logo-192.png" alt=""></div>
            <div class="bt"><b class="bName"></b><div class="btl"><span class="bOut"></span><button class="inst" data-act="install" hidden aria-label="Install the app">Install<u> app</u></button></div></div>
            <button class="ibtn iwa" data-act="wa" aria-label="WhatsApp the outlet">${WA_ICON}</button><button class="ibtn" data-act="call" aria-label="Call the outlet">${CALL_ICON}</button></div>
          <div class="loc" data-act="loc"><div class="pin">📍</div><div class="lt"><b>Deliver to ▾</b><small class="addr"></small></div></div></div>
        <div class="top"><div class="search"><svg viewBox="0 0 24 24" class="sic"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" placeholder="Search “cold coffee”, “momo”…" autocomplete="off">
          <button class="veg" data-act="veg" aria-label="Veg only"><span>VEG</span><i></i></button></div></div>
        <button class="lvb" data-tab="orders" hidden></button>
        <div class="status"></div>
        <div class="banners"></div><div class="bdots"></div>
        <h2 class="sec"><span>What's on your mind?</span></h2><div class="cats"></div>
        <div class="bestW"><h2 class="sec"><span>Bestsellers</span><small>Most loved here</small></h2><div class="hscroll best-row"></div></div>
        <h2 class="sec menuT">Full menu</h2><div class="list"></div>
        <div class="brandFt"><img src="logo-192.png" alt=""><b class="bName"></b><span class="bAddr"></span><small>Fresh · Made to order · Served with love</small></div>
      </div>
      <div class="pane" data-p="orders"><div class="pg"><h1>Your orders</h1>
        <div class="seg oseg"><button class="on" data-of="active">Ongoing</button><button data-of="past">Past orders</button></div>
        <div class="olist"><div class="empty">Loading your orders…</div></div></div></div>
      <div class="pane" data-p="rewards"><div class="pg"><h1>Rewards</h1>
        <div class="pts"><div class="ptsTop"><span>Your bonus points</span><span class="ptsTag">₹1 = 1 point</span></div><b class="ptsN">0</b>
          <div class="ptsExp"></div><button class="ptsUse" data-tab="home">Use on your next dine-in order →</button></div>
        <div class="stats"><div><b class="stO">0</b><span>Orders</span></div><div><b class="stE">0</b><span>Points earned</span></div><div><b class="stS">0</b><span>Ongoing</span></div></div>
        <h2 class="sec" style="margin:18px 0 10px">How it works</h2>
        <div class="how"><div><i>🍽️</i><b>Order dine-in or takeaway</b><span>Every completed order earns 5% back as bonus points.</span></div>
          <div><i>⏳</i><b>Use within 7 days</b><span>Each bonus is valid for 7 days. Oldest points are used first.</span></div>
          <div><i>🛒</i><b>Redeem in the cart</b><span>Type the points in the cart — 1 point = ₹1 off. The counter confirms it.</span></div>
          <div><i>🛵</i><b>Home delivery</b><span>Delivery orders don't earn or use points, but get free delivery above ₹200.</span></div></div>
        <div class="lots"></div></div></div>
      <div class="pane" data-p="profile"><div class="pg"><h1>Profile</h1>
        <div class="me"><div class="av"></div><div><b class="pName"></b><div class="note pPhone"></div></div></div>
        <div class="menuL">
          <button data-act="loc"><i>📍</i><span><b>Delivery location</b><small class="addr"></small></span><em>›</em></button>
          <button data-tab="orders"><i>🧾</i><span><b>Your orders</b><small>Track & reorder</small></span><em>›</em></button>
          <button data-tab="rewards"><i>🎁</i><span><b>Rewards</b><small class="pPts"></small></span><em>›</em></button>
          <button data-act="install" class="instRow" hidden><i>📲</i><span><b>Install the app</b><small>Order faster from your home screen</small></span><em>›</em></button>
        </div>
        <div class="outletCard"></div>
        <button class="cta ghost" data-act="logout">Logout</button></div></div>
    </div>
    <button class="menuFab" data-act="menu"><svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h9"/></svg>MENU</button>
    <div class="sheet" data-s="cats"><div class="in"></div></div>
    <div class="sheet" data-s="wa"><div class="in"><h3>Chat on WhatsApp <button class="x" data-close>✕</button></h3><p class="note">Which one do you want to use?</p>
      <button class="waOpt" data-act="waGo" data-app="wa"><i>${WA_ICON}</i><span><b>WhatsApp</b><small>Your normal WhatsApp</small></span><em>›</em></button>
      <button class="waOpt" data-act="waGo" data-app="biz"><i>${WAB_ICON}</i><span><b>WhatsApp Business</b><small>If you use the Business app</small></span><em>›</em></button></div></div>
    <button class="cartbar"><div><span class="cbI"></span><small class="cbH"></small></div><div>View cart →</div></button>
    <div class="nav"><button class="on" data-tab="home"><i>🏠</i>Home</button><button data-tab="orders"><i>🧾</i>Orders</button><button data-tab="rewards"><i>🎁</i>Rewards</button><button data-tab="profile"><i>👤</i>Profile</button></div>
    <div class="sheet" data-s="cart"><div class="in"></div></div>
    <div class="sheet" data-s="loc"><div class="in"><h3>Choose delivery location <button class="x" data-close>✕</button></h3>
      <div class="lsr"><span>🔍</span><input class="lq" type="search" enterkeyhint="search" autocomplete="off" placeholder="Search area, road, station, school…" aria-label="Search a delivery location"><button class="lqx" type="button" aria-label="Clear" hidden>✕</button></div>
      <div class="lres" role="listbox" hidden></div>
      <button class="cta ghost" data-act="gps" style="margin:0 0 10px">◎ Use my current location</button>
      <div id="cv2map"></div><p class="note">Drag the pin or tap on the map to the exact spot.</p>
      <div class="box"><b class="lAddr">—</b><div class="note lDist"></div></div>
      <input class="in-input lHouse" placeholder="House / flat no., floor, landmark">
      <button class="cta" data-act="saveLoc">Confirm location</button></div></div>
    <div class="sheet" data-s="item"><div class="in"></div></div>
    <div class="toast"></div>`;
    document.body.appendChild(d);
    d.addEventListener('click', onClick);
    d.querySelector('.search input').addEventListener('input', e => { cv.q = e.target.value.trim().toLowerCase(); renderList(); });
    // search bar floats over the brand band; give it a background once it sticks to the top
    const top = d.querySelector('.top'), band = d.querySelector('.brandHd');
    d.addEventListener('scroll', () => top.classList.toggle('stuck', cv.tab === 'home' && d.scrollTop > band.offsetHeight - 40), { passive: true });
  }

  function onClick(e) {
    const t = e.target.closest('[data-of],[data-edit],[data-resend],[data-again],[data-inc],[data-dec],[data-tab],[data-act],[data-cat],[data-close],[data-item],.cartbar,.sheet');
    if (!t) return;
    if (t.classList.contains('sheet')) { if (e.target === t) t.classList.remove('on'); return; }
    if (t.dataset.of) { cv.of = t.dataset.of; document.querySelectorAll('#cv2 .oseg button').forEach(b => b.classList.toggle('on', b === t)); return renderOrders(); }
    if (t.dataset.edit) return window.editCustomerOrder(t.dataset.edit);
    if (t.dataset.resend) return window.resendDeliveryDetails(t.dataset.resend);
    if (t.dataset.again) return orderAgain(t.dataset.again);
    if (t.dataset.inc) { e.stopPropagation(); return inc(t.dataset.inc); }
    if (t.dataset.dec) { e.stopPropagation(); return window.updateQty(t.dataset.dec, -1); }
    if (t.dataset.tab) return tab(t.dataset.tab);
    if (t.dataset.cat != null) { cv.cat = t.dataset.cat; renderCats(); renderList(); const m = $('#cv2 .menuT'); m && m.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.dataset.close != null) return t.closest('.sheet').classList.remove('on');
    if (t.dataset.item) return openItem(t.dataset.item);
    if (t.classList.contains('cartbar')) return openCart();
    const a = t.dataset.act;
    if (a === 'loc') openLoc();
    else if (a === 'gps') gps();
    else if (a === 'saveLoc') saveLoc();
    else if (a === 'call') window.contactStore ? contactStore('call') : (location.href = 'tel:' + (S().phone || ''));
    else if (a === 'wa') openWa();
    else if (a === 'waGo') { closeSheets(); goWa(t.dataset.app); }
    else if (a === 'map') { const o = outletLL(); window.open(o ? `https://maps.google.com/?q=${o[0]},${o[1]}` : 'https://maps.google.com/?q=' + encodeURIComponent(S().address || 'Juice Therapy'), '_blank'); }
    else if (a === 'veg') { cv.veg = !cv.veg; t.classList.toggle('on', cv.veg); renderList(); toast(cv.veg ? 'Showing veg items only' : 'Showing all items'); }
    else if (a === 'menu') openMenuSheet();
    else if (a === 'jump') { closeSheets(); cv.cat = 'All'; cv.q = ''; renderCats(); renderList(); const g = document.getElementById('cv2g-' + t.dataset.g); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (a === 'install') { const b = ['pwaInstallBtn', 'iosInstallBtn'].map(id => document.getElementById(id)).find(b => b && !b.classList.contains('hidden')); b && b.click(); }
    else if (a === 'logout') { stop(); window.logout && logout(); }
    else if (a === 'type') { window.setCustOrderType(t.dataset.v); openCart(); }
    else if (a === 'place') place();
    else if (a === 'update') {
      if ((STATE.custOrderType || 'dine-in') === 'delivery') {   // the outlet checks the distance before accepting, so an edited order carries the pin too
        const L = loc(), o = outletLL(); if (!L) { toast('Please set your delivery location'); return openLoc(); }
        if (o && km(o, [L.lat, L.lng]) > radiusKm()) return toast(`Sorry, we deliver within ${radiusKm()} km only. Please call the outlet.`);
        STATE.custDeliveryLoc = L;
      } else STATE.custDeliveryLoc = null;
      window.updateCustomerOrder().then(() => { closeSheets(); tab('orders'); });
    }
    else if (a === 'cancelEdit') { window.cancelCustEdit(); closeSheets(); }
    else if (a === 'banner') { const b = (cv.app.banners || [])[+t.dataset.i]; if (b && b.cat) { cv.cat = b.cat; renderCats(); renderList(); $('#cv2 .menuT').scrollIntoView({ behavior: 'smooth' }); } else if (b && b.itemId) openItem(b.itemId); }
  }
  function inc(id) {
    if (S().isOpen === false) return toast('Outlet is closed right now');
    window.addToCart(id);
  }
  function closeSheets() { document.querySelectorAll('#cv2 .sheet').forEach(s => s.classList.remove('on')); }
  function tab(t) {
    cv.tab = t;
    document.querySelectorAll('#cv2 .pane').forEach(p => p.classList.toggle('on', p.dataset.p === t));
    document.querySelectorAll('#cv2 .nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    if (t === 'rewards') loadRewards();
    if (t === 'orders') renderOrders();
    $('#cv2').scrollTop = 0; renderBar();
  }

  /* ---------- home ---------- */
  function renderHeader() {
    const s = S(), L = loc(), o = OUT(), on = OUTLET();
    document.querySelectorAll('#cv2 .bName').forEach(el => el.textContent = BRAND());
    $('#cv2 .bOut').textContent = on ? on + ' outlet' : '';
    $('#cv2 .bAddr').textContent = [on, (s.address || '').trim()].filter(Boolean).join(' · ');
    const ttl = BRAND() + (on ? ' · ' + on : ''); if (cv.started && document.title !== ttl) { cv._title = cv._title || document.title; document.title = ttl; }
    document.querySelectorAll('#cv2 .addr').forEach(el => el.textContent = L ? (L.house ? L.house + ', ' : '') + (L.addr || 'Pinned location') : 'Tap to set your delivery location');
    const open = s.isOpen !== false, t1 = fmtT(s.openTime), t2 = fmtT(s.closeTime);
    const min = (typeof s.minOrderValue === 'number') ? s.minOrderValue : 200;
    $('#cv2 .status').innerHTML = `<div class="strip"><span class="${open ? 'ok' : 'bad'}"><i></i>${open ? 'Open now' : 'Closed'}${t1 && t2 ? ' · ' + t1 + '–' + t2 : ''}</span><span>🛵 ${esc(o.deliveryTime)}</span>${min > 0 ? `<span>Free delivery ₹${min}+</span>` : ''}</div>`;
    const nm = $('#cv2 .pName'); if (nm) { nm.textContent = (STATE.user && STATE.user.name) || ''; $('#cv2 .pPhone').textContent = '+91 ' + ((STATE.user && STATE.user.phone) || ''); }
    const canInst = ['pwaInstallBtn', 'iosInstallBtn'].some(id => { const b = document.getElementById(id); return b && !b.classList.contains('hidden'); });
    $('#cv2 .inst').hidden = !canInst; $('#cv2 .instRow').hidden = !canInst;
    const nm0 = ((STATE.user && STATE.user.name) || '?').trim(); $('#cv2 .av').textContent = nm0.charAt(0).toUpperCase();
    $('#cv2 .pPts').textContent = `${STATE.custAvailPoints || 0} bonus points`;
    $('#cv2 .ptsN').textContent = STATE.custAvailPoints || 0;
    $('#cv2 .outletCard').innerHTML = `<div class="oc1"><div class="ocI"><img src="logo-192.png" alt=""></div><div><b>${esc(BRAND() + (on ? ' · ' + on : ''))}</b><div class="note">${esc(s.address || '')}</div></div></div>
      <div class="oc2"><span>🕒 ${t1 && t2 ? t1 + ' – ' + t2 : '—'}</span><span>🛵 ${esc(o.deliveryTime)}</span></div>
      <div class="oc3"><button data-act="call">📞 Call</button><button data-act="wa">💬 WhatsApp</button><button data-act="map">🧭 Directions</button></div>`;
  }
  function renderBanners() {
    const s = S(), min = (typeof s.minOrderValue === 'number') ? s.minOrderValue : 200;
    let bs = (cv.app.banners || []).map((b, i) => ({ ...b, i })).filter(b => b.on !== false);
    // the owner's banners first, then the ready-made ones (Studio can hide any of them: aiBannersOff)
    const off = cv.app.aiBannersOff || [];
    bs = bs.concat((cv.ai.banners || []).filter(b => (!b.cat || cats().includes(b.cat)) && !off.includes(b.img)).filter((b, k, l) => l.findIndex(x => x.img === b.img) === k)
      .map(b => Object.assign({}, b, { title: min > 0 ? (b.title || '').replace('{min}', min) : (b.title || '').replace(/ above ₹\{min\}/, '') })));
    if (!bs.length) bs = [{ title: min > 0 ? `Free home delivery above ₹${min}` : 'Home delivery available', sub: 'Fresh juices & snacks at your door', tag: 'DELIVERY', art: '🛵', grad: 'linear-gradient(135deg,#1f9d55,#7bd389)' },
      { title: 'Fresh juices, made to order', sub: 'No preservatives · cold & fresh', tag: 'FRESH', art: '🍉', grad: 'linear-gradient(135deg,#34194f,#c2357f)' }];
    $('#cv2 .banners').innerHTML = bs.map(b => b.img
      ? `<div class="bn img" ${b.i != null ? `data-act="banner" data-i="${b.i}"` : (b.cat ? `data-cat="${esc(b.cat)}"` : '')} style="background-image:url('${esc(img(b.img, 900))}')">${b.tag ? `<span class="tag">${esc(b.tag)}</span>` : ''}${b.title ? `<h3>${esc(b.title)}</h3>` : ''}${b.sub ? `<p>${esc(b.sub)}</p>` : ''}</div>`
      : `<div class="bn" ${b.i != null ? `data-act="banner" data-i="${b.i}"` : ''} style="background:${b.grad || 'linear-gradient(135deg,#7b2cbf,#ff6b9d)'}"><span class="tag">${esc(b.tag || 'OFFER')}</span><h3>${esc(b.title || '')}</h3><p>${esc(b.sub || '')}</p><div class="art">${b.art || '🥤'}</div></div>`).join('');
    clearInterval(cv._bt);
    const row = $('#cv2 .banners'), dots = $('#cv2 .bdots');
    dots.innerHTML = bs.length > 1 ? bs.map((_, k) => `<i class="${k ? '' : 'on'}"></i>`).join('') : '';
    row.onscroll = () => { const w = (row.firstElementChild || {}).offsetWidth + 12 || 1, n = Math.round(row.scrollLeft / w); dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === n)); };
    if (bs.length > 1) cv._bt = setInterval(() => { if (cv.tab !== 'home' || !row.isConnected) return; const w = row.firstElementChild.offsetWidth + 12, n = Math.round(row.scrollLeft / w) + 1; row.scrollTo({ left: (n >= bs.length ? 0 : n) * w, behavior: 'smooth' }); }, 4500);
  }
  function renderCats() {
    const ci = cv.app.catImages || {};
    $('#cv2 .cats').innerHTML = ['All', ...cats()].map(c => {
      // Studio category photo → ready-made sticker (cv2/ai/cats) → emoji. (An item photo is never used: it can be the wrong thing.)
      const icon = !ci[c] && (cv.ai.cats || {})[nkey(c)];
      const u = ci[c] || icon, st = u ? `background-image:url('${esc(img(u, 200))}')` : `background:${bgOf(c)}`;
      return `<button class="cat ${c === cv.cat ? 'on' : ''}" data-cat="${esc(c)}"><div class="c ${icon ? 'ic' : ''}" style="${st}">${u ? '' : (c === 'All' ? '🍽️' : emo(c))}</div><span>${esc(c)}</span></button>`;
    }).join('');
  }
  function bestList() {
    const all = items(), ids = cv.app.bestsellers || [];
    let b = ids.map(id => all.find(i => i.id === id)).filter(Boolean);
    if (b.length) return b;   // the owner's picks (Admin → Customer App → ⭐ Bestsellers), exactly and in that order
    {   // not chosen in Studio yet: favourite kinds of food with a photo, never water / delivery lines
      const pref = ['burger', 'pizza', 'momo', 'mojito', 'juice', 'pasta', 'thickshake', 'roll', 'wrap', 'sundae', 'fries', 'milkshake', 'sandwich'];
      const rank = i => { const c = (i.category + ' ' + i.name).toLowerCase(); const k = pref.findIndex(p => c.includes(p)); return k < 0 ? 99 : k; };
      const pool = all.filter(i => pics(i).length && !b.includes(i) && !/water|delivery|charge/i.test(i.name + ' ' + i.category)).sort((x, y) => rank(x) - rank(y));
      const seen = new Set(), mix = [];   // one per kind first, so the row is varied
      pool.forEach(i => { const k = rank(i); if (!seen.has(k)) { seen.add(k); mix.push(i); } });
      b = b.concat(mix, pool.filter(i => !mix.includes(i))).slice(0, 8);
    }
    return b;
  }
  function renderBest() {
    const b = bestList().filter(i => !cv.veg || !isNV(i));   // the VEG switch covers this row too
    const own = (cv.app.bestsellers || []).length;
    $('#cv2 .bestW').style.display = b.length >= (own ? 1 : 3) && !cv.q && cv.cat === 'All' ? '' : 'none';
    $('#cv2 .best-row').innerHTML = b.map(i => `<div class="best"><div class="bimg" data-item="${i.id}">${ph(i, 360)}<span class="rib">★ Bestseller</span>${ctl(i)}</div><div class="b"><b>${vg(i)}${esc(i.name)}</b><span class="pr">₹${i.price}</span></div></div>`).join('');
  }
  function renderList() {
    let show = items();
    if (cv.q) show = show.filter(i => (i.name + ' ' + i.category).toLowerCase().includes(cv.q));
    else if (cv.cat !== 'All') show = show.filter(i => (i.category || '').trim() === cv.cat);
    $('#cv2 .menuT').textContent = cv.q ? `Results for “${cv.q}”` : (cv.cat === 'All' ? 'Full menu' : cv.cat);
    if (cv.veg) show = show.filter(i => !isNV(i));
    const bestIds = new Set((cv.app.bestsellers || []).concat(bestList().map(i => i.id)));
    const row = i => `<div class="item"><div class="t"><div class="tl">${vg(i)}${bestIds.has(i.id) ? '<span class="tagB">★ Bestseller</span>' : ''}</div><b>${esc(i.name)}</b><div class="pr">₹${i.price}</div>${i.desc ? `<div class="d">${esc(i.desc)}</div>` : ''}</div><div class="im"><div data-item="${i.id}">${ph(i, 260)}</div>${ctl(i)}</div></div>`;
    let html = '';
    if (!show.length && !(STATE.menu || []).length) html = '<div class="skel"><div><i></i><i></i></div><i></i></div>'.repeat(4);   // still downloading
    else if (!show.length) html = '<div class="empty">No items found</div>';
    else if (!cv.q && cv.cat === 'All') {
      const groups = {}; show.forEach(i => { const c = (i.category || 'Others').trim(); (groups[c] = groups[c] || []).push(i); });
      html = cats().filter(c => groups[c]).concat(Object.keys(groups).filter(c => !cats().includes(c))).map(c => `<section class="grp" id="cv2g-${nkey(c).replace(/ /g, '-')}"><h3>${esc(c)} <small>${groups[c].length}</small></h3>${groups[c].map(row).join('')}</section>`).join('');
    } else html = show.map(row).join('');
    $('#cv2 .list').innerHTML = html;
    renderBest();
  }
  function renderBar() {
    const n = count(), s = sub(), bar = $('#cv2 .cartbar');
    bar.style.display = n && cv.tab === 'home' ? 'flex' : 'none';
    const root = $('#cv2'); root.classList.toggle('hasCart', !!(n && cv.tab === 'home')); const fab = $('#cv2 .menuFab'); if (fab) fab.style.display = cv.tab === 'home' ? '' : 'none';
    $('#cv2 .cbI').textContent = `${n} item${n > 1 ? 's' : ''} · ₹${s}`;
    const min = (typeof S().minOrderValue === 'number') ? S().minOrderValue : 200;
    $('#cv2 .cbH').textContent = STATE.custEditingOrderId ? '✏️ Editing your order' : (min > 0 ? (s >= min ? '🎉 FREE delivery unlocked' : `Add ₹${min - s} more for FREE delivery`) : '');
  }
  function renderAll() { if (!cv.started) return; renderHeader(); renderCats(); renderList(); renderBar(); if ($('#cv2 [data-s=cart]').classList.contains('on')) openCart(); if ($('#cv2 [data-s=item]').classList.contains('on') && cv.itemId) openItem(cv.itemId); }

  /* ---------- WhatsApp to the outlet: a plain wa.me link opens whatever app the phone prefers, so the customer picks here ---------- */
  const waPhone = () => '91' + String(S().phone || '').replace(/\D/g, '').slice(-10);
  const isAndroid = /android/i.test(navigator.userAgent), isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  function openWa() {
    if (!isAndroid && !isIOS) return window.open('https://wa.me/' + waPhone(), '_blank');   // computer: only WhatsApp Web
    $('#cv2 [data-s=wa]').classList.add('on');
  }
  function goWa(app) {
    const n = waPhone(), web = 'https://wa.me/' + n;
    if (isAndroid) {   // name the exact app; if it is not installed Chrome falls back to the ordinary link
      location.href = `intent://send?phone=${n}#Intent;scheme=whatsapp;package=${app === 'biz' ? 'com.whatsapp.w4b' : 'com.whatsapp'};S.browser_fallback_url=${encodeURIComponent(web)};end`;
    } else {
      const t0 = Date.now(); location.href = (app === 'biz' ? 'whatsapp-smb' : 'whatsapp') + '://send?phone=' + n;
      setTimeout(() => { if (!document.hidden && Date.now() - t0 < 2600) location.href = web; }, 1600);
    }
  }

  function openMenuSheet() {
    const all = items().filter(i => !cv.veg || !isNV(i)), n = c => all.filter(i => (i.category || '').trim() === c).length;
    $('#cv2 [data-s=cats] .in').innerHTML = `<h3>Menu <button class="x" data-close>✕</button></h3><div class="mlist">${cats().filter(c => n(c)).map(c => `<button data-act="jump" data-g="${nkey(c).replace(/ /g, '-')}"><span>${esc(c)}</span><em>${n(c)}</em></button>`).join('')}</div>`;
    $('#cv2 [data-s=cats]').classList.add('on');
  }

  /* ---------- item sheet ---------- */
  function openItem(id) {
    const i = items().find(x => x.id === id); if (!i) return;
    cv.itemId = id;
    const ims = pics(i);
    const gal = ims.length ? `<div class="gal">${ims.map(u => `<img loading="lazy" src="${esc(img(u, 720))}" alt="">`).join('')}</div>${ims.length > 1 ? `<p class="note" style="text-align:center">Swipe for ${ims.length} photos</p>` : ''}`
      : `<div class="bigph" style="background:${bgOf(i.name)}">${emo(i.category)}</div>`;
    $('#cv2 [data-s=item] .in').innerHTML = `<button class="x xf" data-close>✕</button>${gal}
      <div class="ihd">${vg(i)}<span class="icat">${esc(i.category || '')}</span><h3>${esc(i.name)}</h3>${i.desc ? `<p class="note">${esc(i.desc)}</p>` : ''}</div>
      <div class="ibar"><span class="pr">₹${i.price}</span>${ctl(i)}</div>`;
    $('#cv2 [data-s=item]').classList.add('on');
  }

  /* ---------- cart ---------- */
  function openCart() {
    const type = STATE.custOrderType, s = sub(), info = window.deliveryInfoFor(s, type), L = loc(), editing = !!STATE.custEditingOrderId;
    const cart = STATE.custCart || [];
    if (!cart.length) { closeSheets(); return; }
    let locBox = '';
    if (type === 'delivery') {
      const o = outletLL(), d = (L && o) ? km(o, [L.lat, L.lng]) : null;
      locBox = `<div class="box" data-act="loc" style="cursor:pointer"><b>📍 Deliver to</b><div class="note">${L ? esc((L.house ? L.house + ', ' : '') + (L.addr || 'Pinned location')) + (d != null ? ` · ${d.toFixed(1)} km` : '') : '<span style="color:#c0392b;font-weight:700">Tap to set your delivery location</span>'}</div></div>`;
    }
    const freeBox = (type === 'delivery' && info.configured && info.minValue > 0) ? `<div class="box"><b>${info.free ? '🎉 Yay! FREE home delivery on this order' : `Add ₹${info.shortBy} more for FREE home delivery`}</b><div class="prog"><i style="width:${Math.min(100, s / info.minValue * 100)}%"></i></div></div>` : '';
    const cap = window.custRedeemCap ? custRedeemCap() : 0;
    const redeem = (type === 'dine-in' && cap > 0 && !editing) ? `<div class="box"><b>🎁 Use bonus points</b><div class="note">You can use up to ${cap} points (₹${cap}) — final amount is confirmed at the counter.</div>
      <input class="in-input" type="number" min="0" max="${cap}" value="${STATE.custRedeem || ''}" placeholder="0" oninput="STATE.custRedeem=Math.max(0,Math.min(${cap},parseInt(this.value)||0))"></div>` : '';
    const fx = typeof fixedPriceNames === 'function' ? fixedPriceNames(cart) : '', fixed = fx ? `<p class="note" style="margin:-4px 0 12px">🔒 ${esc(fx)}: fixed price, no coupon or bonus points on this item.</p>` : '';
    const total = s + info.charge;
    $('#cv2 [data-s=cart] .in').innerHTML = `<h3>${editing ? 'Edit your order' : 'Your order'} <button class="x" data-close>✕</button></h3>
      ${editing ? '<div class="edit">✏️ You are editing an order that the outlet has not accepted yet.</div>' : ''}
      ${type ? '' : '<p class="segq">How do you want this order?</p>'}
      <div class="seg ${type ? '' : 'ask'}"><button class="${type === 'delivery' ? 'on' : ''}" data-act="type" data-v="delivery">🛵 Home delivery</button><button class="${type === 'dine-in' ? 'on' : ''}" data-act="type" data-v="dine-in">🍽️ Dine-in / Takeaway</button></div>
      ${locBox}
      <div class="box">${cart.map(i => `<div class="ci"><span class="nm">${vg(i)}${esc(i.name)}<div class="note">₹${i.price} × ${i.qty} = ₹${i.price * i.qty}</div></span>${ctl(i)}</div>`).join('')}</div>
      ${fixed}${freeBox}${redeem}
      <div class="box bill"><div><span>Item total</span><span>₹${s}</span></div>${type === 'delivery' ? `<div><span>Delivery fee</span><span>${info.free ? `<s>₹${Number(S().deliveryCharge) || 0}</s> <b style="color:#1f9d55">FREE</b>` : (info.charge ? '₹' + info.charge : '<b style="color:#1f9d55">FREE</b>')}</span></div>` : ''}${type ? `<div class="tot"><span>To pay</span><span>₹${total}</span></div>` : ''}</div>
      ${type === 'delivery' ? '<p class="note" style="margin:-4px 0 12px">After you place the order, WhatsApp opens with your order & location. The outlet will send the payment QR there.</p>' : ''}
      ${editing ? `<button class="cta" data-act="update">Update order</button><button class="cta ghost" data-act="cancelEdit">Cancel editing</button>` : `<button class="cta ${type ? '' : 'wait'}" data-act="place">${type ? `Place order · ₹${total}` : 'Choose delivery or dine-in'}</button>`}`;
    $('#cv2 [data-s=cart]').classList.add('on');
  }
  async function place() {
    const type = STATE.custOrderType;
    if (S().isOpen === false) return toast('Outlet is closed right now');
    if (!type) {   // never decided for the customer: dine-in used to be preselected and delivery orders came in as dine-in
      const g = $('#cv2 [data-s=cart] .seg'); g.scrollIntoView({ behavior: 'smooth', block: 'center' }); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake');
      return toast('Choose Home delivery or Dine-in first');
    }
    if (type === 'delivery') {
      const L = loc(); if (!L) { toast('Please set your delivery location'); return openLoc(); }
      const o = outletLL(); if (o && km(o, [L.lat, L.lng]) > radiusKm()) return toast(`Sorry, we deliver within ${radiusKm()} km only. Please call the outlet.`);
      STATE.custDeliveryLoc = L;
      // Backup copy on the customer record, so the outlet can still forward the pin if the order doc lacks it.
      try { const { doc, updateDoc } = window.firebaseModules; updateDoc(doc(window.db, 'customers', STATE.user.phone), { lastDeliveryLoc: Object.assign({ at: Date.now() }, L) }).catch(() => {}); } catch (e) { }
    } else STATE.custDeliveryLoc = null;
    const btn = $('#cv2 [data-act=place]'); if (btn) { btn.disabled = true; btn.textContent = 'Placing order…'; }
    await window.placeCustomerOrder();
    if (!(STATE.custCart || []).length) { closeSheets(); cv.of = 'active'; document.querySelectorAll('#cv2 .oseg button').forEach(b => b.classList.toggle('on', b.dataset.of === 'active')); tab('orders'); toast(type === 'delivery' ? 'Order sent! Confirm it on WhatsApp.' : 'Order request sent!'); }
    else if (btn) { btn.disabled = false; openCart(); }
  }

  /* ---------- location ---------- */
  function loadLeaflet() {
    if (window.L && L.map) return Promise.resolve();
    return new Promise((res, rej) => {
      const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(c);
      const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  async function openLoc() {
    $('#cv2 [data-s=loc]').classList.add('on');
    const L0 = loc(); $('#cv2 .lHouse').value = (L0 && L0.house) || ''; $('#cv2 .lq').value = ''; $('#cv2 .lqx').hidden = true; showRes(''); lqN++;
    try { await loadLeaflet(); } catch (e) { $('#cv2 .lAddr').textContent = 'Map could not load — check internet'; return; }
    const o = outletLL() || [22.6626, 88.4086], start = L0 ? [L0.lat, L0.lng] : o;
    if (!cv.map) {
      cv.map = L.map('cv2map', { zoomControl: true }).setView(start, 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(cv.map);
      L.circle(o, { radius: radiusKm() * 1000, color: '#1f9d55', weight: 1, fillOpacity: .05 }).addTo(cv.map);
      L.circleMarker(o, { radius: 7, color: '#ff5a1f', fillOpacity: 1 }).addTo(cv.map).bindTooltip('Juice Therapy', { permanent: true, direction: 'top' });
      cv.pin = L.marker(start, { draggable: true }).addTo(cv.map);
      cv.pin.on('dragend', () => pinMoved());
      cv.map.on('click', e => { cv.pin.setLatLng(e.latlng); pinMoved(); });
    } else { cv.pin.setLatLng(start); cv.map.setView(start, 15); }
    setTimeout(() => cv.map.invalidateSize(), 80);
    pinMoved(L0 && L0.addr);
    if (!L0) gps(true);
  }
  // ── Search a place (for someone else's address, or when GPS is off). Free OpenStreetMap search, only around the outlet:
  // areas, roads, stations, schools. It rarely knows house numbers, so the pin is moved to the house afterwards. ──
  const LOCAL = [['Nimta', 'Nimta Battala', 22.66259, 88.40855], ['নিমতা', 'Nimta Battala', 22.66259, 88.40855], ['Birati', 'near the Birati outlet', 22.66258, 88.43201], ['বিরাটি', 'near the Birati outlet', 22.66258, 88.43201]];
  let lqN = 0, lqT = 0;
  function pinText(t) { t = decodeURIComponent(t); const m = t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)[, +]+(-?\d{1,3}\.\d+)/) || t.match(/^\s*(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})\s*$/); return m && [+m[1], +m[2]]; }
  async function findPlaces(q) {
    const o = outletLL() || [22.6626, 88.4086], w = Math.max(8, radiusKm() + 4) / 111, box = [o[1] - w * 1.08, o[0] - w, o[1] + w * 1.08, o[0] + w], low = q.toLowerCase(), out = [];
    const add = (n, sub, la, ln, own) => { if (!n || out.some(x => x.n.toLowerCase() === n.toLowerCase() && km(x.at, [la, ln]) < .35)) return; const d = km(o, [la, ln]); out.push({ n, sub, at: [la, ln], d, k: (own ? -6 : 0) + (n.toLowerCase().startsWith(low) ? -3 : 0) + d / 4 + (d > radiusKm() ? 4 : 0) }); };
    LOCAL.filter(x => q.length > 2 && x[0].toLowerCase().startsWith(low)).forEach(x => add(x[0], x[1], x[2], x[3], true));
    const get = u => { const a = new AbortController(), t = setTimeout(() => a.abort(), 7000); return fetch(u, { signal: a.signal, headers: { 'Accept-Language': 'en' } }).then(r => r.ok ? r.json() : null).finally(() => clearTimeout(t)); };
    const latin = /^[\x00-\x7f]*$/.test(q); let ok = false;
    if (latin) try { const j = await get(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${o[0]}&lon=${o[1]}&limit=12&bbox=${box.map(x => x.toFixed(4)).join(',')}`); if (j) { ok = true; (j.features || []).forEach(f => { const p = f.properties, c = f.geometry.coordinates, nm = p.name || p.street; add(nm, [p.street !== nm && p.street, p.district || p.locality, p.city].filter((x, i, a) => x && x !== nm && a.indexOf(x) === i).slice(0, 2).join(', '), c[1], c[0]); }); } } catch (e) { }
    if (out.length < 2) try { const j = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=in&bounded=1&viewbox=${[box[0], box[3], box[2], box[1]].map(x => x.toFixed(4)).join(',')}&q=${encodeURIComponent(q)}`); if (j) { ok = true; j.forEach(x => { const a = x.display_name.split(', '); add(a[0], a.slice(1, 3).join(', '), +x.lat, +x.lon); }); } } catch (e) { }
    if (!ok && !out.length) throw new Error('offline');
    return out.sort((a, b) => a.k - b.k).slice(0, 7);
  }
  const showRes = h => { const b = $('#cv2 .lres'); b.innerHTML = h; b.hidden = !h; };
  function searchLoc(now) {
    const i = $('#cv2 .lq'), q = i.value.trim(), n = ++lqN; $('#cv2 .lqx').hidden = !i.value; clearTimeout(lqT);
    const at = q && pinText(q); if (at) { goTo(at, 'Pinned location'); return; }
    if (q.length < 3) return showRes('');
    lqT = setTimeout(async () => {
      showRes('<p class="note">Searching…</p>');
      try { const L = await findPlaces(q); if (n !== lqN) return; cv.lres = L;
        showRes(L.length ? L.map((x, k) => `<button type="button" role="option" data-lr="${k}"><b>${esc(x.n)}</b><span>${esc(x.sub || '')}</span><em class="${x.d > radiusKm() ? 'no' : ''}">${x.d.toFixed(1)} km${x.d > radiusKm() ? '<br>too far' : ''}</em></button>`).join('') : '<p class="note">Nothing found nearby. Try the area, a main road, a station or a school close to the house, then move the pin.</p>');
      } catch (e) { if (n === lqN) showRes('<p class="note">Search is not working right now. Please move the pin on the map.</p>'); }
    }, now ? 0 : 550);
  }
  function goTo(at, label) {
    lqN++; clearTimeout(lqT); showRes(''); const i = $('#cv2 .lq'); i.blur(); if (label) i.value = label; $('#cv2 .lqx').hidden = !i.value;
    if (!cv.pin) return toast('The map is still loading'); cv.pin.setLatLng(at); cv.map.setView(at, 17); pinMoved(); $('#cv2 #cv2map').scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Now move the pin to the exact house');
  }
  function wireSearch() {
    const i = $('#cv2 .lq'); i.addEventListener('input', () => searchLoc()); i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); searchLoc(true); } });
    $('#cv2 .lqx').addEventListener('click', () => { i.value = ''; searchLoc(); i.focus(); });
    $('#cv2 .lres').addEventListener('click', e => { const b = e.target.closest('[data-lr]'), x = b && (cv.lres || [])[+b.dataset.lr]; if (x) goTo(x.at, x.n); });
  }

  function gps(quiet) {
    if (!navigator.geolocation) return quiet || toast('Location not available on this phone');
    navigator.geolocation.getCurrentPosition(p => { const ll = [p.coords.latitude, p.coords.longitude]; if (cv.pin) { cv.pin.setLatLng(ll); cv.map.setView(ll, 17); pinMoved(); } },
      () => quiet || toast('Allow location permission, or move the pin by hand'), { enableHighAccuracy: true, timeout: 10000 });
  }
  function pinMoved(knownAddr) {
    const p = cv.pin.getLatLng(), o = outletLL(), d = o ? km(o, [p.lat, p.lng]) : null;
    $('#cv2 .lDist').innerHTML = d == null ? '' : `${d.toFixed(1)} km from outlet · ${d <= radiusKm() ? '<b style="color:#1f9d55">✅ We deliver here</b>' : '<b style="color:#c0392b">❌ Outside our delivery area</b>'}`;
    cv.addr = knownAddr || '';
    $('#cv2 .lAddr').textContent = knownAddr || 'Finding address…';
    if (knownAddr) return;
    clearTimeout(cv._gt);
    cv._gt = setTimeout(() => fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${p.lat}&lon=${p.lng}`, { headers: { 'Accept-Language': 'en' } })
      .then(r => r.json()).then(j => { const a = j.address || {}; cv.addr = [a.road, a.neighbourhood || a.suburb, a.city || a.town || a.village].filter(Boolean).join(', ') || (j.display_name || '').split(',').slice(0, 3).join(','); $('#cv2 .lAddr').textContent = cv.addr || 'Pinned location'; })
      .catch(() => { $('#cv2 .lAddr').textContent = 'Pinned location'; }), 500);
  }
  function saveLoc() {
    const p = cv.pin.getLatLng();
    localStorage.setItem(LS, JSON.stringify({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), addr: cv.addr || '', house: $('#cv2 .lHouse').value.trim() }));
    $('#cv2 [data-s=loc]').classList.remove('on');
    renderHeader(); if (STATE.custCart && STATE.custCart.length && STATE.custOrderType === 'delivery') openCart();
    toast('Delivery location saved');
  }

  /* ---------- orders ---------- */
  const ST = { requested: ['⏳', 'Waiting for outlet', 'st-req'], pending: ['👨‍🍳', 'Preparing', 'st-prep'], completed: ['✅', 'Completed', 'st-done'], cancelled: ['✖', 'Cancelled', 'st-can'], rejected: ['✖', 'Rejected', 'st-can'] };
  // Delivery orders follow the outlet's delivery stage (dStage) once it is set; others follow the order status.
  // Kitchen (KOT) starting the order = "preparing", even if the outlet did not tap it.
  const kotOn = o => o.kotStatus === 'preparing' || o.kotStatus === 'completed';
  const dEff = o => (kotOn(o) && !['preparing', 'out', 'delivered'].includes(o.dStage)) ? 'preparing' : o.dStage;
  const isActive = o => o.status === 'cancelled' || o.status === 'rejected' ? false
    : (o.orderType === 'delivery' && dEff(o)) ? dEff(o) !== 'delivered'
    : (o.status === 'requested' || o.status === 'pending');
  const DST = { confirmed: ['✅', 'Confirmed', 'st-prep'], preparing: ['👨‍🍳', 'Preparing your food', 'st-prep'], out: ['🛵', 'Out for delivery', 'st-out'], delivered: ['📦', 'Delivered', 'st-done'] };
  function listenOrders() {
    const { collection, query, where, onSnapshot } = window.firebaseModules;
    if (cv.ounsub) cv.ounsub();
    cv.orders = null;
    cv.ounsub = onSnapshot(query(collection(window.db, 'orders'), where('phone', '==', STATE.user.phone)), snap => {
      cv.orders = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ((b.timestamp && b.timestamp.seconds) || 9e9) - ((a.timestamp && a.timestamp.seconds) || 9e9));
      const act = cv.orders.some(isActive); if (cv.of == null) cv.of = act ? 'active' : 'past'; else if (act && !cv.hadAct) cv.of = 'active'; cv.hadAct = act;   // a new order shows without looking for it
      document.querySelectorAll('#cv2 .oseg button').forEach(b => b.classList.toggle('on', b.dataset.of === cv.of));
      renderOrders(); renderStats(); follow();
    }, () => { $('#cv2 .olist').innerHTML = '<div class="empty">Could not load orders. Check internet.</div>'; });
  }
  function when(o) {
    if (!o.timestamp) return 'Just now';
    const d = o.timestamp.toDate(), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    const tm = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today, ' + tm;
    if (d.toDateString() === y.toDateString()) return 'Yesterday, ' + tm;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + tm;
  }
  // ── the delivery boy on the map, from pick-up to the door (cv2/track.js) ──
  const riding = o => o.orderType === 'delivery' && isActive(o) && dEff(o) === 'out' && o.riderPhone;
  function follow() {
    if (!window.JTTrack) return; cv.fw = cv.fw || {}; const L = (cv.orders || []).filter(riding), want = new Set(L.map(o => o.riderPhone));
    for (const p in cv.fw) if (!want.has(p)) { cv.fw[p](); delete cv.fw[p]; }
    want.forEach(p => { if (!cv.fw[p]) { cv.fw[p] = () => { }; cv.fw[p] = JTTrack.watch(window.db, p, drawLive); } });
    clearInterval(cv.ft); if (L.length) cv.ft = setInterval(drawLive, 20000); drawLive();
  }
  function drawLive() {
    const T = JTTrack, L = (cv.orders || []).filter(riding), lv = $('#cv2 .lvb');
    if (lv) { const o = L[0], pos = o && T.posOf(o.riderPhone), h = o && o.deliveryLoc, d = pos && h && typeof h.lat === 'number' && Date.now() - pos.at < T.OLD ? T.km([pos.lat, pos.lng], [h.lat, h.lng]) : null, t = !o ? '' : `<i class="go">${T.RIDER}</i><span><b>${d == null ? 'Your order is on the way' : d < .12 ? 'Your order is arriving now' : `Your order arrives in ${T.mins(d, pos)} min`}</b><small>Tap to see ${esc(String(o.riderName || 'the delivery boy').split(' ')[0])} on the map</small></span><em>›</em>`; lv.hidden = !o; if (lv._t !== t) { lv._t = t; lv.innerHTML = t; } } T.keys().filter(k => k.startsWith('c-') && !L.some(o => 'c-' + o.id === k)).forEach(T.drop);
    L.forEach(o => {
      const place = document.querySelector(`#cv2 [data-lm="${o.id}"]`), pos = T.posOf(o.riderPhone), h = o.deliveryLoc && typeof o.deliveryLoc.lat === 'number' ? o.deliveryLoc : null, s = outletLL(), old = pos && Date.now() - pos.at > T.OLD, nm = esc(String(o.riderName || 'Your delivery').split(' ')[0]); if (!place) return;
      const d = pos && h ? T.km([pos.lat, pos.lng], [h.lat, h.lng]) : null, more = pos && pos.n > 1, m = d == null ? null : T.mins(d, pos), at = m == null ? '' : new Date(Date.now() + m * 60000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      const text = `<b>🛵 ${nm} is on the way</b>${d == null ? '' : d < .12 ? '<div class="eta"><b>Arriving now</b></div>' : old ? `<br>About ${T.far(d)} away` : `<div class="eta"><b>${m} min</b><span>around ${at} · ${T.far(d)} away</span></div>`}<small class="${old ? 'late' : ''}">${!pos ? 'Live location is not available right now.' : old ? `Last seen ${T.ago(pos.at)}. The phone may be without network.` : `Live · updated ${T.ago(pos.at)}`}${more ? `<br>${pos.n} deliveries on this trip, so it can take a little longer.` : ''}</small>`;
      T.show(place, 'c-' + o.id, { shop: s ? { at: s, name: BRAND() } : null, homes: h ? [{ at: [h.lat, h.lng], name: 'You' }] : [], boys: [{ phone: o.riderPhone, name: o.riderName || '', pos }], text });
    });
  }
  function renderOrders() {
    const box = $('#cv2 .olist'); if (!box || !cv.orders) return;
    const all = cv.orders, list = all.filter(o => (cv.of === 'active') === isActive(o));
    if (!all.length) { box.innerHTML = `<div class="oEmpty"><div>🧃</div><b>No orders yet</b><span>Your first order is just a few taps away.</span><button class="cta" data-tab="home">Browse the menu</button></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="oEmpty"><div>${cv.of === 'active' ? '🛵' : '🧾'}</div><b>${cv.of === 'active' ? 'No ongoing orders' : 'No past orders yet'}</b><button class="cta ghost" data-tab="home">Order something</button></div>`; return; }
    const menu = items();
    box.innerHTML = list.map(o => {
      const del = o.orderType === 'delivery', st = (del && dEff(o) && DST[dEff(o)] && o.status !== 'cancelled') ? DST[dEff(o)].slice() : (o.status === 'pending' && !kotOn(o)) ? ['✅', 'Accepted by the outlet', 'st-prep'] : (!del && o.status === 'pending' && kotOn(o)) ? (o.kotStatus === 'completed' ? ['🍽️', 'Ready', 'st-done'] : ['👨‍🍳', 'Preparing', 'st-prep']) : (ST[o.status] || ['•', o.status || '', 'st-prep']).slice();
      const needLoc = del && o.status === 'requested' && o.locAskedAt && !(o.locSharedAt > o.locAskedAt); if (needLoc) st.splice(0, 3, '📍', 'Please send your current location', 'st-req');   // on hold
      const its = o.items || [], thumbs = its.slice(0, 3).map(i => { const m = menu.find(x => x.id === i.id) || i, u = pics(m)[0]; return `<span class="ot" style="${u ? `background-image:url('${esc(img(u, 120))}')` : `background:${bgOf(i.name)}`}">${u ? '' : emo(i.category || m.category)}</span>`; }).join('');
      const steps = del ? ['Placed', 'Confirmed', 'Preparing', 'On the way', 'Delivered'] : ['Sent', 'Preparing', 'Served'];
      const lvl = del ? (dEff(o) ? ({ confirmed: 1, preparing: 2, out: 3, delivered: 4 })[dEff(o)] : (o.status === 'requested' ? 0 : 1))
        : (o.status === 'requested' ? 0 : o.status === 'pending' ? 1 : 2);
      const eta = (del && o.etaAt && isActive(o) && !(riding(o) && window.JTTrack && JTTrack.posOf(o.riderPhone) && o.deliveryLoc)) ? `<div class="eta">⏱ Arriving by <b>${new Date(o.etaAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</b> <span>(~${o.etaMin} min)</span></div>` : '';
      const track = isActive(o) ? `<div class="trk">${steps.map((x, k) => `<span class="${k <= lvl ? 'on' : ''}"><i></i>${x}</span>`).join('')}</div>${eta}` : '';
      const btns = [];
      if (needLoc) btns.push(`<button class="wa" style="flex:1 1 100%" onclick="window.open('https://wa.me/91${String(S().phone || '').replace(/\D/g, '').slice(-10)}','_blank')">💬 Send current location on WhatsApp</button>`);
      if (o.status === 'requested') btns.push(`<button data-edit="${o.id}">✏️ Edit order</button>`);
      if (del && !needLoc && isActive(o) && dEff(o) !== 'out') btns.push(`<button class="wa" data-resend="${o.id}">📍 Send location on WhatsApp</button>`);
      if (!isActive(o)) btns.push(`<button data-again="${o.id}">↻ Order again</button>`);
      return `<div class="oc"><div class="oh"><div class="ots">${thumbs}</div><div class="om"><b>${del ? '🛵 Home delivery' : '🍽️ Dine-in / Takeaway'}</b><span>${when(o)}</span></div><div class="oamt">₹${o.total}</div></div>
        <div class="ost ${st[2]}">${st[0]} ${st[1]}</div>${track}${riding(o) ? `<div data-lm="${o.id}"></div>` : ''}
        <div class="oi">${its.map(i => `${i.qty} × ${esc(i.name)}`).join(' · ')}</div>
        ${btns.length ? `<div class="ob">${btns.join('')}</div>` : ''}</div>`;
    }).join('');
    if (window.JTTrack && all.some(riding)) drawLive();
  }
  function orderAgain(id) {
    const o = (cv.orders || []).find(x => x.id === id); if (!o) return;
    if (STATE.custEditingOrderId) return toast('Finish editing your current order first');
    const menu = items(); let added = 0, missing = 0;
    (o.items || []).forEach(i => { const m = menu.find(x => x.id === i.id); if (!m) { missing++; return; } for (let k = 0; k < (i.qty || 1); k++) window.addToCart(m.id); added++; });
    if (!added) return toast('These items are not on the menu now');
    tab('home'); openCart();   // delivery or dine-in is asked again if (missing) toast(`${missing} item(s) are not available now`);
  }

  /* ---------- rewards ---------- */
  function renderStats() {
    const done = (cv.orders || []).filter(o => o.status === 'completed');
    $('#cv2 .stO').textContent = done.length;
    $('#cv2 .stE').textContent = done.filter(o => o.orderType !== 'delivery').reduce((s, o) => s + Math.floor((o.total || 0) * 0.05), 0);
    $('#cv2 .stS').textContent = (cv.orders || []).filter(isActive).length;
  }
  async function loadRewards() {
    renderStats();
    try {
      const { doc, getDoc } = window.firebaseModules;
      const snap = await getDoc(doc(window.db, 'customers', STATE.user.phone)); if (!snap.exists()) return;
      const { lots, available } = window.reconcilePointLots(snap.data());
      STATE.custAvailPoints = available; $('#cv2 .ptsN').textContent = available;
      const soon = lots.filter(l => l.expiresAt < 4e12).sort((a, b) => a.expiresAt - b.expiresAt);
      const d = ms => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      $('#cv2 .ptsExp').textContent = soon.length ? `⏳ ${soon[0].amount} points expire on ${d(soon[0].expiresAt)}` : (available ? 'Your points are ready to use' : 'Order dine-in or takeaway to start earning');
      $('#cv2 .lots').innerHTML = lots.length ? `<h2 class="sec" style="margin:18px 0 10px">Your points</h2><div class="lotL">${lots.sort((a, b) => a.expiresAt - b.expiresAt).map(l => `<div><b>+${l.amount}</b><span>${l.expiresAt < 4e12 ? 'Valid till ' + d(l.expiresAt) : 'No expiry'}</span></div>`).join('')}</div>` : '';
    } catch (e) { /* offline — keep the last known balance */ }
  }

  /* ---------- wiring ---------- */
  function listenApp() {
    const { doc, onSnapshot } = window.firebaseModules;
    cv.unsub = onSnapshot(doc(window.db, 'settings', 'customerApp'), s => { cv.app = s.exists() ? s.data() : {}; renderBanners(); renderAll(); }, () => { cv.app = {}; renderBanners(); });
  }
  async function start() {
    // A delivery boy (Admin → 🛵 Deliveries) logging in with his phone gets the delivery panel instead.
    const ph = typeof STATE !== 'undefined' && STATE.user && STATE.user.phone;
    if (window.JTRider && ph) { const me = await window.JTRider.check(ph); if (me) { const d0 = $('#cv2'); if (d0) d0.style.display = 'none'; cv.started = false; return window.JTRider.start(me); } }
    loadAI();
    if (!document.getElementById('cv2')) {
      if (!document.getElementById('cv2font')) { const f = document.createElement('link'); f.id = 'cv2font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap'; document.head.appendChild(f); }
      shell(); wireSearch();
      // The existing customer screens keep working underneath; we only listen to their re-render hooks.
      const oMenu = window.renderCustomerMenu; window.renderCustomerMenu = function () { try { oMenu.apply(this, arguments); } finally { renderAll(); } };
      const oTab = window.switchCustTab; window.switchCustTab = function (t) { oTab.apply(this, arguments); if (cv.started) { if (t === 'menu') { tab('home'); if (STATE.custEditingOrderId) openCart(); } else if (t === 'history') tab('orders'); } };
      setInterval(() => cv.started && renderHeader(), 5000);
    }
    $('#cv2').style.display = ''; document.body.classList.add('cv2on');
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) { cv._tc = cv._tc || tc.content; tc.content = '#34194f'; }
    cv.started = true; cv.tab = 'home';
    listenApp(); listenOrders(); renderBanners(); renderAll(); tab('home');
  }
  function stop() { if (window.JTRider) window.JTRider.stop(); if (cv._title) { document.title = cv._title; cv._title = null; } const tc = document.querySelector('meta[name=theme-color]'); if (tc && cv._tc) tc.content = cv._tc; cv.started = false; cv.unsub && cv.unsub(); cv.ounsub && cv.ounsub(); clearInterval(cv.ft); for (const p in cv.fw || {}) cv.fw[p](); cv.fw = {}; if (window.JTTrack) JTTrack.keys().filter(k => k.startsWith('c-')).forEach(JTTrack.drop); cv.ounsub = null; cv.of = null; const d = $('#cv2'); if (d) d.style.display = 'none'; document.body.classList.remove('cv2on'); }
  window.cv2 = { start, stop, openLoc, toast };
})();
// cv2.js is deferred: if a saved customer session was restored before it loaded, start now.
if (typeof STATE !== 'undefined' && STATE.role === 'customer' && !(document.getElementById('customerPanel') || {}).classList?.contains('hidden')) window.cv2.start();
