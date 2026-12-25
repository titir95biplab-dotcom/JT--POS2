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
  const D = { orders: [], boxes: new Set(), unsubAdmin: null, riders: [], pins: {}, radius: 5 };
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
.jtd-b button.paid{background:#00e5a0;color:#062014}.jtd-b button.cod{background:#ffd166;color:#2a1a00}.jtd-b button.no{background:#3a1d2a;color:#ff8fa3}
.jtd-b button.grp{background:#ffb703;color:#2a1a00;grid-column:1/-1}
.jtw{margin-top:10px;padding:11px 12px;border-radius:12px;background:rgba(0,229,160,.1);border:1px solid rgba(0,229,160,.4);color:#e5e7eb;font-size:.82rem}
.jtw .k{display:flex;align-items:center;gap:12px}.jtw .k b{font-size:1.75rem;line-height:1;color:#00e5a0;white-space:nowrap}.jtw .k span{line-height:1.35;font-weight:700}
.jtw .o{margin-top:7px;color:#9fb0c8}.jtw .o.near{color:#ffd166;font-weight:700}.jtw .ad{margin-top:7px}
.jtw a{display:block;margin-top:9px;text-align:center;text-decoration:none;font-weight:800;border-radius:9px;padding:9px;background:#1c3a5e;color:#fff}.jtw small{display:block;margin-top:6px;color:#9fb0c8;font-size:.7rem}
.jtw .lb,.jtd-b .lb{display:flex;gap:7px;margin-top:9px}.jtd-b .lb{grid-column:1/-1;margin:0}.jtw .lb button{border:0;border-radius:9px;padding:10px 8px;font-weight:800;font-size:.8rem;cursor:pointer;background:rgba(255,255,255,.12);color:#e5e7eb}.jtw .lb button:first-child,.jtd-b .lb button:first-child{flex:1}.jtw .lb button.hot,.jtd-b .lb button.hot{background:#ffb703;color:#2a1a00}
.jtw .ln{margin:0 0 9px;padding:7px 10px;border-radius:9px;background:rgba(255,209,102,.18);color:#ffd166;font-weight:800;font-size:.8rem}.jtw .ln.ok{background:rgba(0,229,160,.18);color:#00e5a0}.jtw.no .ln{margin:9px 0 0}
.jtw.out{background:rgba(255,77,109,.12);border-color:rgba(255,77,109,.55)}.jtw.out .k b{color:#ff8fa3}
.jtw.no{background:rgba(255,209,102,.12);border-color:rgba(255,209,102,.5)}.jtw.no b{display:block;color:#ffd166;font-size:.95rem}
.jtd-pop .km{display:block;margin-top:7px;padding:7px 10px;border-radius:9px;background:#e7f8ef;color:#0f6b3c;font-weight:800;font-size:.88rem;text-decoration:none}.jtd-pop .km.out{background:#ffe8ec;color:#b3203c}.jtd-pop .km.no{background:#fff4d9;color:#7a4b00}.jtd-pop .km i{font-style:normal;font-weight:600;font-size:.76rem;display:block;opacity:.85}
.jtd-m{position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px}
.jtd-m .in{background:#0d1b2e;border:1px solid rgba(0,212,255,.3);border-radius:16px;padding:16px;max-width:380px;width:100%;color:#e5e7eb}
.jtd-m h3{margin:0 0 4px}.jtd-m p{margin:0 0 12px;color:#9fb0c8;font-size:.85rem}
.jtd-chips{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.jtd-chips button{border:1px solid #2b4a6f;background:#14304f;color:#fff;border-radius:10px;padding:12px 4px;font-weight:800;cursor:pointer}
.jtd-chips button.on{background:#00d4ff;color:#002;border-color:#00d4ff}
.jtd-m input{width:100%;padding:10px;border-radius:10px;border:1px solid #2b4a6f;background:#0a1626;color:#fff;margin-bottom:12px;font-size:1rem}
.jtd-m .row{display:flex;gap:8px}.jtd-m .row button{flex:1;border:0;border-radius:10px;padding:12px;font-weight:800;cursor:pointer}
/* while a bill is being finished the reminders wait (the sound still comes): they used to lie over the Cash / Online buttons */
body:has(#paymentModal:not(.hidden) #paymentInputSection:not(.hidden)) #jtdPop,body:has(#jtbOv) #jtdPop{display:none!important}
#jtdPop{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2900;display:none;flex-direction:column;gap:10px;width:min(420px,calc(100% - 24px));pointer-events:none}
.jtd-pop{pointer-events:auto;display:flex;gap:12px;background:#fff;color:#1d1426;border-radius:16px;padding:14px;box-shadow:0 18px 50px rgba(0,0,0,.45);border-left:6px solid #ffb703;animation:jtdIn .25s ease-out}
.jtd-pop.urgent{border-left-color:#ff3b30;animation:jtdIn .25s ease-out,jtdPulse 1.4s ease-in-out infinite}
.jtd-pop .i{font-size:26px;line-height:1}.jtd-pop .t{flex:1;min-width:0}.jtd-pop b{display:block;font-size:.95rem}.jtd-pop small{display:block;color:#6b5b73;font-size:.78rem;margin-top:2px}
.jtd-pop .a{display:flex;gap:8px;margin-top:10px}.jtd-pop .a button{flex:1;border:0;border-radius:10px;padding:10px 8px;font-weight:800;font-size:.82rem;cursor:pointer}
.jtd-pop .a.p3{display:grid;grid-template-columns:repeat(3,1fr)}.jtd-pop .p3 .ok{grid-column:1/-1}.jtd-pop .qr{background:#25d366;color:#03210f}.jtd-pop .pd{background:#1f9d55;color:#fff}.jtd-pop .cd{background:#ffb703;color:#2a1a00}
.jtd-pop .do{background:#34194f;color:#fff}.jtd-pop .ok{background:#f1e7f6;color:#34194f}
.jtd-more{pointer-events:auto;align-self:center;background:#34194f;color:#fff;border-radius:999px;padding:6px 14px;font-weight:800;font-size:.78rem}
@keyframes jtdIn{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes jtdPulse{0%,100%{box-shadow:0 18px 50px rgba(0,0,0,.45)}50%{box-shadow:0 0 0 6px rgba(255,59,48,.35),0 18px 50px rgba(0,0,0,.45)}}
.jtd-badge{position:absolute;top:2px;right:2px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:#ff3b30;color:#fff;font-size:.7rem;font-weight:800;line-height:18px;text-align:center}`;
    document.head.appendChild(st);
  }

  // A customer's request waits in the POS Incoming tab; it shows here only after it is accepted.
  const isDelivery = o => o.orderType === 'delivery' && !['cancelled', 'rejected', 'requested'].includes(o.status);
  // accepted, but nobody has said yet how it will be paid
  const payOpen = o => o.orderType === 'delivery' && o.status === 'pending' && !o.dPay && !o.dStage;
  const openOnes = list => list.filter(o => isDelivery(o) && eff(o) !== 'delivered');

  // WhatsApp texts use only "basic" symbols (✅ ⏱ ♨ ➤ ✔ ☎ ❤ ☺): 4-byte emoji like 🛵 📦 😋 turn into "?" when
  // the link is opened from WhatsApp on a computer, so they are avoided here on purpose.
  function msg(o, stage, eta) {
    const name = (o.customerName || '').trim().split(' ')[0] || 'there';
    const items = (o.items || []).map(i => `${i.qty} x ${i.name}`).join('\n');
    const by = o.etaAt ? tm(o.etaAt) : '';
    const paid = o.status === 'completed' ? 'Payment received ✅' : o.dPay === 'cod' ? `Cash on delivery: ₹${o.total}` : `Amount to pay: ₹${o.total}`;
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

  // ── How far is the customer? Staff look at this BEFORE accepting. Same sum as the customer app (straight line). ──
  const SHOPS = [{ id: 'pos-majherhati', name: 'Nimta', at: [22.66259288943178, 88.40855189654023] }, { id: 'jt-s-pos', name: 'Birati', at: [22.66258, 88.43201] }];
  function here() {
    const q = S(), at = (typeof q.outletLat === 'number' && typeof q.outletLng === 'number') ? [q.outletLat, q.outletLng] : (typeof OUTLET_SHOP_LAT !== 'undefined' ? [OUTLET_SHOP_LAT, OUTLET_SHOP_LNG] : null);
    let pid = ''; try { pid = window.db.app.options.projectId; } catch (e) { }
    const me = SHOPS.find(x => x.id === pid) || (at && SHOPS.slice().sort((a, b) => km(a.at, at) - km(b.at, at))[0]) || SHOPS[0];
    return { name: me.name, at: at || me.at, other: SHOPS.find(x => x !== me) };
  }
  function km(a, b) { const t = x => x * Math.PI / 180, h = Math.sin(t(b[0] - a[0]) / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(t(b[1] - a[1]) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); }
  const good = l => l && typeof l.lat === 'number' && typeof l.lng === 'number';
  // the pin on the order; if it is missing, the pin this customer saved last (read once)
  function pinOf(o) {
    if (good(o.deliveryLoc)) return o.deliveryLoc;
    const ph = String(o.phone || ''); if (o.orderSource !== 'customer' || !ph) return null;
    if (ph in D.pins) return D.pins[ph];
    D.pins[ph] = null;
    (async () => { try { const { doc, getDoc } = window.firebaseModules, c = await getDoc(doc(window.db, 'customers', ph)), l = c.exists() && c.data().lastDeliveryLoc; if (good(l)) { D.pins[ph] = l; redraw(); } } catch (e) { } })();
    return null;
  }
  // A customer who edited his request may have moved the pin: it waits on his record, marked with the order (index.html, updateCustomerOrder)
  async function movedPins() {
    const L = D.orders.filter(o => o.status === 'requested' && o.orderType === 'delivery' && o.orderSource === 'customer' && o.phone); if (!L.length || !window.db) return; const { doc, getDoc, updateDoc } = window.firebaseModules;
    for (const o of L) try { const c = await getDoc(doc(window.db, 'customers', String(o.phone))), l = c.exists() && c.data().lastDeliveryLoc; if (!good(l) || l.of !== o.id || (o.locSharedAt || 0) > (l.at || 0)) continue; const q = o.deliveryLoc || {}; if (q.lat === l.lat && q.lng === l.lng && (q.house || '') === (l.house || '')) continue; const { of, at, ...pin } = l; await updateDoc(doc(window.db, 'orders', o.id), { deliveryLoc: pin }); } catch (e) { }
  }
  function redraw() {
    renderAll(); R.sig = ''; checkReminders();
    if (typeof renderIncoming === 'function' && typeof STATE !== 'undefined' && STATE.role === 'staff') renderIncoming((STATE.orders || []).filter(o => o.status === 'requested'));
  }
  function far(o) {
    const l = pinOf(o); if (!l) return null;
    const h = here(), to = [l.lat, l.lng], d = km(h.at, to), d2 = km(h.other.at, to);
    return { l, d, d2, name: h.name, other: h.other.name, out: d > D.radius, nearOther: d2 < d - .3, route: `https://www.google.com/maps/dir/?api=1&origin=${h.at[0]},${h.at[1]}&destination=${l.lat},${l.lng}` };
  }
  // ── Hold & ask for location: the customer sends the current location in the WhatsApp chat, staff look at it and accept ──
  // locAskedAt = asked (the request is on hold), locSharedAt = staff put the right location on the order
  const gotLoc = o => !!(o.locAskedAt && o.locSharedAt > o.locAskedAt), onHold = o => o.status === 'requested' && !!o.locAskedAt && !gotLoc(o);
  async function askLoc(o) {
    const name = (o.customerName || '').trim().split(' ')[0] || 'there', f = far(o), wait = o.status === 'requested';
openWA(o.phone, `➤ *Current location needed* — ${store()}\n\nHi ${name}, আপনার ₹${o.total} টাকার অর্ডারটা আমরা পেয়েছি, ধন্যবাদ।\n${f && f.out ? `আপনার লোকেশনটা ঠিকমতো আসেনি, আউটলেট থেকে ${f.d.toFixed(1)} km দূরে দেখাচ্ছে।` : 'ডেলিভারির জন্য আপনার সঠিক লোকেশনটা দরকার।'}\n\n*দয়া করে এই চ্যাটেই আপনার current location পাঠান:*\nAttach > Location > Send your current location\n(live location নয়)\n\n${wait ? 'লোকেশনটা দেখে নিয়েই আমরা অর্ডারটা কনফার্ম করব।' : 'ডেলিভারির লোক এই লোকেশনেই যাবেন।'}\n\nPlease share your *current location* here on WhatsApp${wait ? '. We will confirm your order right after checking it.' : ' for the delivery.'}`);
    snooze(o.id + ':req', 60000); R.sig = ''; if (wait && typeof stopDeliveryAlarm === 'function') stopDeliveryAlarm();
    try { const { doc, updateDoc } = window.firebaseModules, at = Date.now(); await updateDoc(doc(window.db, 'orders', o.id), { locAskedAt: at }); o.locAskedAt = at; } catch (e) { }
    if (window.showToast) showToast(wait ? '⏸ On hold. Check the location in WhatsApp, then come back and Accept' : 'Location asked on WhatsApp'); redraw();
  }
  // a location that came in the chat: "22.66, 88.41", 22°39'14"N 88°24'50"E, or a Google Maps link. In a long link the pin (!3d…!4d…) comes first:
  // the numbers after @ are only the middle of the screen and can be some hundred metres off.
  function readPin(t) {
    t = String(t || '').trim(); try { t = decodeURIComponent(t); } catch (e) { }
    const d = t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.]+)["″]\s*N[\s,+]*(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]\s*E/), n = '(-?\\d{1,3}\\.\\d+)';
    const m = t.match(new RegExp('!3d' + n + '!4d' + n)) || t.match(new RegExp('[?&](?:q|query|ll|destination|daddr)=(?:loc:)?' + n + '[, +]+' + n)) || (d && [0, +d[1] + d[2] / 60 + d[3] / 3600, +d[4] + d[5] / 60 + d[6] / 3600]) || t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || t.match(/(-?\d{1,2}\.\d{3,})[,\s+]+(-?\d{1,3}\.\d{3,})/);
    return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? [+m[1], +m[2]] : null;
  }
  // The Share button in Maps gives a short link without numbers. A page may not follow it, so our own small address does (JT-Short-Link/functions/loc.js).
  const LINK = /goo\.gl\/|google\.[a-z.]+\/maps|maps\.google\./i;
  async function openLink(t) {
    const a = new AbortController(), w = setTimeout(() => a.abort(), 15000);
    try { const j = await (await fetch('https://juicetherapy.pages.dev/loc', { method: 'POST', body: t, signal: a.signal })).json(); return j.ok && typeof j.lat === 'number' && typeof j.lng === 'number' ? [j.lat, j.lng] : null; } finally { clearTimeout(w); }
  }
  function typeLoc(o, accept) {   // accept: called from the Accept button of an order on hold
    css(); const m = document.createElement('div'); m.className = 'jtd-m';
    m.innerHTML = `<div class="in"><h3>${accept ? '✅ Accept · right location?' : '✏️ Enter the location'}</h3><p>${esc(o.customerName || o.phone)} · ₹${o.total}<br>${accept ? 'Paste the location he sent on WhatsApp, so the delivery boy\'s map is right too. Or accept without it and forward the location to the delivery group.' : 'Paste the Google Maps link (the Share link too), or the numbers (22.66, 88.41).'}</p><input class="pl" placeholder="Maps link or lat, lng"><input class="ho" placeholder="House, flat, landmark" value="${esc((o.deliveryLoc || {}).house || '')}"><p class="res" style="font-weight:800;min-height:1.2em"></p><div class="row"><button class="x" style="background:#24405f;color:#fff">Cancel</button>${accept ? '<button class="as" style="background:#ffd166;color:#2a1a00">Accept without it</button>' : ''}<button class="ok" disabled style="background:#00e5a0;color:#062014">${accept ? 'Save & accept' : 'Save'}</button></div></div>`;
    document.body.appendChild(m); const inp = m.querySelector('.pl'), res = m.querySelector('.res'), ok = m.querySelector('.ok'); let P = null;
    let turn = 0;
    const show = (p, bad) => { P = p; ok.disabled = !P; const h = here(); res.style.color = P ? (km(h.at, P) > D.radius ? '#ff8fa3' : '#00e5a0') : '#ffd166'; res.textContent = P ? `${km(h.at, P).toFixed(1)} km from ${h.name} outlet` : bad || ''; };
    inp.oninput = async () => {
      const t = inp.value.trim(), n = ++turn, p = readPin(t); if (p || !t || !LINK.test(t)) return show(p, t && 'No location found in this text');
      show(null, 'Reading the link…'); await new Promise(r => setTimeout(r, 250)); if (n !== turn) return; let q = null, off = false; try { q = await openLink(t); } catch (e) { off = true; }
      if (n === turn && m.isConnected) show(q, off ? 'No answer. Check the internet and paste the link again.' : 'This link has no exact place in it. Ask for the current location again.');
    };
    m.querySelector('.x').onclick = () => m.remove(); m.onclick = e => { if (e.target === m) m.remove(); }; if (accept) m.querySelector('.as').onclick = () => { m.remove(); accept(); };
    ok.onclick = async () => { ok.disabled = true; try { const { doc, updateDoc } = window.firebaseModules, u = { deliveryLoc: { lat: +P[0].toFixed(6), lng: +P[1].toFixed(6), addr: (o.deliveryLoc && o.deliveryLoc.lat === P[0] && o.deliveryLoc.addr) || '', house: m.querySelector('.ho').value.trim() }, locSharedAt: Date.now(), locAskedAt: o.locAskedAt || Date.now() - 1 }; await updateDoc(doc(window.db, 'orders', o.id), u); Object.assign(o, u); m.remove(); redraw(); if (accept) accept(); } catch (e) { ok.disabled = false; res.textContent = 'Could not save: ' + e.message; } };
    setTimeout(() => inp.focus(), 60);
  }
  // said once more when staff press Accept
  function risk(o) {
    if (o.orderType !== 'delivery') return ''; const f = far(o);
    return !f ? 'This order has no location.\nUse "Hold & ask for location" to ask on WhatsApp.' : f.out ? `This customer is ${f.d.toFixed(1)} km away, outside the ${D.radius} km delivery area.\nUse "Hold & ask for location" if the location looks wrong.` : '';
  }
  const locBtns = (o, big) => `<div class="lb"><button class="${big ? 'hot' : ''}" data-jtdloc="ask" data-id="${o.id}">${o.status === 'requested' ? (o.locAskedAt ? '📍 Ask for location again' : '⏸ Hold & ask for location') : (o.locAskedAt ? '📍 Ask for location again' : '📍 Ask for location')}</button><button data-jtdloc="type" data-id="${o.id}">✏️ Enter</button></div>`;
  const locNote = o => gotLoc(o) ? `<div class="ln ok">✅ Location corrected ${tm(o.locSharedAt)}</div>` : o.locAskedAt ? `<div class="ln">${o.status === 'requested' ? '⏸ ON HOLD · ' : ''}location asked ${tm(o.locAskedAt)}, check WhatsApp, then Accept</div>` : '';

  function where(o) {
    css(); const f = far(o);
    if (!f) return '<div class="jtw no"><b>📍 No location sent</b><span>Ask the customer for it before accepting.</span>' + locNote(o) + locBtns(o, true) + '</div>';
    return `<div class="jtw ${f.out ? 'out' : ''}">${locNote(o)}<div class="k"><b>${f.d.toFixed(1)} km</b><span>from ${esc(f.name)} outlet<br>${f.out ? `⚠ outside the ${D.radius} km delivery area` : `✅ inside the ${D.radius} km delivery area`}</span></div>
      <div class="o ${f.nearOther ? 'near' : ''}">${f.d2.toFixed(1)} km from ${esc(f.other)} outlet${f.nearOther ? ' (nearer)' : ''}</div>
      <div class="ad">📍 ${f.l.house ? esc(f.l.house) + ', ' : ''}${esc(f.l.addr || 'Pinned on the map')}</div>
      <a href="${f.route}" target="_blank" rel="noopener" onclick="event.stopPropagation()">🧭 See the road route in Maps</a><small>km here is a straight line; the road is a little longer</small>${locBtns(o, f.out)}</div>`;
  }

  // ── Payment choices for a delivery order: send the QR, take it as paid, or cash on delivery ──
  // The billing itself is the POS's own (openPaymentModal / updateOrderStatus); these are only the buttons for it.
  const unpaid = o => o.status === 'pending';
  async function sendQR(o) {   // the order stays where it is; only the picture goes out
    if (typeof sendDeliveryQR !== 'function') return;
    sendDeliveryQR(String(o.phone || '').replace(/\D/g, '').slice(-10), o.total, (o.customerName || '').trim());
    snooze(o.id + ':pay', 3 * 60000); R.sig = '';   // time to pay; then the popup asks again
    try { const { doc, updateDoc } = window.firebaseModules; await updateDoc(doc(window.db, 'orders', o.id), { qrSentAt: Date.now() }); o.qrSentAt = Date.now(); } catch (e) { }
    renderAll();
  }
  function payAct(id, what) {
    const o = D.orders.find(x => x.id === id); if (!o) return;
    if (what === 'qr') return sendQR(o);
    if (what === 'paid') { snooze(id + ':pay', 2 * 60000); R.sig = ''; checkReminders(); return typeof openPaymentModal === 'function' && openPaymentModal(o.id, o.total, o.phone); }
    if (what === 'cod') return askEta(o);
    if (what === 'cash') return typeof takeDeliveryCash === 'function' && typeof STATE !== 'undefined' && STATE.role === 'staff' ? takeDeliveryCash(o.id) : openPaymentModal(o.id, o.total, o.phone);
    if (what === 'no' && typeof deletePendingOrder === 'function') return deletePendingOrder(o.id);   // asks first, gives the stock back
  }

  async function save(o, stage, extra) {
    const { doc, updateDoc } = window.firebaseModules;
    const at = Object.assign({}, o.dStageAt || {}, { [stage]: Date.now() });
    const upd = Object.assign({ dStage: stage, dStageAt: at, dTracked: true }, extra || {});
    if (stage === 'delivered' && !o.deliveredAt) upd.deliveredAt = at.delivered;
    if ((stage === 'out' || stage === 'delivered') && !o.riderPhone) { const b = boysHere(); if (b.length === 1) Object.assign(upd, { riderPhone: b[0].phone, riderName: b[0].name, pickedAt: at.out || at[stage] }); }   // only one delivery boy: it is his, and shows on his phone and in his history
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
    m.innerHTML = `<div class="in"><h3>✅ Confirm delivery</h3><p>${esc(o.customerName || o.phone)} · ₹${o.total} · <b style="color:${o.status === 'completed' ? '#00e5a0' : '#ffd166'}">${o.status === 'completed' ? 'PAID' : 'CASH ON DELIVERY'}</b><br>How long will the delivery take?</p>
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
        await save(o, 'confirmed', { etaMin: eta, etaAt: Date.now() + eta * 60000, dMsg: Object.assign({}, o.dMsg, { confirmed: Date.now() }), ...(o.status === 'pending' ? { dPay: 'cod' } : {}) });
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
    const f = far(o), loc = f ? `<div class="jtd-loc">📍 <b>${f.d.toFixed(1)} km</b> from ${esc(f.name)} · <a href="${f.route}" target="_blank" rel="noopener">Route in Maps</a>${f.l.house ? ' · ' + esc(f.l.house) : ''}${f.l.addr ? ', ' + esc(f.l.addr) : ''}</div>`
      : `<div class="jtd-loc" style="color:#9fb0c8">${o.orderSource === 'customer' ? '📍 No location sent' : '📍 Phone order, no location yet'}${o.locAskedAt && !gotLoc(o) ? ` · asked ${tm(o.locAskedAt)}` : ''}</div>`;
    const rider = o.riderName ? `<div class="jtd-loc" style="color:#ffd166">🛵 ${st === 'delivered' ? 'Delivered' : 'Picked up'} by ${esc(o.riderName)}${o.pickedAt ? ' · ' + tm(o.pickedAt) : ''}${o.deliveredAt ? ' → ' + tm(o.deliveredAt) : ''}${['out', 'delivered'].includes(st) ? ` · <small>${(o.dStageBy || {})[st] === 'rider' ? `✓ pressed on his phone${o.dNear && o.dNear[st] != null ? `, ${o.dNear[st]} m from ${st === 'out' ? 'the outlet' : 'the customer'}` : ''}` : 'marked at the outlet'}</small>` : ''}</div>` : '';
    const eta = (o.etaAt && k >= 0 && k < 3) ? `<div class="jtd-eta">⏱ ${o.etaMin} min · due by ${tm(o.etaAt)}${Date.now() > o.etaAt ? ' · LATE' : ''}</div>` : '';
    const steps = `<div class="jtd-st">${STAGES.map((s, i) => `<span class="${i <= k ? 'on' : ''}">${s[1]} ${s[2] === 'Confirm' ? 'Confirmed' : s[2]}</span>`).join('')}</div>`;
    const btns = [], ask = payOpen(o), back = st === 'delivered' && o.status === 'pending' && o.codCollected, B = (w, t, c) => `<button class="${c || ''}" data-jtdpay="${w}" data-id="${o.id}">${t}</button>`;
    if (ask) btns.push(B('qr', o.qrSentAt ? '📤 Send QR again' : '📤 Send QR', 'wa'), B('paid', '✅ Paid', 'paid'), B('cod', '💵 COD', 'cod'), B('no', '✖ Cancel order', 'no'));
    else if (next) btns.push(`<button class="next" data-jtd="${o.id}" data-st="${next[0]}">${next[1]} ${next[0] === 'confirmed' ? 'Confirm & set delivery time' : 'Mark ' + next[2]}</button>`);
    if (st === 'preparing' && !o.dStage) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Set delivery time</button>`);
    if (byKot) btns.push(`<button class="wa" data-jtd="${o.id}" data-st="preparing">💬 Send "Preparing" WhatsApp</button>`);
    else if (k >= 0) btns.push(`<button class="wa" data-jtdwa="${o.id}">💬 Resend WhatsApp</button>`);
    if (k === 0) btns.push(`<button data-jtd="${o.id}" data-st="confirmed">⏱ Change time</button>`);
    if (back) btns.push(`<button class="next" data-jtdpay="cash" data-id="${o.id}">💵 Cash received ₹${o.total} · finish bill</button>`);
    else if (o.status === 'pending' && !ask) btns.push(B('qr', o.qrSentAt ? '📤 Send QR again' : '📤 Send QR', 'wa'), B('paid', '✅ Take payment', 'paid'));   // COD order: he may still pay by QR
    if ((!f || f.out || (o.locAskedAt && !gotLoc(o))) && st !== 'delivered' && !o.riderPhone) btns.push(locBtns(o, !f || f.out));
    if (!ask && st !== 'delivered' && !o.riderPhone) btns.push(`<button class="grp" data-jtdgrp="${o.id}">📤 Send delivery details${o.dGroupSentAt ? ' ✓' : ''}</button>`);
    return `<div class="jtd-card ${st === 'delivered' ? 'done' : ''}"><div class="jtd-h"><div><b>🛵 ${esc(o.customerName || o.phone)}</b><small>${esc(o.phone)} · ${when} · ${o.status === 'completed' ? 'PAID' : (o.status === 'pending' ? (ask ? 'ACCEPTED · choose payment' : back ? 'DELIVERED · cash with ' + esc(o.riderName || 'delivery boy') : 'COD CONFIRMED · cash pending') : (o.status || '').toUpperCase())}${o.qrSentAt && unpaid(o) ? ' · QR sent ' + tm(o.qrSentAt) : ''}${kotTag}</small></div><div class="jtd-amt">₹${o.total}</div></div>
      <div class="jtd-items">${(o.items || []).map(i => `${i.qty}× ${esc(i.name)}`).join(', ')}</div>${loc}${rider}${steps}${eta}<div class="jtd-b">${btns.join('')}</div></div>`;
  }

  // ── what the delivery boys pressed on their phones, and where they are (cv2/track.js) ──
  function take(p, rec, name) { (D.mr = D.mr || {})[p] = [rec, name]; JTTrack.settle(window.db, p, { name, ...rec }, id => D.orders.find(o => o.id === id)); }
  function mail() {
    const T = window.JTTrack; if (!T || !window.db) return; D.mw = D.mw || {}; const nm = {}; boysHere().forEach(r => { nm[r.phone] = r.name; }); D.orders.forEach(o => { if (o.riderPhone && o.dStage === 'out') nm[o.riderPhone] = nm[o.riderPhone] || o.riderName; });
    for (const p in D.mw) if (!(p in nm)) { D.mw[p](); delete D.mw[p]; }
    for (const p in nm) if (!D.mw[p]) { D.mw[p] = () => { }; D.mw[p] = T.watch(window.db, p, rec => { take(p, rec, nm[p]); drawMaps(); }); }
    if (!D.mt) { D.mt = setInterval(() => { for (const p in D.mr || {}) take(p, ...D.mr[p]); drawMaps(); }, 20000);   // again now and then, so that no press is ever lost
    setInterval(movedPins, 45000); }
    const rq = D.orders.filter(o => o.status === 'requested').map(o => o.id + o.total + (o.items || []).map(i => i.id + i.qty)).join(); if (rq !== D.rq) { D.rq = rq; if (rq) movedPins(); }
  }
  function drawMaps() {
    const T = window.JTTrack; if (!T) return; const L = D.orders.filter(o => isDelivery(o) && o.dStage === 'out' && o.riderPhone), boys = {}; L.forEach(o => { (boys[o.riderPhone] = boys[o.riderPhone] || { phone: o.riderPhone, name: o.riderName || '', pos: T.posOf(o.riderPhone), o: [] }).o.push(o); });
    const q = S(), at = typeof q.outletLat === 'number' && typeof q.outletLng === 'number' ? [q.outletLat, q.outletLng] : typeof OUTLET_SHOP_LAT === 'number' ? [OUTLET_SHOP_LAT, OUTLET_SHOP_LNG] : null, pin = o => o.deliveryLoc && typeof o.deliveryLoc.lat === 'number' ? o.deliveryLoc : null, first = o => esc(String(o.customerName || o.phone).split(' ')[0]);
    const text = Object.values(boys).map(b => `<div><b>🛵 ${esc(b.name || b.phone)}</b> ${b.o.map(o => { const h = pin(o); return `→ ${first(o)}${b.pos && h ? (d => ` <b>${T.far(d)}</b>${Date.now() - b.pos.at < T.OLD ? `, ${T.mins(d, b.pos)} min` : ''}`)(T.km([b.pos.lat, b.pos.lng], [h.lat, h.lng])) : ''}`; }).join(', ')}<small class="${b.pos && Date.now() - b.pos.at > T.OLD ? 'late' : ''}">${!b.pos ? 'No live location: the delivery app is not open on his phone, or location is off' : Date.now() - b.pos.at > T.OLD ? `Last seen ${T.ago(b.pos.at)}` : `Live · updated ${T.ago(b.pos.at)}`}</small></div>`).join('');
    D.boxes.forEach(id => { const place = document.querySelector(`#${id} [data-lmap]`); if (!place) return T.drop('o-' + id); T.show(place, 'o-' + id, { shop: at ? { at, name: store() } : null, homes: L.filter(pin).map(o => ({ at: [pin(o).lat, pin(o).lng], name: o.customerName || o.phone })), boys: Object.values(boys), text }); });
  }
  function renderBox(box) {
    const open = openOnes(D.orders), done = D.orders.filter(o => isDelivery(o) && eff(o) === 'delivered');
    box.innerHTML = (open.some(o => o.dStage === 'out' && o.riderPhone) ? '<div data-lmap></div>' : '') + (open.length ? open.map(card).join('') : '<div class="jtd-empty">No delivery orders waiting right now 🛵</div>') +
      (done.length ? `<div style="margin:16px 0 8px;color:#9fb0c8;font-weight:700;font-size:.8rem">Delivered today (${done.length})</div>` + done.map(card).join('') : '');
  }
  function renderAll() {
    D.boxes.forEach(id => { const b = document.getElementById(id); if (b) renderBox(b); });
    const n = openOnes(D.orders).length;
    ['jtdBadgePos', 'jtdBadgeAdm'].forEach(id => { const el = document.getElementById(id); if (el) { el.textContent = n; el.style.display = n ? '' : 'none'; } });
    renderRiders(); checkReminders(); mail(); drawMaps();
  }


  // ── Delivery boys (admin adds name + phone; they log in from the customer screen with that phone) ──
  function watchRiders() {
    if (D.ridersUnsub || !window.firebaseModules) return;
    const { doc, onSnapshot } = window.firebaseModules;
    D.ridersUnsub = onSnapshot(doc(window.db, 'settings', 'riders'), s => { D.riders = (s.exists() && s.data().list) || []; renderRiders(); checkReminders(); mail(); }, () => { });
    const both = async () => { if (!window.JTRider || !JTRider.otherBoys) return; const q = await JTRider.otherBoys(); D.boys2 = q.list; D.boys2At = q.name; renderRiders(); checkReminders(); mail(); };   // the two outlets share their delivery boys
    both(); setInterval(both, 10 * 60000);
    onSnapshot(doc(window.db, 'settings', 'customerApp'), s => { const v = s.exists() && Number(s.data().deliveryRadiusKm); D.radius = v > 0 ? v : 5; }, () => { });   // the same area the customer app allows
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
      if (o.status === 'requested') {   // still in the Incoming tab, dine-in or delivery
        const d = o.orderType === 'delivery';
        if (d && onHold(o)) {   // quiet while the customer is finding the location; a nudge after 5 minutes
          if (now - o.locAskedAt > 5 * 60000) out.push({ id: o.id + ':hold', o, kind: 'hold', icon: '⏸', title: `On hold since ${tm(o.locAskedAt)}: location seen on WhatsApp?`, act: '✅ Accept', see: role === 'staff', sub: who + ' · ' + ago(placed) });
          continue;
        }
        if (d && gotLoc(o)) { out.push({ id: o.id + ':gotloc', o, kind: 'req', icon: '📍', title: 'Location corrected. Accept?', act: '✅ Accept', see: role === 'staff', sub: who + ' · sent ' + ago(o.locSharedAt), urgent: true, far: far(o) }); continue; }
        out.push({ id: o.id + ':req', o, kind: 'req', icon: d ? '🛵' : '🍽️', title: d ? 'New delivery request' : 'New dine-in / takeaway request', act: '✅ Accept', see: role === 'staff', sub: who + ' · ' + ago(placed), urgent: d, far: d ? far(o) : undefined });
        continue;
      }
      if (o.orderType === 'delivery') {
        const st = eff(o);
        const T = (kind, icon, title, act, extra) => out.push(Object.assign({ id: o.id + ':' + kind, o, kind, icon, title, act, sub: who + ' · ' + ago(placed) }, extra || {}));
        if (gotLoc(o) && !o.riderPhone && st !== 'delivered' && now - o.locSharedAt < 10 * 60000 && !(o.dStageAt && o.dStageAt.confirmed > o.locSharedAt)) T('newloc', '📍', 'Location corrected', '', { far: far(o) });
        if (payOpen(o)) T('pay', '💰', o.qrSentAt ? `QR sent ${tm(o.qrSentAt)} — payment received?` : 'Accepted — how will they pay?', '', { pay: true });
        else if (!o.dStage) { if (now - placed > 60000) T('confirm', '⏱', 'Delivery time not sent to the customer', 'Confirm & set time'); }
        else {
          if (st === 'delivered' && o.status === 'pending' && o.codCollected) T('cash', '📦', `Delivered by ${o.riderName || 'the delivery boy'} — ₹${o.total} cash with him`, '💵 Cash received');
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
    const sig = list.map(t => t.id + t.title + t.sub + (t.far ? t.far.d.toFixed(2) : '')).join('|');
    if (sig !== R.sig) {
      R.sig = sig;
      box.innerHTML = list.slice(0, 3).map((t, i) => `<div class="jtd-pop ${t.urgent ? 'urgent' : ''}"><div class="i">${t.icon}</div><div class="t"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small>${t.far === undefined ? '' : t.far ? `<a class="km ${t.far.out ? 'out' : ''}" href="${t.far.route}" target="_blank" rel="noopener">📍 ${t.far.d.toFixed(1)} km from ${esc(t.far.name)} outlet<i>${t.far.out ? `Outside the ${D.radius} km area · ` : ''}${t.far.d2.toFixed(1)} km from ${esc(t.far.other)}${t.far.nearOther ? ' (nearer)' : ''} · tap for the route</i></a>` : '<span class="km no">📍 No location sent<i>Ask the customer before accepting</i></span>'}
        <div class="a ${t.pay ? 'p3' : ''}">${t.pay ? `<button class="qr" data-jtdpay="qr" data-id="${t.o.id}">📤 Send QR</button><button class="pd" data-jtdpay="paid" data-id="${t.o.id}">✅ Paid</button><button class="cd" data-jtdpay="cod" data-id="${t.o.id}">💵 COD</button>` : ''}${t.act ? `<button class="do" data-jtdpdo="${i}">${esc(t.act)}</button>` : ''}${t.see ? `<button class="ok" data-jtdsee>👀 See order</button>` : ''}<button class="ok" data-jtdpok="${i}">OK, করছি</button></div></div></div>`).join('') +
        (list.length > 3 ? `<div class="jtd-more">+${list.length - 3} more pending</div>` : '');
      R.list = list;
    }
    box.style.display = list.length ? 'flex' : 'none';
    const fresh = list.some(t => !R.shown.has(t.id)); list.forEach(t => R.shown.add(t.id));
    if (list.length && (fresh || Date.now() - R.lastChime > 45000)) chime();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-jtdpdo],[data-jtdpok],[data-jtdsee]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.jtdsee != null) return typeof switchOutletTab === 'function' && switchOutletTab('incoming');
    const t = (R.list || [])[+(b.dataset.jtdpdo || b.dataset.jtdpok)]; if (!t) return;
    if (b.dataset.jtdpok != null) { snooze(t.id, 5 * 60000); R.sig = ''; return checkReminders(); }
    snooze(t.id, 90000); R.sig = ''; checkReminders();
    const o = D.orders.find(x => x.id === t.o.id) || t.o;
    if (t.kind === 'req') return typeof acceptRequest === 'function' && acceptRequest(o.id);
    if (t.kind === 'hold') return typeof acceptRequest === 'function' && acceptRequest(o.id);
    if (t.kind === 'cash') return payAct(o.id, 'cash');
    if (t.kind === 'confirm') return askEta(o);
    if (t.stage) { /* kind is 'msg:<stage>' */ openWA(o.phone, msg(o, t.stage, o.etaMin)); return markMsg(o, t.stage); }
    if (t.kind === 'group') return sendGroup(o);
    if (t.kind === 'ready') return go(o.id, 'out');
    if (t.kind === 'bill' && typeof sendBillFromHistory === 'function') return sendBillFromHistory(o.phone, o.id, 'whatsapp');
  });
  setInterval(() => { if (D.orders.length) checkReminders(); }, 15000);

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-jtd],[data-jtdwa],[data-jtdgrp],[data-jtdpay],[data-jtdloc]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.jtdloc) { const o = D.orders.find(x => x.id === b.dataset.id); return o && (b.dataset.jtdloc === 'ask' ? askLoc(o) : typeLoc(o)); }
    if (b.dataset.jtdpay) return payAct(b.dataset.id, b.dataset.jtdpay);
    if (b.dataset.jtdgrp) { const o = D.orders.find(x => x.id === b.dataset.jtdgrp); if (o) sendGroup(o); return; }
    if (b.dataset.jtd) return go(b.dataset.jtd, b.dataset.st);
    const o = D.orders.find(x => x.id === b.dataset.jtdwa); if (o) { openWA(o.phone, msg(o, eff(o), o.etaMin)); markMsg(o, eff(o)); }
  });

  window.JTDelivery = {
    where, risk, onHold, typeLoc,   // distance box on the POS Incoming card, the warning on Accept, orders waiting for a location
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
  if (typeof STATE !== 'undefined' && STATE.role === 'staff' && Array.isArray(STATE.orders)) { window.JTDelivery.feed(STATE.orders, 'deliveryTrackerList'); if (typeof renderIncoming === 'function') renderIncoming(STATE.orders.filter(o => o.status === 'requested')); }
})();
