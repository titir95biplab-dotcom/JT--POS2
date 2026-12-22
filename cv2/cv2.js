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
  const HIDE_CATS = /packag|add ?on/i;
  // Drive / lh3 photo URLs accept a size suffix — ask for just what the slot needs.
  const img = (u, w) => !u ? '' : /lh3\.googleusercontent\.com\/d\//.test(u) ? u.replace(/=w\d+.*$/, '') + '=w' + w : u;

  const cv = { app: {}, cat: 'All', q: '', tab: 'home', started: false, map: null, pin: null };
  const LS = 'jt_cv2_loc';
  const OUT = () => Object.assign({ deliveryTime: '12:30 PM - 9:30 PM' }, window.CV2_OUTLET || {});
  const S = () => (typeof STATE !== 'undefined' && STATE.storeSettings) || {};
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
    const u = (i.images || [])[0];
    const n = (i.images || []).length > 1 ? `<span class="n">${i.images.length} 📷</span>` : '';
    return u ? `<div class="ph ${cls || ''}" style="background-image:url('${esc(img(u, w))}');background-color:${bgOf(i.name)}">${n}</div>`
      : `<div class="ph ${cls || ''}" style="background:${bgOf(i.name)}">${emo(i.category)}</div>`;
  }
  function ctl(i) {
    const q = qtyOf(i.id);
    return q ? `<span class="step"><button data-dec="${i.id}">−</button><span>${q}</span><button data-inc="${i.id}">+</button></span>` : `<button class="add" data-inc="${i.id}">ADD</button>`;
  }
  const vg = i => `<span class="vg ${isNV(i) ? 'nv' : ''}"><i></i></span>`;

  function shell() {
    const d = document.createElement('div'); d.id = 'cv2';
    d.innerHTML = `<div class="wrap">
      <div class="pane on" data-p="home">
        <div class="top"><div class="loc"><div class="pin">📍</div><div class="lt" data-act="loc"><b>Deliver to ▾</b><small class="addr"></small></div>
          <button class="inst" data-act="install" hidden>📲 Install</button><button class="ibtn" data-act="call" aria-label="Call outlet">📞</button></div>
          <div class="search">🔍<input type="search" placeholder="Search “cold coffee”, “momo”…" autocomplete="off"></div></div>
        <div class="status"></div>
        <div class="banners"></div>
        <h2 class="sec">What's on your mind?</h2><div class="cats"></div>
        <div class="bestW"><h2 class="sec">Bestsellers</h2><div class="hscroll best-row"></div></div>
        <h2 class="sec menuT">Full menu</h2><div class="list"></div>
      </div>
      <div class="pane" data-p="orders"><div class="pg"><h1>Your orders</h1><div class="hist"></div></div></div>
      <div class="pane" data-p="rewards"><div class="pg"><h1>Rewards</h1><div class="pts"><span>Bonus points</span><b class="ptsN">0</b><small>1 point = ₹1 off on dine-in / takeaway orders</small></div>
        <div class="box"><b>How to earn</b><div class="note" style="margin-top:6px">Every order you place earns bonus points. Use them from the cart when you order for dine-in or takeaway.</div></div></div></div>
      <div class="pane" data-p="profile"><div class="pg"><h1>Profile</h1>
        <div class="box"><b class="pName"></b><div class="note pPhone"></div></div>
        <div class="box" data-act="loc" style="cursor:pointer"><b>📍 Saved delivery location</b><div class="note addr"></div></div>
        <div class="box outletBox"></div>
        <button class="cta ghost" data-act="logout">Logout</button></div></div>
    </div>
    <button class="cartbar"><div><span class="cbI"></span><small class="cbH"></small></div><div>View cart →</div></button>
    <div class="nav"><button class="on" data-tab="home"><i>🏠</i>Home</button><button data-tab="orders"><i>🧾</i>Orders</button><button data-tab="rewards"><i>🎁</i>Rewards</button><button data-tab="profile"><i>👤</i>Profile</button></div>
    <div class="sheet" data-s="cart"><div class="in"></div></div>
    <div class="sheet" data-s="loc"><div class="in"><h3>Choose delivery location <button class="x" data-close>✕</button></h3>
      <button class="cta ghost" data-act="gps" style="margin:0 0 10px">◎ Use my current location</button>
      <div id="cv2map"></div><p class="note">Drag the pin or tap on the map to the exact spot.</p>
      <div class="box"><b class="lAddr">—</b><div class="note lDist"></div></div>
      <input class="in-input lHouse" placeholder="House / flat no., floor, landmark">
      <button class="cta" data-act="saveLoc">Confirm location</button></div></div>
    <div class="sheet" data-s="item"><div class="in"></div></div>
    <div class="toast"></div>`;
    document.body.appendChild(d);
    // Existing order-history list (kept live by loadCustomerHistory) is moved in, not re-implemented.
    const h = document.getElementById('custHistoryList'); if (h) d.querySelector('.hist').appendChild(h);
    d.addEventListener('click', onClick);
    d.querySelector('.search input').addEventListener('input', e => { cv.q = e.target.value.trim().toLowerCase(); renderList(); });
  }

  function onClick(e) {
    const t = e.target.closest('[data-inc],[data-dec],[data-tab],[data-act],[data-cat],[data-close],[data-item],.cartbar,.sheet');
    if (!t) return;
    if (t.classList.contains('sheet')) { if (e.target === t) t.classList.remove('on'); return; }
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
    else if (a === 'install') { const b = ['pwaInstallBtn', 'iosInstallBtn'].map(id => document.getElementById(id)).find(b => b && !b.classList.contains('hidden')); b && b.click(); }
    else if (a === 'logout') { stop(); window.logout && logout(); }
    else if (a === 'type') { window.setCustOrderType(t.dataset.v); openCart(); }
    else if (a === 'place') place();
    else if (a === 'update') window.updateCustomerOrder().then(() => { closeSheets(); tab('orders'); });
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
    if (t === 'rewards' && typeof refreshCustomerPoints === 'function') refreshCustomerPoints();
    $('#cv2').scrollTop = 0; renderBar();
  }

  /* ---------- home ---------- */
  function renderHeader() {
    const s = S(), L = loc(), o = OUT();
    document.querySelectorAll('#cv2 .addr').forEach(el => el.textContent = L ? (L.house ? L.house + ', ' : '') + (L.addr || 'Pinned location') : 'Tap to set your delivery location');
    const open = s.isOpen !== false, t1 = fmtT(s.openTime), t2 = fmtT(s.closeTime);
    const min = (typeof s.minOrderValue === 'number') ? s.minOrderValue : 200;
    $('#cv2 .status').innerHTML = `<span class="chip ${open ? 'ok' : 'bad'}">● ${open ? 'OPEN' : 'CLOSED'}${t1 && t2 ? ' · ' + t1 + ' – ' + t2 : ''}</span><span class="chip">🛵 Delivery ${esc(o.deliveryTime)}</span>${min > 0 ? `<span class="chip">🎉 Free delivery above ₹${min}</span>` : ''}`;
    const nm = $('#cv2 .pName'); if (nm) { nm.textContent = (STATE.user && STATE.user.name) || ''; $('#cv2 .pPhone').textContent = '+91 ' + ((STATE.user && STATE.user.phone) || ''); }
    $('#cv2 .inst').hidden = !['pwaInstallBtn', 'iosInstallBtn'].some(id => { const b = document.getElementById(id); return b && !b.classList.contains('hidden'); });
    $('#cv2 .ptsN').textContent = STATE.custAvailPoints || 0;
    $('#cv2 .outletBox').innerHTML = `<b>${esc(s.name || 'Juice Therapy')}</b><div class="note">${esc(s.address || '')}</div><div class="note" style="margin-top:4px">🕒 ${t1 && t2 ? t1 + ' – ' + t2 : ''} · 🛵 ${esc(o.deliveryTime)}</div>`;
  }
  function renderBanners() {
    const s = S(), min = (typeof s.minOrderValue === 'number') ? s.minOrderValue : 200;
    let bs = (cv.app.banners || []).map((b, i) => ({ ...b, i })).filter(b => b.on !== false);
    if (!bs.length) bs = [{ title: min > 0 ? `Free home delivery above ₹${min}` : 'Home delivery available', sub: 'Fresh juices & snacks at your door', tag: 'DELIVERY', art: '🛵', grad: 'linear-gradient(135deg,#1f9d55,#7bd389)' },
      { title: 'Fresh juices, made to order', sub: 'No preservatives · cold & fresh', tag: 'FRESH', art: '🧃', grad: 'linear-gradient(135deg,#ff5a1f,#ffb703)' }];
    $('#cv2 .banners').innerHTML = bs.map(b => b.img
      ? `<div class="bn img" data-act="banner" data-i="${b.i}" style="background-image:url('${esc(img(b.img, 900))}')">${b.tag ? `<span class="tag">${esc(b.tag)}</span>` : ''}${b.title ? `<h3>${esc(b.title)}</h3>` : ''}${b.sub ? `<p>${esc(b.sub)}</p>` : ''}</div>`
      : `<div class="bn" ${b.i != null ? `data-act="banner" data-i="${b.i}"` : ''} style="background:${b.grad || 'linear-gradient(135deg,#7b2cbf,#ff6b9d)'}"><span class="tag">${esc(b.tag || 'OFFER')}</span><h3>${esc(b.title || '')}</h3><p>${esc(b.sub || '')}</p><div class="art">${b.art || '🥤'}</div></div>`).join('');
    clearInterval(cv._bt);
    const row = $('#cv2 .banners');
    if (bs.length > 1) cv._bt = setInterval(() => { if (cv.tab !== 'home' || !row.isConnected) return; const w = row.firstElementChild.offsetWidth + 12, n = Math.round(row.scrollLeft / w) + 1; row.scrollTo({ left: (n >= bs.length ? 0 : n) * w, behavior: 'smooth' }); }, 4500);
  }
  function renderCats() {
    const ci = cv.app.catImages || {};
    $('#cv2 .cats').innerHTML = ['All', ...cats()].map(c => {
      const u = ci[c], st = u ? `background-image:url('${esc(img(u, 160))}')` : `background:${bgOf(c)}`;
      return `<button class="cat ${c === cv.cat ? 'on' : ''}" data-cat="${esc(c)}"><div class="c" style="${st}">${u ? '' : (c === 'All' ? '🍽️' : emo(c))}</div>${esc(c)}</button>`;
    }).join('');
  }
  function bestList() {
    const all = items(), ids = cv.app.bestsellers || [];
    let b = ids.map(id => all.find(i => i.id === id)).filter(Boolean);
    if (b.length < 3) b = b.concat(all.filter(i => (i.images || []).length && !b.includes(i))).slice(0, 8);
    return b;
  }
  function renderBest() {
    const b = bestList();
    $('#cv2 .bestW').style.display = b.length >= 3 && !cv.q && cv.cat === 'All' ? '' : 'none';
    $('#cv2 .best-row').innerHTML = b.map(i => `<div class="best"><div data-item="${i.id}">${ph(i, 320)}</div><div class="b"><b>${vg(i)}${esc(i.name)}</b><div class="row"><span class="pr">₹${i.price}</span>${ctl(i)}</div></div></div>`).join('');
  }
  function renderList() {
    let show = items();
    if (cv.q) show = show.filter(i => (i.name + ' ' + i.category).toLowerCase().includes(cv.q));
    else if (cv.cat !== 'All') show = show.filter(i => (i.category || '').trim() === cv.cat);
    $('#cv2 .menuT').textContent = cv.q ? `Results for “${cv.q}”` : (cv.cat === 'All' ? 'Full menu' : cv.cat);
    $('#cv2 .list').innerHTML = show.length ? show.map(i => `<div class="item"><div class="t"><b>${vg(i)}${esc(i.name)}</b><div class="pr" style="margin-top:6px">₹${i.price}</div><div class="d">${esc(i.desc || i.category || '')}</div></div><div class="im"><div data-item="${i.id}">${ph(i, 220)}</div>${ctl(i)}</div></div>`).join('') : '<div class="empty">No items found</div>';
    renderBest();
  }
  function renderBar() {
    const n = count(), s = sub(), bar = $('#cv2 .cartbar');
    bar.style.display = n && cv.tab === 'home' ? 'flex' : 'none';
    $('#cv2 .cbI').textContent = `${n} item${n > 1 ? 's' : ''} · ₹${s}`;
    const min = (typeof S().minOrderValue === 'number') ? S().minOrderValue : 200;
    $('#cv2 .cbH').textContent = STATE.custEditingOrderId ? '✏️ Editing your order' : (min > 0 ? (s >= min ? '🎉 FREE delivery unlocked' : `Add ₹${min - s} more for FREE delivery`) : '');
  }
  function renderAll() { if (!cv.started) return; renderHeader(); renderCats(); renderList(); renderBar(); if ($('#cv2 [data-s=cart]').classList.contains('on')) openCart(); if ($('#cv2 [data-s=item]').classList.contains('on') && cv.itemId) openItem(cv.itemId); }

  /* ---------- item sheet ---------- */
  function openItem(id) {
    const i = items().find(x => x.id === id); if (!i) return;
    cv.itemId = id;
    const ims = i.images || [];
    const gal = ims.length ? `<div class="gal">${ims.map(u => `<img loading="lazy" src="${esc(img(u, 720))}" alt="">`).join('')}</div>${ims.length > 1 ? `<p class="note" style="text-align:center">Swipe for ${ims.length} photos</p>` : ''}`
      : `<div class="bigph" style="background:${bgOf(i.name)}">${emo(i.category)}</div>`;
    $('#cv2 [data-s=item] .in').innerHTML = `<h3><span>${vg(i)}${esc(i.name)}</span><button class="x" data-close>✕</button></h3>${gal}
      <div class="row" style="margin:14px 0 4px"><span class="pr" style="font-size:20px">₹${i.price}</span>${ctl(i)}</div><p class="note">${esc(i.desc || i.category || '')}</p>`;
    $('#cv2 [data-s=item]').classList.add('on');
  }

  /* ---------- cart ---------- */
  function openCart() {
    const type = STATE.custOrderType || 'dine-in', s = sub(), info = window.deliveryInfoFor(s, type), L = loc(), editing = !!STATE.custEditingOrderId;
    const cart = STATE.custCart || [];
    if (!cart.length) { closeSheets(); return; }
    let locBox = '';
    if (type === 'delivery') {
      const o = outletLL(), d = (L && o) ? km(o, [L.lat, L.lng]) : null;
      locBox = `<div class="box" data-act="loc" style="cursor:pointer"><b>📍 Deliver to</b><div class="note">${L ? esc((L.house ? L.house + ', ' : '') + (L.addr || 'Pinned location')) + (d != null ? ` · ${d.toFixed(1)} km` : '') : '<span style="color:#c0392b;font-weight:700">Tap to set your delivery location</span>'}</div></div>`;
    }
    const freeBox = (type === 'delivery' && info.configured && info.minValue > 0) ? `<div class="box"><b>${info.free ? '🎉 Yay! FREE home delivery on this order' : `Add ₹${info.shortBy} more for FREE home delivery`}</b><div class="prog"><i style="width:${Math.min(100, s / info.minValue * 100)}%"></i></div></div>` : '';
    const cap = window.custRedeemCap ? custRedeemCap() : 0;
    const redeem = (type !== 'delivery' && cap > 0 && !editing) ? `<div class="box"><b>🎁 Use bonus points</b><div class="note">You can use up to ${cap} points (₹${cap}) — final amount is confirmed at the counter.</div>
      <input class="in-input" type="number" min="0" max="${cap}" value="${STATE.custRedeem || ''}" placeholder="0" oninput="STATE.custRedeem=Math.max(0,Math.min(${cap},parseInt(this.value)||0))"></div>` : '';
    const total = s + info.charge;
    $('#cv2 [data-s=cart] .in').innerHTML = `<h3>${editing ? 'Edit your order' : 'Your order'} <button class="x" data-close>✕</button></h3>
      ${editing ? '<div class="edit">✏️ You are editing an order that the outlet has not accepted yet.</div>' : ''}
      <div class="seg"><button class="${type === 'delivery' ? 'on' : ''}" data-act="type" data-v="delivery">🛵 Home delivery</button><button class="${type !== 'delivery' ? 'on' : ''}" data-act="type" data-v="dine-in">🍽️ Dine-in / Takeaway</button></div>
      ${locBox}
      <div class="box">${cart.map(i => `<div class="ci"><span class="nm">${vg(i)}${esc(i.name)}<div class="note">₹${i.price} × ${i.qty} = ₹${i.price * i.qty}</div></span>${ctl(i)}</div>`).join('')}</div>
      ${freeBox}${redeem}
      <div class="box bill"><div><span>Item total</span><span>₹${s}</span></div>${type === 'delivery' ? `<div><span>Delivery fee</span><span>${info.free ? `<s>₹${Number(S().deliveryCharge) || 0}</s> <b style="color:#1f9d55">FREE</b>` : (info.charge ? '₹' + info.charge : '<b style="color:#1f9d55">FREE</b>')}</span></div>` : ''}<div class="tot"><span>To pay</span><span>₹${total}</span></div></div>
      ${type === 'delivery' ? '<p class="note" style="margin:-4px 0 12px">After you place the order, WhatsApp opens with your order & location. The outlet will send the payment QR there.</p>' : ''}
      ${editing ? `<button class="cta" data-act="update">Update order</button><button class="cta ghost" data-act="cancelEdit">Cancel editing</button>` : `<button class="cta" data-act="place">Place order · ₹${total}</button>`}`;
    $('#cv2 [data-s=cart]').classList.add('on');
  }
  async function place() {
    const type = STATE.custOrderType || 'dine-in';
    if (S().isOpen === false) return toast('Outlet is closed right now');
    if (type === 'delivery') {
      const L = loc(); if (!L) { toast('Please set your delivery location'); return openLoc(); }
      const o = outletLL(); if (o && km(o, [L.lat, L.lng]) > radiusKm()) return toast(`Sorry, we deliver within ${radiusKm()} km only. Please call the outlet.`);
      STATE.custDeliveryLoc = L;
    } else STATE.custDeliveryLoc = null;
    const btn = $('#cv2 [data-act=place]'); if (btn) { btn.disabled = true; btn.textContent = 'Placing order…'; }
    await window.placeCustomerOrder();
    if (!(STATE.custCart || []).length) { closeSheets(); tab('orders'); toast(type === 'delivery' ? 'Order sent! Confirm it on WhatsApp.' : 'Order request sent!'); }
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
    const L0 = loc(); $('#cv2 .lHouse').value = (L0 && L0.house) || '';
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

  /* ---------- wiring ---------- */
  function listenApp() {
    const { doc, onSnapshot } = window.firebaseModules;
    cv.unsub = onSnapshot(doc(window.db, 'settings', 'customerApp'), s => { cv.app = s.exists() ? s.data() : {}; renderBanners(); renderAll(); }, () => { cv.app = {}; renderBanners(); });
  }
  function start() {
    if (!document.getElementById('cv2')) {
      if (!document.getElementById('cv2font')) { const f = document.createElement('link'); f.id = 'cv2font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap'; document.head.appendChild(f); }
      shell();
      // The existing customer screens keep working underneath; we only listen to their re-render hooks.
      const oMenu = window.renderCustomerMenu; window.renderCustomerMenu = function () { try { oMenu.apply(this, arguments); } finally { renderAll(); } };
      const oTab = window.switchCustTab; window.switchCustTab = function (t) { oTab.apply(this, arguments); if (cv.started) { if (t === 'menu') { tab('home'); if (STATE.custEditingOrderId) openCart(); } else if (t === 'history') tab('orders'); } };
      setInterval(() => cv.started && renderHeader(), 5000);
    }
    $('#cv2').style.display = ''; document.body.classList.add('cv2on');
    cv.started = true; cv.tab = 'home';
    listenApp(); renderBanners(); renderAll(); tab('home');
  }
  function stop() { cv.started = false; cv.unsub && cv.unsub(); const d = $('#cv2'); if (d) d.style.display = 'none'; document.body.classList.remove('cv2on'); }
  window.cv2 = { start, stop, openLoc, toast };
})();
// cv2.js is deferred: if a saved customer session was restored before it loaded, start now.
if (typeof STATE !== 'undefined' && STATE.role === 'customer' && !(document.getElementById('customerPanel') || {}).classList?.contains('hidden')) window.cv2.start();
