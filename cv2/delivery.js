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
  const D = { orders: [], boxes: new Set(), unsubAdmin: null, riders: [] };
  // A stage message counts as sent when the WhatsApp button for it was used (dMsg.<stage>), or when the stage was
  // tapped here (go/askEta always open WhatsApp) — but not when a delivery boy set it from his panel (dStageBy.<stage>).
  const sent = (o, s) => !!((o.dMsg && o.dMsg[s]) || (o.dStageAt && o.dStageAt[s] && !(o.dStageBy && o.dStageBy[s])));
  async function markMsg(o, s) {
    try { const { doc, updateDoc } = window.firebaseModules; await updateDoc(doc(window.db, 'orders', o.id), { ['dMsg.' + s]: Date.now() }); o.dMsg = Object.assign({}, o.dMsg, { [s]: Date.now() }); } catch (e) { }
  }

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
#jtdPop{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2900;display:none;flex-direction:column;gap:10px;width:min(420px,calc(100% - 24px));pointer-events:none}
.jtd-pop{pointer-events:auto;display:flex;gap:12px;background:#fff;color:#1d1426;border-radius:16px;padding:14px;box-shadow:0 18px 50px rgba(0,0,0,.45);border-left:6px solid #ffb703;animation:jtdIn .25s ease-out}
.jtd-pop.urgent{border-left-color:#ff3b30;animation:jtdIn .25s ease-out,jtdPulse 1.4s ease-in-out infinite}
.jtd-pop .i{font-size:26px;line-height:1}.jtd-pop .t{flex:1;min-width:0}.jtd-pop b{display:block;font-size:.95rem}.jtd-pop small{display:block;color:#6b5b73;font-size:.78rem;margin-top:2px}
.jtd-pop .a{display:flex;gap:8px;margin-top:10px}.jtd-pop .a button{flex:1;border:0;border-radius:10px;padding:10px 8px;font-weight:800;font-size:.82rem;cursor:pointer}
.jtd-pop .do{background:#34194f;color:#fff}.jtd-pop .ok{background:#f1e7f6;color:#34194f}
.jtd-more{pointer-events:auto;align-self:center;background:#34194f;color:#fff;border-radius:999px;padding:6px 14px;font-weight:800;font-size:.78rem}
@keyframes jtdIn{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes jtdPulse{0%,100%{box-shadow:0 18px 50px rgba(0,0,0,.45)}50%{box-shadow:0 0 0 6px rgba(255,59,48,.35),0 18px 50px rgba(0,0,0,.45)}}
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
      await save(o, stage, { dMsg: Object.assign({}, o.dMsg, { [stage]: Date.now() }) });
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
        await save(o, 'confirmed', { etaMin: eta, etaAt: Date.now() + eta * 60000, dMsg: Object.assign({}, o.dMsg, { confirmed: Date.now() }) });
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
    const rider = o.riderName ? `<div class="jtd-loc" style="color:#ffd166">🛵 ${st === 'delivered' ? 'Delivered' : 'Picked up'} by ${esc(o.riderName)}${o.pickedAt ? ' · ' + tm(o.pickedAt) : ''}${o.deliveredAt ? ' → ' + tm(o.deliveredAt) : ''}</div>` : '';
    const eta = (o.etaAt && k >= 0 && k < 3) ? `<div class="jtd-eta">⏱ ${o.etaMin} min · due by ${tm(o.etaAt)}${Date.now() > o.etaAt ? ' · LATE' : ''}</div>` : '';
    const steps = `<div class="jtd-st">${STAGES.map((s, i) => `<span class="${i <= k ? 'on' : ''}">${s[1]} ${s[2] === 'Confirm' ? 'Confirmed' : s[2]}</span>`).join('')}</div>`;
    const btns = [];
    if (next) btns.push(`<button class="next" data-jtd="${o.id}" data-st="${next[0]}">${next[1]} ${next[0] === 'confirmed' ? 'Confirm & set delivery time' : 'Mark ' + next[2]}</button>`);
    if (st === 'preparing' && !o.dStage) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Set delivery time</button>`);
    if (byKot) btns.push(`<button class="wa" data-jtd="${o.id}" data-st="preparing">💬 Send "Preparing" WhatsApp</button>`);
    else if (k >= 0) btns.push(`<button class="wa" data-jtdwa="${o.id}">💬 Resend WhatsApp</button>`);
    if (k === 0) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Change time</button>`);
    if (o.status !== 'requested' && st !== 'delivered' && !o.riderPhone) btns.push(`<button class="grp" data-jtdgrp="${o.id}">📤 Send delivery details${o.dGroupSentAt ? ' ✓' : ''}</button>`);
    return `<div class="jtd-card ${st === 'delivered' ? 'done' : ''}"><div class="jtd-h"><div><b>🛵 ${esc(o.customerName || o.phone)}</b><small>${esc(o.phone)} · ${when} · ${o.status === 'completed' ? 'PAID' : (o.status || '').toUpperCase()}${kotTag}</small></div><div class="jtd-amt">₹${o.total}</div></div>
      <div class="jtd-items">${(o.items || []).map(i => `${i.qty}× ${esc(i.name)}`).join(', ')}</div>${loc}${rider}${steps}${eta}<div class="jtd-b">${btns.join('')}</div></div>`;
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
    renderRiders(); checkReminders();
  }


  // ── Delivery boys (admin adds name + phone; they log in from the customer screen with that phone) ──
  function watchRiders() {
    if (D.ridersUnsub || !window.firebaseModules) return;
    const { doc, onSnapshot } = window.firebaseModules;
    D.ridersUnsub = onSnapshot(doc(window.db, 'settings', 'riders'), s => { D.riders = (s.exists() && s.data().list) || []; renderRiders(); checkReminders(); }, () => { });
    const both = async () => { if (!window.JTRider || !JTRider.otherBoys) return; const q = await JTRider.otherBoys(); D.boys2 = q.list; D.boys2At = q.name; renderRiders(); checkReminders(); };   // the two outlets share their delivery boys
    both(); setInterval(both, 10 * 60000);
  }
  // everyone who can pick up here: this outlet's list + the other outlet's, unless he is switched Off here
  const boysHere = () => { const a = D.riders || [], off = new Set(a.filter(r => r.active === false).map(r => r.phone)), on = a.filter(r => r.active !== false), has = new Set(on.map(r => r.phone)); return on.concat((D.boys2 || []).filter(r => r.active !== false && !off.has(r.phone) && !has.has(r.phone))); };
  async function saveRiders(list) {
    const { doc, setDoc } = window.firebaseModules;
    await setDoc(doc(window.db, 'settings', 'riders'), { list, updatedAt: Date.now() }, { merge: true });
  }
  function renderRiders() {
    const list = document.getElementById('admDeliveryList'); if (!list) return;
    let box = document.getElementById('jtdRiders');
    if (!box) { box = document.createElement('div'); box.id = 'jtdRiders'; list.parentNode.insertBefore(box, list); }
    const rs = D.riders || [];
    box.innerHTML = `<div class="jtd-card" style="border-color:rgba(255,183,3,.35)"><div class="jtd-h"><div><b>🛵 Delivery boys (${boysHere().length})</b>
      <small>They log in on the customer screen with their phone number and get the delivery panel: pick up → delivered, live everywhere. One panel shows both outlets, so add each delivery boy at one outlet only.</small></div></div>
      <div style="margin-top:8px">${rs.length ? rs.map((r, i) => `<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid rgba(255,255,255,.08)">
        <div style="flex:1"><b style="${r.active === false ? 'opacity:.45;text-decoration:line-through' : ''}">${esc(r.name)}</b> <small style="color:#9fb0c8">+91 ${esc(r.phone)}</small></div>
        <button data-jtdrt="${i}" style="border:0;border-radius:8px;padding:6px 10px;font-weight:800;background:${r.active === false ? '#1c3a5e' : '#00e5a0'};color:${r.active === false ? '#e5e7eb' : '#062014'};cursor:pointer">${r.active === false ? 'Off' : 'On'}</button>
        <button data-jtdrx="${i}" style="border:0;border-radius:8px;padding:6px 10px;font-weight:800;background:#3a1d2a;color:#ff8fa3;cursor:pointer">Remove</button></div>`).join('') : (D.boys2 || []).length ? '' : '<div style="color:#9fb0c8;font-size:.82rem;padding:6px 0">No delivery boys yet.</div>'}${(D.boys2 || []).filter(b => !rs.some(r => r.phone === b.phone)).map(b => `<div style="padding:7px 0;border-top:1px solid rgba(255,255,255,.08);color:#9fb0c8;font-size:.86rem"><b style="color:#fff${b.active === false ? ';opacity:.45;text-decoration:line-through' : ''}">${esc(b.name)}</b> +91 ${esc(b.phone)} · added at ${esc(D.boys2At || 'the other outlet')}</div>`).join('')}</div>
      <div style="display:flex;gap:6px;margin-top:8px"><input id="jtdRName" placeholder="Name" style="flex:1;min-width:0;padding:9px;border-radius:9px;border:1px solid #2b4a6f;background:#0a1626;color:#fff">
        <input id="jtdRPhone" placeholder="10-digit phone" inputmode="numeric" style="flex:1;min-width:0;padding:9px;border-radius:9px;border:1px solid #2b4a6f;background:#0a1626;color:#fff">
        <button id="jtdRAdd" style="border:0;border-radius:9px;padding:9px 12px;font-weight:800;background:#ffb703;color:#2a1a00;cursor:pointer">Add</button></div></div>`;
  }
  document.addEventListener('click', async e => {
    const t = e.target.closest('#jtdRAdd,[data-jtdrt],[data-jtdrx]'); if (!t) return;
    const rs = (D.riders || []).slice();
    try {
      if (t.id === 'jtdRAdd') {
        const name = (document.getElementById('jtdRName').value || '').trim(), phone = (document.getElementById('jtdRPhone').value || '').replace(/\D/g, '').slice(-10);
        if (!name || phone.length !== 10) return window.showToast && showToast('Enter a name and a 10-digit phone number', 'error');
        if (rs.some(r => r.phone === phone)) return window.showToast && showToast('This number is already added', 'error');
        rs.push({ name, phone, active: true, addedAt: Date.now() });
      } else if (t.dataset.jtdrt) { const r = rs[+t.dataset.jtdrt]; rs[+t.dataset.jtdrt] = Object.assign({}, r, { active: r.active === false }); }
      else if (t.dataset.jtdrx) { if (!confirm('Remove ' + rs[+t.dataset.jtdrx].name + ' as a delivery boy?')) return; rs.splice(+t.dataset.jtdrx, 1); }
      await saveRiders(rs); if (window.showToast) showToast('Delivery boys saved');
    } catch (err) { if (window.showToast) showToast('Could not save: ' + err.message, 'error'); }
  });

  // ── Pending-step reminders: a chime + a small box in the middle of the screen until someone taps OK ──
  const R = { snooze: {}, shown: new Set(), ac: null, lastChime: 0, sig: '' };
  try { R.snooze = JSON.parse(sessionStorage.getItem('jtd_snooze') || '{}'); } catch (e) { }
  const snooze = (id, ms) => { R.snooze[id] = Date.now() + ms; try { sessionStorage.setItem('jtd_snooze', JSON.stringify(R.snooze)); } catch (e) { } };
  const ms = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : 0;
  const phoneOk = p => { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 && !/^(\d)\1+$/.test(d) ? d : ''; };
  const MSGT = { confirmed: '"Order confirmed" WhatsApp not sent', preparing: '"Preparing" WhatsApp not sent to the customer', out: '"Out for delivery" WhatsApp not sent', delivered: '"Delivered" WhatsApp not sent' };
  const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m + ' min ago'; };
  function tasks() {
    const role = typeof STATE !== 'undefined' ? STATE.role : '';
    if (role !== 'staff' && role !== 'admin') return [];
    const now = Date.now(), out = [], riders = boysHere().length;
    for (const o of D.orders) {
      if (o.status === 'cancelled' || o.status === 'rejected') continue;
      const placed = ms(o.timestamp), who = `${o.customerName || o.phone || 'Customer'} · ₹${o.total}`;
      if (o.orderType === 'delivery') {
        const st = eff(o);
        const T = (kind, icon, title, act, extra) => out.push(Object.assign({ id: o.id + ':' + kind, o, kind, icon, title, act, sub: who + ' · ' + ago(placed) }, extra || {}));
        if (o.status === 'requested') T('req', '🛵', 'New delivery order — not confirmed yet', 'Confirm & set time', { urgent: true });
        else if (!o.dStage) { if (now - placed > 60000) T('confirm', '⏱', 'Delivery time not sent to the customer', 'Confirm & set time'); }
        else {
          if (st && !sent(o, st)) T('msg:' + st, '💬', MSGT[st] + (o.dStageBy && o.dStageBy[st] ? ` (set by ${o.riderName || 'delivery boy'})` : ''), 'Send WhatsApp', { stage: st });
          if ((st === 'confirmed' || st === 'preparing') && !o.riderPhone && !o.dGroupSentAt && !riders && now - ms(o.dStageAt && o.dStageAt.confirmed) > 120000) T('group', '📤', 'Delivery details not sent to the delivery group', 'Send details');
          if (o.kotStatus === 'completed' && (st === 'confirmed' || st === 'preparing') && now - (ms(o.kotCompletedAt) || now) > 5 * 60000) T('ready', '🍽️', riders ? 'Food is ready — no delivery boy has picked it up' : 'Food is ready — not out for delivery yet', riders ? '' : 'Mark out for delivery');
        }
      }
      const done = ms(o.completedAt);
      if (o.status === 'completed' && done && now - done > 60000 && now - done < 12 * 3600000 && !o.billSentWA && phoneOk(o.phone))
        out.push({ id: o.id + ':bill', o, kind: 'bill', icon: '🧾', title: 'Bill not sent on WhatsApp', act: 'Send bill', sub: who + ' · paid ' + ago(done) });
    }
    return out.filter(t => !(R.snooze[t.id] > now));
  }
  function chime() {
    try {
      R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)(); const ac = R.ac; if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime;
      [[880, 0], [1175, .16], [1568, .32], [1175, .7], [1568, .86]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.4, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .45); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + .5); });
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    } catch (e) { }
    R.lastChime = Date.now();
  }
  // browsers only allow sound after the first tap on the page
  document.addEventListener('pointerdown', () => { try { R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)(); if (R.ac.state === 'suspended') R.ac.resume(); } catch (e) { } }, { passive: true });
  function checkReminders() {
    css();
    const list = tasks();
    let box = document.getElementById('jtdPop');
    if (!box) { box = document.createElement('div'); box.id = 'jtdPop'; document.body.appendChild(box); }
    const sig = list.map(t => t.id + t.sub).join('|');
    if (sig !== R.sig) {
      R.sig = sig;
      box.innerHTML = list.slice(0, 3).map((t, i) => `<div class="jtd-pop ${t.urgent ? 'urgent' : ''}"><div class="i">${t.icon}</div><div class="t"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small>
        <div class="a">${t.act ? `<button class="do" data-jtdpdo="${i}">${esc(t.act)}</button>` : ''}<button class="ok" data-jtdpok="${i}">OK, করছি</button></div></div></div>`).join('') +
        (list.length > 3 ? `<div class="jtd-more">+${list.length - 3} more pending</div>` : '');
      R.list = list;
    }
    box.style.display = list.length ? 'flex' : 'none';
    const fresh = list.some(t => !R.shown.has(t.id)); list.forEach(t => R.shown.add(t.id));
    if (list.length && (fresh || Date.now() - R.lastChime > 45000)) chime();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-jtdpdo],[data-jtdpok]'); if (!b) return;
    e.stopPropagation();
    const t = (R.list || [])[+(b.dataset.jtdpdo || b.dataset.jtdpok)]; if (!t) return;
    if (b.dataset.jtdpok != null) { snooze(t.id, 5 * 60000); R.sig = ''; return checkReminders(); }
    snooze(t.id, 90000); R.sig = ''; checkReminders();
    const o = D.orders.find(x => x.id === t.o.id) || t.o;
    if (t.kind === 'req' || t.kind === 'confirm') return askEta(o);
    if (t.stage) { /* kind is 'msg:<stage>' */ openWA(o.phone, msg(o, t.stage, o.etaMin)); return markMsg(o, t.stage); }
    if (t.kind === 'group') return sendGroup(o);
    if (t.kind === 'ready') return go(o.id, 'out');
    if (t.kind === 'bill' && typeof sendBillFromHistory === 'function') return sendBillFromHistory(o.phone, o.id, 'whatsapp');
  });
  setInterval(() => { if (D.orders.length) checkReminders(); }, 15000);

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-jtd],[data-jtdwa],[data-jtdgrp]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.jtdgrp) { const o = D.orders.find(x => x.id === b.dataset.jtdgrp); if (o) sendGroup(o); return; }
    if (b.dataset.jtd) return go(b.dataset.jtd, b.dataset.st);
    const o = D.orders.find(x => x.id === b.dataset.jtdwa); if (o) { openWA(o.phone, msg(o, eff(o), o.etaMin)); markMsg(o, eff(o)); }
  });

  window.JTDelivery = {
    // POS: called from loadOrders() with today's orders
    feed(orders, boxId) { css(); watchRiders(); D.orders = orders || []; if (boxId) D.boxes.add(boxId); renderAll(); },
    // Admin: own live listener for today's orders
    listen(boxId) {
      css(); watchRiders(); D.boxes.add(boxId);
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
