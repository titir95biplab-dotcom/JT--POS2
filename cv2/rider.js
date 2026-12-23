/* Juice Therapy — delivery boy panel.
   Admin adds delivery boys (name + phone) in Admin → 🛵 Deliveries; the list lives in settings/riders.
   A delivery boy logs in on the normal customer screen with that phone number; cv2.start() asks
   JTRider.check(phone) first and, if he is on the list, this panel opens instead of the customer app.
   Pick up  → dStage 'out'       (+ riderPhone, riderName, pickedAt, dStageBy.out = 'rider')
   Delivered → dStage 'delivered' (+ deliveredAt, dStageBy.delivered = 'rider')
   The POS, Admin and the customer's Orders page all read dStage live, so the change shows everywhere. */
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
  const R = { me: null, orders: [], tab: 'pick', unsub: null, seen: new Set(), first: true, locs: {} };

  async function check(phone) {
    try {
      const { doc, getDoc } = window.firebaseModules;
      const s = await getDoc(doc(window.db, 'settings', 'riders'));
      const p = String(phone || '').replace(/\D/g, '').slice(-10);
      return ((s.exists() && s.data().list) || []).find(r => r.phone === p && r.active !== false) || null;
    } catch (e) { return null; }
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
#jtr .empty{text-align:center;color:#7a6a7c;padding:40px 10px}
#jtr .m{position:fixed;inset:0;z-index:170;background:rgba(20,8,30,.6);display:flex;align-items:center;justify-content:center;padding:16px}
#jtr .m .in{background:#fff;border-radius:18px;padding:18px;max-width:360px;width:100%}
#jtr .m h3{margin:0 0 6px}#jtr .m p{margin:0 0 14px;color:#4a3d52;font-size:14px}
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
  const toPick = o => live(o) && !['out', 'delivered'].includes(o.dStage) && (o.dStage || kotOn(o) || o.status === 'pending' || o.status === 'completed');
  const mine = o => live(o) && o.dStage === 'out' && o.riderPhone === R.me.phone;
  const doneMine = o => o.dStage === 'delivered' && o.riderPhone === R.me.phone;

  function locOf(o) {
    if (o.deliveryLoc && typeof o.deliveryLoc.lat === 'number') return o.deliveryLoc;
    return R.locs[o.phone] || null;
  }
  async function loadLoc(o) {   // app orders without a pin on the order: use the customer's saved pin
    if (locOf(o) || R.locs[o.phone] === null || o.orderSource !== 'customer') return;
    R.locs[o.phone] = null;
    try { const { doc, getDoc } = window.firebaseModules; const c = await getDoc(doc(window.db, 'customers', String(o.phone)));
      const l = c.exists() && c.data().lastDeliveryLoc; if (l && typeof l.lat === 'number') { R.locs[o.phone] = l; render(); } } catch (e) { }
  }

  function card(o) {
    const loc = locOf(o); loadLoc(o);
    const ph = String(o.phone || '').replace(/\D/g, '').slice(-10);
    const paid = o.status === 'completed';
    const ready = o.kotStatus === 'completed';
    const tag = o.dStage === 'delivered' ? `<span class="tag t-done">✔ Delivered ${tm(o.deliveredAt)}</span>`
      : o.dStage === 'out' ? `<span class="tag t-out">➤ On the way · picked ${tm(o.pickedAt)}</span>`
      : ready ? '<span class="tag t-ready">✅ Food ready — pick up now</span>' : '<span class="tag t-prep">♨ Being prepared</span>';
    const due = o.etaAt ? ` · deliver by ${tm(o.etaAt)}` : '';
    const map = loc ? `https://maps.google.com/?q=${loc.lat},${loc.lng}` : '';
    const addr = loc ? `${loc.house ? esc(loc.house) + '<br>' : ''}${esc(loc.addr || 'Pinned location')}` : (o.orderSource === 'customer' ? 'Loading the customer pin…' : 'Manual order — ask the outlet for the address');
    const acts = [`<a href="tel:+91${ph}">☎ Call</a>`, `<a href="https://wa.me/91${ph}" target="_blank" rel="noopener">💬 WhatsApp</a>`, map ? `<a href="${map}" target="_blank" rel="noopener">🧭 Map</a>` : '<button disabled style="opacity:.4">🧭 Map</button>'];
    if (toPick(o)) acts.push(`<button class="big pick" data-jtrpick="${o.id}">🛵 Pick up this order</button>`);
    if (mine(o)) acts.push(`<button class="big deliv" data-jtrdone="${o.id}">✔ Mark delivered${paid ? '' : ' · collect ₹' + o.total}</button>`);
    return `<div class="card"><div class="top"><div><b>${esc(o.customerName || 'Customer')}</b><small>+91 ${esc(ph)} · ordered ${tm(msOf(o.timestamp))}${due}</small>${tag}</div>
      <div class="amt">₹${o.total}<small class="${paid ? 'paid' : 'cod'}">${paid ? 'PAID' : 'COLLECT CASH'}</small></div></div>
      <div class="addr"><b>📍 Deliver to</b>${addr}</div>
      <div class="items">${(o.items || []).map(i => `${i.qty} × ${esc(i.name)}`).join('<br>')}</div>
      <div class="acts">${acts.join('')}</div></div>`;
  }

  function render() {
    const root = $('#jtr'); if (!root) return;
    const hb = $('#jtr .jtrB'); if (hb) hb.textContent = BRAND() + (OUTLET() ? ' · ' + OUTLET() : '');   // the outlet name arrives with the store settings, after the first paint
    const pick = R.orders.filter(toPick), my = R.orders.filter(mine), done = R.orders.filter(doneMine);
    const n = { pick: pick.length, mine: my.length, done: done.length };
    root.querySelectorAll('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === R.tab); const i = b.querySelector('i'); if (i) { i.textContent = n[b.dataset.t]; i.style.display = n[b.dataset.t] ? '' : 'none'; } });
    const show = R.tab === 'pick' ? pick : R.tab === 'mine' ? my : done;
    $('#jtr .list').innerHTML = show.length ? show.map(card).join('')
      : `<div class="empty">${R.tab === 'pick' ? 'No orders waiting for pick-up right now.<br>New ones appear here with a sound. 🔔' : R.tab === 'mine' ? 'You have no orders on the way.' : 'Nothing delivered yet today.'}</div>`;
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

  async function pickUp(id) {
    const o = R.orders.find(x => x.id === id); if (!o) return;
    if (!await ask('🛵 Pick up?', `${esc(o.customerName || '')} · ₹${o.total}${o.status === 'completed' ? ' (paid)' : ' — collect cash'}<br>Everyone will see that you are on the way.`, 'Yes, picked up', '#34194f')) return;
    const { doc, runTransaction } = window.firebaseModules;
    try {
      await runTransaction(window.db, async t => {
        const ref = doc(window.db, 'orders', id), s = await t.get(ref);
        if (!s.exists()) throw new Error('Order not found');
        const d = s.data();
        if (d.riderPhone && d.riderPhone !== R.me.phone) throw new Error('Already picked up by ' + (d.riderName || 'someone else'));
        if (d.dStage === 'out' || d.dStage === 'delivered') throw new Error('This order is already ' + (d.dStage === 'out' ? 'on the way' : 'delivered'));
        const now = Date.now();
        t.update(ref, { dStage: 'out', dTracked: true, dStageAt: Object.assign({}, d.dStageAt || {}, { out: now }), dStageBy: Object.assign({}, d.dStageBy || {}, { out: 'rider' }),
          riderPhone: R.me.phone, riderName: R.me.name, pickedAt: now });
      });
      R.tab = 'mine'; toast('Picked up — the customer can see you are on the way'); render();
    } catch (e) { toast(/permission/i.test(e.message) ? 'Not allowed — please tell the outlet (permission)' : e.message); }
  }
  async function delivered(id) {
    const o = R.orders.find(x => x.id === id); if (!o) return;
    if (!await ask('✔ Delivered?', `${esc(o.customerName || '')}${o.status === 'completed' ? ' · already paid' : ` · did you collect <b>₹${o.total}</b>?`}`, o.status === 'completed' ? 'Yes, delivered' : 'Delivered + cash collected', '#1f9d55')) return;
    const { doc, updateDoc } = window.firebaseModules;
    try {
      const now = Date.now();
      await updateDoc(doc(window.db, 'orders', id), { dStage: 'delivered', dStageAt: Object.assign({}, o.dStageAt || {}, { delivered: now }), dStageBy: Object.assign({}, o.dStageBy || {}, { delivered: 'rider' }),
        deliveredAt: now, codCollected: o.status !== 'completed' });
      toast('Marked delivered ✔'); render();
    } catch (e) { toast(/permission/i.test(e.message) ? 'Not allowed — please tell the outlet (permission)' : e.message); }
  }

  function listen() {
    const { collection, query, where, onSnapshot, Timestamp } = window.firebaseModules;
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    R.unsub = onSnapshot(query(collection(window.db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(t0))), snap => {
      R.orders = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.orderType === 'delivery')
        .sort((a, b) => msOf(b.timestamp) - msOf(a.timestamp));
      const fresh = R.orders.filter(toPick).filter(o => !R.seen.has(o.id));
      R.orders.forEach(o => R.seen.add(o.id));
      if (fresh.length && !R.first) { chime(); toast('🔔 New order to pick up'); }
      R.first = false; render();
    }, e => { const l = $('#jtr .list'); if (l) l.innerHTML = `<div class="empty">Could not load orders: ${esc(e.message)}</div>`; });
  }

  function start(me) {
    R.me = me; css();
    if (!$('#cv2font')) { const f = document.createElement('link'); f.id = 'cv2font'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap'; document.head.appendChild(f); }
    let root = $('#jtr');
    if (!root) {
      root = document.createElement('div'); root.id = 'jtr';
      root.innerHTML = `<div class="wrap"><div class="hd"><div class="h1"><div class="lg"><img src="logo-192.png" alt=""></div>
        <div><b class="jtrB">${esc(BRAND())}${OUTLET() ? ' · ' + esc(OUTLET()) : ''}</b><small>Delivery panel · ${esc(me.name)}</small></div><button class="lo" data-jtrlo>Logout</button></div></div>
        <div class="tabs"><button data-t="pick" class="on">To pick up<i></i></button><button data-t="mine">On the way<i></i></button><button data-t="done">Delivered<i></i></button></div>
        <div class="list"><div class="empty">Loading orders…</div></div></div><div class="toast"></div>`;
      document.body.appendChild(root);
      root.addEventListener('click', e => {
        const t = e.target.closest('[data-t],[data-jtrpick],[data-jtrdone],[data-jtrlo]'); if (!t) return;
        if (t.dataset.t) { R.tab = t.dataset.t; render(); return; }
        if (t.dataset.jtrpick) return pickUp(t.dataset.jtrpick);
        if (t.dataset.jtrdone) return delivered(t.dataset.jtrdone);
        if (t.dataset.jtrlo != null) { stop(); if (window.logout) window.logout(); }
      });
      document.addEventListener('pointerdown', () => { try { R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)(); if (R.ac.state === 'suspended') R.ac.resume(); } catch (e) { } }, { passive: true });
    }
    root.style.display = ''; document.body.classList.add('cv2on');
    document.title = 'Delivery · ' + BRAND() + (OUTLET() ? ' · ' + OUTLET() : '');
    if (!R.unsub) listen();
  }
  function stop() { if (R.unsub) { R.unsub(); R.unsub = null; } R.first = true; R.seen.clear(); const r = $('#jtr'); if (r) r.style.display = 'none'; document.body.classList.remove('cv2on'); }

  window.JTRider = { check, start, stop, active: () => !!(R.unsub && R.me),
    _preview(orders) { R.orders = orders; render(); } };   // local design preview only (no Firestore)
})();
