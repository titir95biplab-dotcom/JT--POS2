/* Juice Therapy — delivery tracker for the outlet POS (🛵 tab) and Admin (🛵 Deliveries tab).
   Each delivery order gets a stage, separate from its billing status:
     dStage: 'confirmed' → 'preparing' → 'out' → 'delivered'   (+ etaMin, etaAt, dStageAt{stage: ms})
   Tapping a stage saves it on the order (the customer app shows it live) and opens WhatsApp
   to the customer's number with a ready-made message for that stage. */
(function () {
  const STAGES = [
    ['confirmed', '✅', 'Confirm'],
    ['preparing', '👨‍🍳', 'Preparing'],
    ['out', '🛵', 'Out for delivery'],
    ['delivered', '📦', 'Delivered']
  ];
  const IDX = s => STAGES.findIndex(x => x[0] === s);
  // The kitchen (KOT) starting an order counts as "preparing" everywhere, even if nobody tapped it here.
  const RANK = { confirmed: 1, preparing: 2, out: 3, delivered: 4 };
  const kotOn = o => o.kotStatus === 'preparing' || o.kotStatus === 'completed';
  const eff = o => (kotOn(o) && (RANK[o.dStage] || 0) < 2) ? 'preparing' : o.dStage;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => (typeof STATE !== 'undefined' && STATE.storeSettings) || {};
  const store = () => String(S().name || 'Juice Therapy').replace(/\s+/g, ' ').trim();
  const tm = ms => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const D = { orders: [], boxes: new Set(), unsubAdmin: null };

  function css() {
    if (document.getElementById('jtdCss')) return;
    const st = document.createElement('style'); st.id = 'jtdCss';
    st.textContent = `
.jtd-empty{padding:28px 10px;text-align:center;color:#9fb0c8}
.jtd-card{background:#0f2744;border:1px solid rgba(0,212,255,.18);border-radius:14px;padding:12px;margin-bottom:12px;color:#e5e7eb}
.jtd-card.done{opacity:.6}
.jtd-h{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.jtd-h b{font-size:1rem}.jtd-h small{display:block;color:#9fb0c8;font-size:.75rem;margin-top:2px}
.jtd-amt{font-weight:800;font-size:1.1rem;white-space:nowrap}
.jtd-items{font-size:.82rem;color:#c9d4e3;margin:8px 0;border-top:1px solid rgba(255,255,255,.08);padding-top:8px}
.jtd-loc{font-size:.78rem;margin-bottom:8px}.jtd-loc a{color:#00d4ff}
.jtd-st{display:flex;gap:4px;margin:6px 0 10px}
.jtd-st span{flex:1;text-align:center;font-size:.65rem;font-weight:700;color:#6b7d96;border-top:3px solid #24405f;padding-top:4px}
.jtd-st span.on{color:#00e5a0;border-color:#00e5a0}
.jtd-eta{font-size:.8rem;color:#ffd166;margin-bottom:8px;font-weight:700}
.jtd-b{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.jtd-b button{border:0;border-radius:10px;padding:9px 6px;font-weight:800;font-size:.78rem;cursor:pointer;background:#1c3a5e;color:#e5e7eb}
.jtd-b button.next{background:#00e5a0;color:#062014;grid-column:1/-1;font-size:.86rem;padding:11px}
.jtd-b button.wa{background:#25D366;color:#03210f}
.jtd-b button.grp{background:#ffb703;color:#2a1a00;grid-column:1/-1}
.jtd-m{position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px}
.jtd-m .in{background:#0d1b2e;border:1px solid rgba(0,212,255,.3);border-radius:16px;padding:16px;max-width:380px;width:100%;color:#e5e7eb}
.jtd-m h3{margin:0 0 4px}.jtd-m p{margin:0 0 12px;color:#9fb0c8;font-size:.85rem}
.jtd-chips{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.jtd-chips button{border:1px solid #2b4a6f;background:#14304f;color:#fff;border-radius:10px;padding:12px 4px;font-weight:800;cursor:pointer}
.jtd-chips button.on{background:#00d4ff;color:#002;border-color:#00d4ff}
.jtd-m input{width:100%;padding:10px;border-radius:10px;border:1px solid #2b4a6f;background:#0a1626;color:#fff;margin-bottom:12px;font-size:1rem}
.jtd-m .row{display:flex;gap:8px}.jtd-m .row button{flex:1;border:0;border-radius:10px;padding:12px;font-weight:800;cursor:pointer}
.jtd-badge{position:absolute;top:2px;right:2px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:#ff3b30;color:#fff;font-size:.7rem;font-weight:800;line-height:18px;text-align:center}`;
    document.head.appendChild(st);
  }

  const isDelivery = o => o.orderType === 'delivery' && o.status !== 'cancelled';
  const openOnes = list => list.filter(o => isDelivery(o) && eff(o) !== 'delivered');

  // WhatsApp texts use only "basic" symbols (✅ ⏱ ♨ ➤ ✔ ☎ ❤ ☺): 4-byte emoji like 🛵 📦 😋 turn into "?" when
  // the link is opened from WhatsApp on a computer, so they are avoided here on purpose.
  function msg(o, stage, eta) {
    const name = (o.customerName || '').trim().split(' ')[0] || 'there';
    const items = (o.items || []).map(i => `${i.qty} x ${i.name}`).join('\n');
    const by = o.etaAt ? tm(o.etaAt) : '';
    const paid = o.status === 'completed' ? 'Payment received ✅' : `Amount to pay: ₹${o.total}`;
    if (stage === 'confirmed') return `✅ *Order confirmed* — ${store()}\n\nHi ${name}, your order is confirmed!\n⏱ Delivery time: *about ${eta} minutes* (by ${tm(Date.now() + eta * 60000)})\n\n${items}\n\n${paid}\nThank you for ordering! ❤`;
    if (stage === 'preparing') return `♨ *Your food is being prepared* — ${store()}\n\nHi ${name}, we have started preparing your order${by ? `.\nExpected delivery by *${by}*` : ''}.\n\nWe will message you when it leaves the outlet.`;
    if (stage === 'out') return `➤ *Out for delivery* — ${store()}\n\nHi ${name}, your order is on the way and will reach you shortly${by ? ` (by about ${by})` : ''}.\n${paid}\nPlease keep your phone reachable. ☎`;
    if (stage === 'delivered') return `✔ *Delivered* — ${store()}\n\nHi ${name}, your order has been delivered. Enjoy your food! ☺\n\nThank you for choosing ${store()}. Order again anytime from our app. ❤`;
    return '';
  }
  function openWA(phone, text) {
    const p = String(phone || '').replace(/\D/g, '').slice(-10);
    if (p.length !== 10) { if (window.showToast) showToast('Customer phone number missing', 'error'); return; }
    const url = `https://wa.me/91${p}?text=${encodeURIComponent(text)}`;
    const w = window.open(url, '_blank'); if (!w) location.href = url;
  }

  // ── Delivery group hand-off: bill (+ customer's map pin for app orders) shared to the riders' WhatsApp group ──
  async function groupText(o) {
    let loc = (o.deliveryLoc && typeof o.deliveryLoc.lat === 'number') ? o.deliveryLoc : null;
    if (!loc && o.orderSource === 'customer') {
      try { const { doc, getDoc } = window.firebaseModules; const c = await getDoc(doc(window.db, 'customers', String(o.phone)));
        const l = c.exists() && c.data().lastDeliveryLoc; if (l && typeof l.lat === 'number') loc = l; } catch (e) { }
    }
    const d = o.timestamp && o.timestamp.toDate ? o.timestamp.toDate() : new Date();
    const serial = o.timestamp && o.timestamp.toMillis ? o.timestamp.toMillis().toString().slice(-4) : '----';
    const line = '--------------------------------';
    let t = `➤ *DELIVERY* — ${store()}\nBill #${serial} · ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${tm(d.getTime())}\n`;
    t += `Name: ${o.customerName || '-'}  ☎ ${o.phone || '-'}\n${line}\n`;
    (o.items || []).forEach(i => { t += `${i.qty} x ${i.name}${i.price != null ? ` = ₹${i.price * i.qty}` : ''}\n`; });
    t += `${line}\n`;
    if (o.deliveryCharge) t += `Delivery charge: ₹${o.deliveryCharge}\n`;
    if (o.discount && o.discount.amount) t += `Discount: -₹${o.discount.amount}\n`;
    t += `*Total: ₹${o.total}*\n`;
    t += o.status === 'completed' ? `✅ PAID${o.paymentMode ? ' (' + o.paymentMode + ')' : ''} — do not collect\n` : `⚠ *COLLECT ₹${o.total}* on delivery\n`;
    if (o.etaAt) t += `⏱ Deliver by ${tm(o.etaAt)}\n`;
    if (loc) {
      if (loc.house) t += `House: ${loc.house}\n`;
      if (loc.addr) t += `Area: ${loc.addr}\n`;
      t += `Location ➤ https://maps.google.com/?q=${loc.lat},${loc.lng}\n`;
    }
    t += `\nReply *RECEIVED* when you pick it up and *DELIVERED* after handing over.`;
    return { t, hasLoc: !!loc };
  }
  async function sendGroup(o) {
    const { t, hasLoc } = await groupText(o);
    const url = `https://wa.me/?text=${encodeURIComponent(t)}`;   // no number → WhatsApp asks which chat: pick the delivery group
    const w = window.open(url, '_blank'); if (!w) location.href = url;
    try { const { doc, updateDoc } = window.firebaseModules; await updateDoc(doc(window.db, 'orders', o.id), { dGroupSentAt: Date.now() }); o.dGroupSentAt = Date.now(); } catch (e) { }
    if (window.showToast) showToast(hasLoc ? 'Pick the delivery group in WhatsApp — bill + location ready' : 'Pick the delivery group — bill ready. Share the location by hand (manual order).');
    renderAll();
  }

  async function save(o, stage, extra) {
    const { doc, updateDoc } = window.firebaseModules;
    const at = Object.assign({}, o.dStageAt || {}, { [stage]: Date.now() });
    const upd = Object.assign({ dStage: stage, dStageAt: at, dTracked: true }, extra || {});
    await updateDoc(doc(window.db, 'orders', o.id), upd);
    Object.assign(o, upd);
  }

  async function go(id, stage) {
    const o = D.orders.find(x => x.id === id); if (!o) return;
    if (stage === 'confirmed') return askEta(o);
    try {
      await save(o, stage);
      openWA(o.phone, msg(o, stage));
      if (window.showToast) showToast(`Marked: ${STAGES[IDX(stage)][2]} — WhatsApp opened`);
    } catch (e) { if (window.showToast) showToast('Could not update: ' + e.message, 'error'); }
    renderAll();
  }

  function askEta(o) {
    css();
    const m = document.createElement('div'); m.className = 'jtd-m';
    const cur = o.etaMin || 30;
    m.innerHTML = `<div class="in"><h3>✅ Confirm delivery</h3><p>${esc(o.customerName || o.phone)} · ₹${o.total}<br>How long will the delivery take?</p>
      <div class="jtd-chips">${[20, 30, 40, 45, 60, 90].map(v => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${v} min</button>`).join('')}</div>
      <input type="number" min="5" max="240" value="${cur}" placeholder="Minutes">
      <div class="row"><button class="x" style="background:#24405f;color:#fff">Cancel</button><button class="ok" style="background:#00e5a0;color:#062014">Save & WhatsApp</button></div></div>`;
    document.body.appendChild(m);
    const inp = m.querySelector('input');
    m.querySelectorAll('.jtd-chips button').forEach(b => b.onclick = () => { m.querySelectorAll('.jtd-chips button').forEach(x => x.classList.toggle('on', x === b)); inp.value = b.dataset.v; });
    m.querySelector('.x').onclick = () => m.remove();
    m.onclick = e => { if (e.target === m) m.remove(); };
    m.querySelector('.ok').onclick = async () => {
      const eta = Math.max(5, Math.min(240, parseInt(inp.value) || 30));
      m.querySelector('.ok').disabled = true;
      try {
        // A still-"requested" delivery is accepted as COD (same as the existing Accept (COD) button).
        if (o.status === 'requested' && typeof updateOrderStatus === 'function') await updateOrderStatus(o.id, 'pending');
        await save(o, 'confirmed', { etaMin: eta, etaAt: Date.now() + eta * 60000 });
        openWA(o.phone, msg(o, 'confirmed', eta));
        if (window.showToast) showToast(`Confirmed · ${eta} min — WhatsApp opened`);
      } catch (e) { if (window.showToast) showToast('Could not confirm: ' + e.message, 'error'); }
      m.remove(); renderAll();
    };
  }

  function card(o) {
    const st = eff(o), k = IDX(st), next = STAGES[k + 1], byKot = st === 'preparing' && o.dStage !== 'preparing';
    const kotTag = o.kotStatus === 'completed' ? ' · 🍽️ FOOD READY (kitchen)' : (byKot ? ' · 🔥 started in kitchen' : '');
    const when = o.timestamp && o.timestamp.toDate ? o.timestamp.toDate().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
    const loc = (o.deliveryLoc && o.deliveryLoc.lat) ? `<div class="jtd-loc">📍 <a href="https://maps.google.com/?q=${o.deliveryLoc.lat},${o.deliveryLoc.lng}" target="_blank">Open location</a>${o.deliveryLoc.house ? ' · ' + esc(o.deliveryLoc.house) : ''}</div>`
      : `<div class="jtd-loc" style="color:#9fb0c8">${o.orderSource === 'customer' ? '📍 App order — pin will be added from the customer profile' : '📍 Manual order — share the location in the group yourself'}</div>`;
    const eta = (o.etaAt && k >= 0 && k < 3) ? `<div class="jtd-eta">⏱ ${o.etaMin} min · due by ${tm(o.etaAt)}${Date.now() > o.etaAt ? ' · LATE' : ''}</div>` : '';
    const steps = `<div class="jtd-st">${STAGES.map((s, i) => `<span class="${i <= k ? 'on' : ''}">${s[1]} ${s[2] === 'Confirm' ? 'Confirmed' : s[2]}</span>`).join('')}</div>`;
    const btns = [];
    if (next) btns.push(`<button class="next" data-jtd="${o.id}" data-st="${next[0]}">${next[1]} ${next[0] === 'confirmed' ? 'Confirm & set delivery time' : 'Mark ' + next[2]}</button>`);
    if (st === 'preparing' && !o.dStage) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Set delivery time</button>`);
    if (byKot) btns.push(`<button class="wa" data-jtd="${o.id}" data-st="preparing">💬 Send "Preparing" WhatsApp</button>`);
    else if (k >= 0) btns.push(`<button class="wa" data-jtdwa="${o.id}">💬 Resend WhatsApp</button>`);
    if (k === 0) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Change time</button>`);
    if (o.status !== 'requested' && st !== 'delivered') btns.push(`<button class="grp" data-jtdgrp="${o.id}">📤 Send delivery details${o.dGroupSentAt ? ' ✓' : ''}</button>`);
    return `<div class="jtd-card ${st === 'delivered' ? 'done' : ''}"><div class="jtd-h"><div><b>🛵 ${esc(o.customerName || o.phone)}</b><small>${esc(o.phone)} · ${when} · ${o.status === 'completed' ? 'PAID' : (o.status || '').toUpperCase()}${kotTag}</small></div><div class="jtd-amt">₹${o.total}</div></div>
      <div class="jtd-items">${(o.items || []).map(i => `${i.qty}× ${esc(i.name)}`).join(', ')}</div>${loc}${steps}${eta}<div class="jtd-b">${btns.join('')}</div></div>`;
  }

  function renderBox(box) {
    const open = openOnes(D.orders), done = D.orders.filter(o => isDelivery(o) && eff(o) === 'delivered');
    box.innerHTML = (open.length ? open.map(card).join('') : '<div class="jtd-empty">No delivery orders waiting right now 🛵</div>') +
      (done.length ? `<div style="margin:16px 0 8px;color:#9fb0c8;font-weight:700;font-size:.8rem">Delivered today (${done.length})</div>` + done.map(card).join('') : '');
  }
  function renderAll() {
    D.boxes.forEach(id => { const b = document.getElementById(id); if (b) renderBox(b); });
    const n = openOnes(D.orders).length;
    ['jtdBadgePos', 'jtdBadgeAdm'].forEach(id => { const el = document.getElementById(id); if (el) { el.textContent = n; el.style.display = n ? '' : 'none'; } });
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-jtd],[data-jtdwa],[data-jtdgrp]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.jtdgrp) { const o = D.orders.find(x => x.id === b.dataset.jtdgrp); if (o) sendGroup(o); return; }
    if (b.dataset.jtd) return go(b.dataset.jtd, b.dataset.st);
    const o = D.orders.find(x => x.id === b.dataset.jtdwa); if (o) openWA(o.phone, msg(o, eff(o), o.etaMin));
  });

  window.JTDelivery = {
    // POS: called from loadOrders() with today's orders
    feed(orders, boxId) { css(); D.orders = orders || []; if (boxId) D.boxes.add(boxId); renderAll(); },
    // Admin: own live listener for today's orders
    listen(boxId) {
      css(); D.boxes.add(boxId);
      if (D.unsubAdmin) { renderAll(); return; }
      const { collection, query, where, onSnapshot, Timestamp } = window.firebaseModules;
      const t0 = new Date(); t0.setHours(0, 0, 0, 0);
      D.unsubAdmin = onSnapshot(query(collection(window.db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(t0))), snap => {
        D.orders = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ((b.timestamp && b.timestamp.seconds) || 0) - ((a.timestamp && a.timestamp.seconds) || 0));
        renderAll();
      }, e => { const b = document.getElementById(boxId); if (b) b.innerHTML = '<div class="jtd-empty">Could not load deliveries: ' + esc(e.message) + '</div>'; });
    },
    stages: STAGES
  };
})();
// delivery.js is deferred: catch up if the admin panel / POS orders were ready before it loaded.
(function () {
  const ap = document.getElementById('adminPanel');
  if (ap && !ap.classList.contains('hidden')) window.JTDelivery.listen('admDeliveryList');
  if (typeof STATE !== 'undefined' && STATE.role === 'staff' && Array.isArray(STATE.orders)) window.JTDelivery.feed(STATE.orders, 'deliveryTrackerList');
})();
