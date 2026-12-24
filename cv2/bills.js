/* Juice Therapy — correcting a bill after it is done (outlet POS, ✅ Completed tab).
     Change payment → paymentMode + cashAmount / onlineAmount move together, so the cash box, dashboard and audit follow.
                      Every change is kept on the order: payLog [{from, to, by, at, dc}] (dc = change in cash).
     Void           → status 'cancelled' + voided: true. Everything that counts money looks only at 'completed', and the
                      kitchen, delivery and customer apps already drop 'cancelled', so a void order leaves all of them at once.
                      Bonus points are put right and the ingredients go back, except when the food was really made.
   Admin sees void orders with who / when / why, and only Admin can delete them for good.
   Also here: the look of the two choices that are never made beforehand, order type and payment (.jt-pick / .jt-ask).
   Saved audits and cash counts are snapshots, so they are brought up to date here too: auditNow(), cashFix(). */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tm = ms => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const amt = o => (o.finalPaid !== undefined ? o.finalPaid : o.total) || 0;
  const NAME = { Cash: '💵 Cash', Online: '📱 Online', Partial: '💳 Both' };
  const mode = o => NAME[o.paymentMode] ? o.paymentMode : 'Cash';
  const modeText = o => mode(o) === 'Partial' ? `💵 ₹${o.cashAmount || 0} + 📱 ₹${o.onlineAmount || 0}` : NAME[mode(o)];
  // [id, label, do the ingredients go back?]
  const WHY = [['Wrong order entered', true], ['Billed twice', true], ['Customer cancelled, food not made', true], ['Food was made but not sold', false]];
  const B = { day: 'today', today: [], yday: [], busy: false };
  const staff = () => (typeof getActiveStaff === 'function' && getActiveStaff()) || '';
  const toast = (m, t) => showToast(m, t);
  const plain = e => /offline|unavailable|network|failed to get document/i.test((e && (e.message || e.code)) || '') ? 'No internet. Nothing was changed, try again.' : ((e && e.message) || String(e));

  function css() {
    if ($('#jtbCss')) return; const st = document.createElement('style'); st.id = 'jtbCss';
    st.textContent = `
.order-card.void{opacity:.6;filter:grayscale(1);border-style:dashed}
#adminOrdersList .order-card.void{opacity:1;filter:none;color:var(--text-muted);background:transparent}
.order-card.void .vamt{text-decoration:line-through}
.jtb-tag{display:inline-block;background:#8a94a3;color:#10151d;padding:1px 8px;border-radius:4px;font-size:.68rem;font-weight:800;letter-spacing:.5px}
.jtb-note{margin-top:8px;padding:7px 10px;border-radius:8px;background:rgba(138,148,163,.18);font-size:.78rem;line-height:1.45}
.jtb-log{margin-top:6px;font-size:.74rem;color:var(--warning);line-height:1.45}
.jtb-row{display:flex;gap:8px;margin-top:10px}
.jtb-row button{min-height:44px;border-radius:9px;font:inherit;font-size:.82rem;font-weight:700;cursor:pointer;color:var(--text);background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.2)}
.jtb-row .pay{flex:1;display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left;padding:0 12px}.jtb-row .pay u{text-decoration:none;color:var(--primary)}
.jtb-row .vd{flex:none;padding:0 16px;color:var(--danger);border-color:var(--danger);background:transparent}
.jtb-day{display:flex;gap:8px;margin-bottom:12px}
.jtb-day button{flex:1;min-height:42px;border-radius:9px;border:1px solid rgba(255,255,255,.2);background:transparent;color:var(--text);font:inherit;font-weight:700;font-size:.85rem;cursor:pointer}
.jtb-day button.on{background:var(--primary);color:var(--bg);border-color:var(--primary)}
.jt-pick button{min-height:46px}
.jt-pick.jt-ask button{border:2px dashed var(--warning)}
.jt-shake{animation:jtShake .4s}@keyframes jtShake{25%{transform:translateX(-7px)}50%{transform:translateX(7px)}75%{transform:translateX(-4px)}}@media(prefers-reduced-motion:reduce){.jt-shake{animation:none}}
.jtb-ov{position:fixed;inset:0;z-index:600;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:16px}
.jtb-box{width:100%;max-width:400px;max-height:90vh;overflow:auto;background:var(--surface);color:var(--text);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:18px}
.jtb-box h3{margin:0 0 2px;font-size:1.1rem}.jtb-box .who{color:var(--text-muted);font-size:.85rem;margin:0 0 14px}
.jtb-pick{display:grid;gap:8px}.jtb-pick.m3{grid-template-columns:repeat(3,1fr)}
.jtb-pick button{min-height:48px;border-radius:10px;border:2px solid rgba(255,255,255,.18);background:transparent;color:var(--text);font:inherit;font-weight:700;font-size:.88rem;cursor:pointer;padding:6px 10px}
.jtb-pick:not(.m3) button{text-align:left;padding:6px 14px}
.jtb-pick button.on{border-color:var(--primary);background:rgba(255,255,255,.1)}
.jtb-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.jtb-two label{font-size:.78rem;color:var(--text-muted)}.jtb-two input{margin:4px 0 0;text-align:right}
.jtb-say{margin:14px 0 0;font-size:.88rem;line-height:1.5;min-height:1.5em}
.jtb-end{display:flex;gap:8px;margin-top:16px}.jtb-end button{flex:1;min-height:48px;border:0;border-radius:10px;font:inherit;font-weight:800;font-size:.92rem;cursor:pointer}
.jtb-end .no{background:rgba(255,255,255,.12);color:var(--text)}.jtb-end .yes{background:var(--success);color:#06170f}.jtb-end .yes.red{background:var(--danger);color:#fff}.jtb-end button:disabled{opacity:.4;cursor:default}`;
    document.head.appendChild(st);
  }

  // ── what the lists show ──
  const tag = o => o.voided ? '<span class="jtb-tag">🚫 VOID</span>' : '';
  const note = o => o.voided ? `<div class="jtb-note">🚫 Void${o.voidedBy ? ' by <b>' + esc(o.voidedBy) + '</b>' : ''}${o.voidedAt ? ' · ' + tm(o.voidedAt) : ''}${o.voidReason ? '<br>' + esc(o.voidReason) : ''}</div>` : '';
  const log = o => { const L = (o.payLog || []).filter(l => l.from !== l.to); return L.length ? `<div class="jtb-log">${L.map(l => `🔁 ${esc(l.from)} → ${esc(l.to)}${l.by ? ' by ' + esc(l.by) : ''} · ${tm(l.at)}`).join('<br>')}</div>` : ''; };
  const cashOf = o => typeof o.cashAmount === 'number' ? o.cashAmount : mode(o) === 'Cash' ? amt(o) : 0;
  const logFor = (d, next, by) => { const from = modeText(d), to = modeText(next), dc = next.cashAmount - cashOf(d); return from === to && !dc ? {} : { payLog: (d.payLog || []).concat({ from, to, by, at: Date.now(), dc }).slice(-20) }; };
  const tools = o => o.status !== 'completed' ? '' : `<div class="jtb-row" onclick="event.stopPropagation()"><button class="pay" onclick="JTBills.pay('${o.id}')"><span>${modeText(o)}</span><u>Change</u></button><button class="vd" onclick="JTBills.void('${o.id}')">🚫 Void</button></div>`;
  const find = id => B.today.concat(B.yday).find(o => o.id === id) || (STATE.orders || []).find(o => o.id === id);

  // ── Today / Yesterday (a mistake is often found the next morning, when the audit is done) ──
  function list(orders) {
    css(); B.today = orders;
    const box = $('#completedOrdersList'); let h = $('#jtbDay');
    if (!h && box) { h = document.createElement('div'); h.id = 'jtbDay'; h.className = 'jtb-day'; box.parentNode.insertBefore(h, box); }
    if (h) h.innerHTML = [['today', 'Today'], ['yday', 'Yesterday']].map(([k, t]) => `<button class="${B.day === k ? 'on' : ''}" onclick="JTBills.show('${k}')">${t}</button>`).join('');
    return B.day === 'yday' ? B.yday : orders;
  }
  async function loadYday() {
    const { collection, query, where, getDocs, Timestamp } = window.firebaseModules, t0 = new Date(); t0.setHours(0, 0, 0, 0); const y0 = new Date(t0); y0.setDate(y0.getDate() - 1);
    const s = await getDocs(query(collection(window.db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(y0)), where('timestamp', '<', Timestamp.fromDate(t0))));
    B.yday = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.status === 'completed' || o.voided).sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());
  }
  async function show(day) {
    B.day = day; renderCompletedOrders(B.today); if (day !== 'yday') return;
    if (!B.yday.length) $('#completedOrdersList').innerHTML = '<p class="text-muted text-center" style="padding:20px;">Loading…</p>';
    try { await loadYday(); } catch (e) { toast(plain(e), 'error'); }
    if (B.day !== 'yday') return; renderCompletedOrders(B.today);
    if (!B.yday.length) $('#completedOrdersList').innerHTML = '<p class="text-muted text-center" style="padding:20px;">No bills yesterday.</p>';
  }
  const refresh = () => { if (B.day === 'yday') show('yday'); };

  // ── the two windows ──
  function open(html) { css(); shut(); const o = document.createElement('div'); o.className = 'jtb-ov'; o.id = 'jtbOv'; o.innerHTML = `<div class="jtb-box">${html}</div>`; o.addEventListener('click', e => { if (e.target === o && !B.busy) shut(); }); document.body.appendChild(o); return o; }
  function shut() { const o = $('#jtbOv'); if (o) o.remove(); }
  const who = o => `<p class="who">${esc(o.customerName || o.phone || 'Customer')} · ₹${amt(o)} · now ${modeText(o)}</p>`;
  async function run(btn, job, done) {
    if (B.busy) return; B.busy = true; const t = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    try { await job(); shut(); toast(done()); refresh(); } catch (e) { console.error(e); btn.textContent = t; btn.disabled = false; toast(plain(e), 'error'); } finally { B.busy = false; }
  }

  function pay(id) {
    const o = find(id); if (!o) return toast('Order not found', 'error'); const total = amt(o); let to = null;
    const w = open(`<h3>Change payment</h3>${who(o)}<div class="jtb-pick m3">${Object.keys(NAME).map(k => `<button data-m="${k}">${NAME[k]}</button>`).join('')}</div>
      <div class="jtb-two" hidden><label>💵 Cash<input class="input" type="number" inputmode="numeric" min="0" data-c></label><label>📱 Online<input class="input" type="number" inputmode="numeric" min="0" data-o></label></div>
      <p class="jtb-say">How did the customer really pay?</p><div class="jtb-end"><button class="no">Back</button><button class="yes" disabled>Save</button></div>`);
    const two = $('.jtb-two', w), c = $('[data-c]', w), n = $('[data-o]', w), say = $('.jtb-say', w), yes = $('.yes', w); two.style.display = 'none';
    const val = e => e.value === '' ? NaN : Math.round(+e.value);
    const parts = () => to === 'Cash' ? [total, 0] : to === 'Online' ? [0, total] : [val(c), val(n)];
    const draw = () => {
      w.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === to)); two.style.display = to === 'Partial' ? '' : 'none';
      const [a, b] = parts(), sum = a + b, okSum = a >= 0 && b >= 0 && sum === total && (to !== 'Partial' || (a > 0 && b > 0)), same = to === mode(o) && (to !== 'Partial' || (a === (o.cashAmount || 0) && b === (o.onlineAmount || 0)));
      yes.disabled = !to || !okSum || same;
      say.innerHTML = !to ? 'How did the customer really pay?' : same ? 'This is how it is saved now.' : okSum ? `${modeText(o)} → <b>${modeText({ paymentMode: to, cashAmount: a, onlineAmount: b })}</b>` : `Cash and online together must be ₹${total}.`;
    };
    w.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { to = b.dataset.m; if (to === 'Partial' && mode(o) === 'Partial' && c.value === '') { c.value = o.cashAmount || 0; n.value = o.onlineAmount || 0; } draw(); if (to === 'Partial') c.focus(); });
    c.oninput = () => { const v = val(c); if (v >= 0 && v <= total) n.value = total - v; draw(); }; n.oninput = () => { const v = val(n); if (v >= 0 && v <= total) c.value = total - v; draw(); };
    $('.no', w).onclick = () => { if (!B.busy) shut(); };
    yes.onclick = () => run(yes, async () => {
      const [a, b] = parts(), { doc, runTransaction } = window.firebaseModules;
      await runTransaction(window.db, async t => {
        const ref = doc(window.db, 'orders', id), s = await t.get(ref); if (!s.exists()) throw new Error('This order was deleted by Admin.');
        const d = s.data(); if (d.status !== 'completed') throw new Error(d.voided ? 'This order is already void.' : 'This order is not billed.');
        if (a + b !== amt(d)) throw new Error('The bill amount has changed. Open it again.');
        const next = { paymentMode: to, cashAmount: a, onlineAmount: b };
        t.update(ref, { ...next, cashGiven: 0, changeReturn: 0, ...logFor(d, next, staff()) });
      });
    }, () => `✅ Payment changed to ${NAME[to]}`);
  }

  function voidIt(id) {
    const o = find(id); if (!o) return toast('Order not found', 'error'); let why = null, back = 0;
    const w = open(`<h3>Void this order?</h3>${who(o)}<div class="jtb-pick">${WHY.map((x, i) => `<button data-w="${i}">${x[0]}</button>`).join('')}</div>
      <p class="jtb-say">Choose the reason.</p><div class="jtb-end"><button class="no">Back</button><button class="yes red" disabled>🚫 Void order</button></div>`);
    const yes = $('.yes', w), say = $('.jtb-say', w);
    w.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { why = WHY[+b.dataset.w]; w.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); yes.disabled = false; say.innerHTML = `₹${amt(o)} comes off the day's sales. Only Admin can delete it, and it cannot be un-voided.`; });
    $('.no', w).onclick = () => { if (!B.busy) shut(); };
    yes.onclick = () => run(yes, async () => {
      const { doc, runTransaction } = window.firebaseModules; let items = null;
      await runTransaction(window.db, async t => {
        items = null; back = 0; const ref = doc(window.db, 'orders', id), s = await t.get(ref); if (!s.exists()) throw new Error('This order was deleted by Admin.');
        const d = s.data(); if (d.status !== 'completed') throw new Error(d.voided ? 'This order is already void.' : 'This order is not billed.');
        const earned = Number(d.bonusEarned) || 0, used = Number(d.redeemed) || 0;
        if (d.phone && (earned || used)) {   // take back the points this bill gave, give back the points it used
          const cr = doc(window.db, 'customers', d.phone), cs = await t.get(cr);
          if (cs.exists()) { let lots = adjustPointLots(cs.data(), -earned); if (used) lots = adjustPointLots({ points: lotsTotal(lots), pointLots: lots }, used); back = used; t.update(cr, { points: lotsTotal(lots), pointLots: serializeLots(lots) }); }
        }
        if (d.stockFinalized && why[1]) items = d.items || [];
        // stockFinalized false: the ingredients are settled here, so a later Admin delete does not return them a second time
        t.update(ref, { status: 'cancelled', voided: true, voidedAt: Date.now(), voidedBy: staff(), voidReason: why[0], stockBlocked: false, stockFinalized: false });
      });
      if (items) try { await restoreIngredientStock(items); } catch (e) { console.error('Void: stock not returned', e); }
    }, () => `🚫 Order void${back ? `. ${back} points given back to the customer` : ''}`);
  }

  // ── audit and cash box (Admin) ──
  const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // sales and online per day as the bills stand now, counted the same way as computeAuditForDate
  async function dayTotals(from, to) {
    const { collection, query, where, getDocs, Timestamp } = window.firebaseModules, m = {};
    const s = await getDocs(query(collection(window.db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(new Date(from + 'T00:00:00'))), where('timestamp', '<=', Timestamp.fromDate(new Date(to + 'T23:59:59.999')))));
    s.docs.forEach(x => { const o = x.data(); if (o.status !== 'completed' || !o.timestamp) return; const k = day(o.timestamp.toDate()), b = m[k] = m[k] || { totalSales: 0, onlineSales: 0 };
      b.totalSales += amt(o); b.onlineSales += (typeof o.cashAmount === 'number' || typeof o.onlineAmount === 'number') ? (o.onlineAmount || 0) : mode(o) === 'Online' ? amt(o) : 0; });
    return m;
  }
  // A saved audit holds the figures of that moment. If a bill's payment was changed or an order voided afterwards, sales and
  // online follow the bills. A figure Admin had typed by hand is not touched; it is pointed out instead.
  function auditNow(a, live) {
    const was = a.auto || {}, f = Object.assign({}, a.final), moved = [], kept = [], R = Math.round; live = live || { totalSales: 0, onlineSales: 0 };
    [['totalSales', 'Total sales'], ['onlineSales', 'Online']].forEach(([k, t]) => {
      if (typeof was[k] !== 'number' || typeof f[k] !== 'number') return; const x = R(was[k]), y = R(live[k] || 0), z = R(f[k]); if (x === y || z === y) return;
      if (z === x) { f[k] = y; moved.push(`${t} ₹${x} → ₹${y}`); } else kept.push(`${t} is now ₹${y} in the POS (it was ₹${x}), you had typed ₹${z}`);
    });
    if (!moved.length) return Object.assign({}, a, { moved, kept });
    f.cashSales = f.totalSales - f.onlineSales; const expectedClosing = (f.opening || 0) + f.cashSales + (f.manualCashIn || 0) - (f.cashExpenses || 0), variance = (f.countedClosing || 0) - expectedClosing;
    return Object.assign({}, a, { final: f, expectedClosing, variance, status: variance === 0 ? 'matched' : variance < 0 ? 'short' : 'excess', moved, kept });
  }
  // How much the cash of already counted bills was corrected after a cash count at `at`: the count's expected figure moves by this
  function cashFix(orders, at) {
    const ms = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +new Date(v);
    return orders.reduce((n, o) => { if ((o.status !== 'completed' && !o.voided) || (o.completedAt || ms(o.timestamp)) > at) return n;
      (o.payLog || []).forEach(l => { if (l.at > at) n += l.dc || 0; }); return o.voided && o.voidedAt > at ? n - cashOf(o) : n; }, 0);
  }

  // staff pressed on without choosing: point at the buttons they have to choose from
  function shake(id) { const e = document.getElementById(id); if (!e) return; e.scrollIntoView({ block: 'center' }); e.classList.remove('jt-shake'); void e.offsetWidth; e.classList.add('jt-shake'); }

  css();
  window.JTBills = { shake, tag, note, log, logFor, tools, list, find, show, pay, void: voidIt, dayTotals, auditNow, cashFix };
})();
