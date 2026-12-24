/* Juice Therapy — inventory (outlet POS 📦 tab, Admin 🏪 Inventory tab, and the stock side of every order).

   One truth: ingredients/{id}.stock = what is on the shelf. It only ever moves by a difference, inside a transaction:
     order billed (or marked ready by the kitchen app) → − recipe × quantity        order.stockFinalized = true  ("used")
     order accepted, not billed yet                     → nothing yet, only held     order.stockBlocked   = true  ("held")
     stock in / waste / count / undo                    → a line in the stock book (see COLS)
   order.stockUse {ingredientId: qty} = what the order really took (stockAt: when), so a void, edit or delete returns exactly that.
   The kitchen app (another site) still finishes held orders by itself: it reads stockBlocked / stockFinalized / stockModel
   and lowers stock + blockedStock. blockedStock is kept in step for it, but nothing here trusts it: what is held is read
   from the open orders themselves.
   A count is only believed for 45 days; before the first count an ingredient shows "not counted", never "finished". */
(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const M = () => window.firebaseModules, ref = (c, id) => M().doc(window.db, c, id);
  const num = x => Number(x) || 0, r3 = x => Math.round(x * 1000) / 1000, txt = x => (Math.round(x * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const pad = n => String(n).padStart(2, '0'), dayOf = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return dayOf(d); };
  const tm = ms => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }), dayName = s => s === daysAgo(0) ? 'Today' : s === daysAgo(1) ? 'Yesterday' : new Date(s + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const toast = (m, t) => showToast(m, t), admin = () => STATE.role === 'admin';
  const denied = e => e && (e.code === 'permission-denied' || /permission|insufficient/i.test(e.message || ''));
  const plain = e => /offline|unavailable|network|failed to get document/i.test((e && (e.message || e.code)) || '') ? 'No internet. Nothing was saved, try again.' : denied(e) ? 'This login is not allowed to change the stock.' : ((e && e.message) || String(e));

  /* ═════════ the engine: orders ⇄ stock ═════════ */
  const recipeOf = i => Array.isArray(i.recipe) && i.recipe.length ? i.recipe : ((STATE.menu.find(m => m.id === (i.id || i.itemId)) || {}).recipe || []);
  function use(items) {
    const u = {}; (items || []).forEach(i => recipeOf(i).forEach(s => { const q = num(s.qty) * num(i.qty); if (s.ingId && q > 0) u[s.ingId] = r3((u[s.ingId] || 0) + q); })); return u;
  }
  const ms = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +new Date(v);
  const stateOf = o => !o ? 'none' : o.stockFinalized === true ? 'used' : o.stockBlocked === true ? 'held' : 'none';
  const took = o => o.stockUse && Object.keys(o.stockUse).length ? o.stockUse : use(o.items);

  /* Inside a transaction, after the order was read and before anything is written.
     cur: the order as saved (null for a new one). next: { state: 'held' | 'used' | 'none', items? }
     → { patch } goes into the order, write() moves the ingredients. An ingredient that was deleted is skipped, the rest still count. */
  async function plan(t, cur, next, on = true) {
    if (!on) return { patch: {}, write() { } };
    const was = stateOf(cur), a = was === 'none' ? {} : took(cur), b0 = next.state === 'none' ? {} : next.items ? use(next.items) : was !== 'none' ? a : use(cur && cur.items);
    const ids = [...new Set(Object.keys(a).concat(Object.keys(b0)))], snaps = await Promise.all(ids.map(id => t.get(ref('ingredients', id)))), here = ids.filter((id, k) => snaps[k].exists());
    const b = {}; here.forEach(id => { if (b0[id]) b[id] = b0[id]; });
    const usedAt = was === 'used' ? num(cur.stockAt) || ms(cur.kotCompletedAt) || num(cur.completedAt) || ms(cur.timestamp) : 0;   // when it really left the shelf
    const any = Object.keys(b).length > 0, old = was === 'held' && cur.stockModel && cur.stockModel !== 'reserved-v2';   // very old orders had already lowered the stock when they were held
    return {
      patch: { stockBlocked: any && next.state === 'held', stockFinalized: any && next.state === 'used', stockModel: any ? 'reserved-v2' : null, stockUse: b, stockAt: !any || next.state !== 'used' ? null : was === 'used' ? usedAt : Date.now() },
      write() {
        const { increment } = M();
        here.forEach(id => {
          // Changing a bill from before the last count: the count already saw the real shelf, so the stock stays as it is.
          const x = num(a[id]), y = num(b[id]), settled = was === 'used' && (sums()[id] || {}).counted > usedAt, dS = settled ? 0 : r3((was === 'used' || old ? x : 0) - (next.state === 'used' ? y : 0)), dH = r3((next.state === 'held' ? y : 0) - (was === 'held' ? x : 0)), u = {};
          if (dS) u.stock = increment(dS); if (dH) u.blockedStock = increment(dH); if (dS || dH) t.update(ref('ingredients', id), u);
        });
      }
    };
  }
  /* A transaction that never loses an order because of the stock: if this login may not touch the ingredients, it runs again without them. */
  async function run(fn) {
    const { runTransaction } = M();
    try { return await runTransaction(window.db, t => fn(t, true)); }
    catch (e) { if (!denied(e)) throw e; console.warn('Stock not allowed, saving without it:', e.message); const r = await runTransaction(window.db, t => fn(t, false)); toast('⚠️ Saved, but the stock was not updated', 'warning'); return r; }
  }

  /* ═════════ live data ═════════ */
  const S = { ing: [], byId: {}, held: [], logs: [], orders: [], ordersFrom: '', ordersAt: 0, on: false, col: 0, views: [], ready: false, sig: '' };
  const COLS = ['stockLog', 'cashEntries'];   // the stock book: its own collection, or (if the database rules do not allow that) beside the cash entries, where cash screens never see it: they ask for `date`, these lines carry `sday`
  function start() {
    if (S.on || !window.db) return; S.on = true; const { collection, query, where, onSnapshot, orderBy } = M();
    onSnapshot(query(collection(window.db, 'ingredients'), orderBy('name')), s => { S.ing = s.docs.map(d => ({ id: d.id, ...d.data() })); S.byId = {}; S.ing.forEach(i => { S.byId[i.id] = i; }); S.ready = true; changed(); }, e => { S.err = plain(e); changed(); });
    onSnapshot(query(collection(window.db, 'orders'), where('stockBlocked', '==', true)), s => { S.held = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => stateOf(o) === 'held' && o.status === 'pending' && Date.now() - (ms(o.timestamp) || Date.now()) < 36 * 36e5); changed(); }, () => { });
    loadLogs(); loadOrders(7);
  }
  async function loadLogs() {
    const { collection, query, where, getDocs } = M(), out = [];
    await Promise.all(COLS.map(async c => { try { (await getDocs(query(collection(window.db, c), where('sday', '>=', daysAgo(45))))).forEach(d => out.push({ _id: d.id, ...d.data() })); } catch (e) { } }));
    S.logs = out.filter(l => l.type === 'stock').sort((a, b) => b.at - a.at); changed();
  }
  // (an order forgotten open for days does not hold anything any more)
  // bills of the last `days` days: what was sold, how fast an ingredient goes
  async function loadOrders(days, force) {
    const from = daysAgo(days); if (!force && S.ordersFrom && S.ordersFrom <= from && Date.now() - S.ordersAt < 5 * 60000) return;
    try { S.orders = await ordersBetween(from, daysAgo(0)); S.ordersFrom = from; S.ordersAt = Date.now(); changed(); } catch (e) { console.warn('Stock: bills not loaded', e.message); }
  }
  async function ordersBetween(from, to) {
    const { collection, query, where, getDocs, Timestamp } = M();
    return (await getDocs(query(collection(window.db, 'orders'), where('timestamp', '>=', Timestamp.fromDate(new Date(from + 'T00:00:00'))), where('timestamp', '<=', Timestamp.fromDate(new Date(to + 'T23:59:59.999')))))).docs.map(d => { const o = d.data(); return { id: d.id, ...o, _day: dayOf(o.timestamp && o.timestamp.toDate ? o.timestamp.toDate() : Date.now()) }; });
  }
  let lastTick = 0;
  function changed() {
    S.sum = null; badges();
    clearTimeout(lastTick); lastTick = setTimeout(() => S.views.forEach(v => v.tick()), 60);
  }

  /* numbers per ingredient */
  function sums() {
    if (S.sum) return S.sum; const m = {}, get = id => m[id] = m[id] || { held: 0, avg: 0, counted: 0 }, weekAgo = daysAgo(7), days = new Set();
    S.held.forEach(o => { const u = took(o); for (const id in u) get(id).held = r3(get(id).held + u[id]); });
    S.orders.forEach(o => { if (o._day <= weekAgo || o._day === daysAgo(0) || stateOf(o) !== 'used') return; days.add(o._day); const u = took(o); for (const id in u) get(id).avg += u[id]; });
    for (const id in m) m[id].avg /= Math.max(1, days.size);
    const undone = undoneSet(); S.logs.forEach(l => (l.rows || []).forEach((r, i) => { if ((l.kind === 'count' || l.kind === 'start') && !undone.has(l._id + '#' + i)) get(r.id).counted = Math.max(get(r.id).counted, l.at); }));
    return S.sum = m;
  }
  const undoneSet = () => new Set(S.logs.filter(l => l.kind === 'undo').map(l => l.of));
  function info(i) {
    const s = sums()[i.id] || { held: 0, avg: 0, counted: 0 }, left = r3(num(i.stock) - s.held), low = num(i.low) > 0 ? num(i.low) : s.avg;
    return { ...s, left, low, state: !s.counted ? 'new' : left <= 0 ? 'out' : left <= low && low > 0 ? 'low' : 'ok', days: s.avg > 0 && left > 0 ? left / s.avg : null };
  }
  const gram = u => /^(g|gm|gms|gram|grams|গ্রাম)$/i.test(String(u || '').trim()), mil = u => /^(ml|millilit(er|re)s?|মিলি)$/i.test(String(u || '').trim());
  function units(i) { const L = [{ n: i.unit || 'pcs', q: 1 }]; if (i.pack && num(i.pack.q) > 0) L.push({ n: i.pack.n || 'Packet', q: num(i.pack.q), pack: true }); if (gram(i.unit)) L.push({ n: 'kg', q: 1000 }); if (mil(i.unit)) L.push({ n: 'litre', q: 1000 }); return L; }
  function amt(i, q) { const a = Math.abs(q); return a >= 1000 && gram(i.unit) ? txt(a / 1000) + ' kg' : a >= 1000 && mil(i.unit) ? txt(a / 1000) + ' litre' : `${txt(a)} ${i.unit || ''}`.trim(); }   // without the sign: the screens write it

  /* small tag on the POS menu: how many of this item the stock still allows. Only a hint: selling is never blocked. */
  function canMake(item) { const r = recipeOf(item); if (!S.ready || !r.length) return null; let n = Infinity; for (const s of r) { const i = S.byId[s.ingId]; if (!i || num(s.qty) <= 0) continue; const f = info(i); if (f.state === 'new') continue; n = Math.min(n, Math.floor(f.left / num(s.qty) + 1e-6)); } return n === Infinity ? null : n; }
  function badge(item) { const n = canMake(item); return n == null || n > 5 ? '' : `<div class="iv-tag ${n <= 0 ? 'out' : ''}">${n <= 0 ? 'Stock finished' : `Only ${n} left`}</div>`; }
  function badges() {
    if (typeof STATE === 'undefined') return; const n = S.ing.filter(i => /out|low/.test(info(i).state)).length;
    ['tab-stock', 'btn-adm-inventory'].forEach(id => { const b = document.getElementById(id); if (!b) return; let e = $('.iv-n', b); if (!e) { e = document.createElement('span'); e.className = 'iv-n'; b.style.position = 'relative'; b.appendChild(e); } e.textContent = n || ''; e.style.display = n ? '' : 'none'; });
    if (STATE.role === 'staff') { const sig = STATE.menu.map(m => { const c = canMake(m); return c == null || c > 5 ? '' : c; }).join(); if (sig !== S.sig) { S.sig = sig; if (typeof renderOutletMenu === 'function') renderOutletMenu(); } }
  }

  /* ═════════ the stock book ═════════ */
  const who = () => admin() ? 'Admin' : (typeof getActiveStaff === 'function' && getActiveStaff()) || '';
  // rows: [{ id, d (difference), … }]. Stock and book line are one transaction: both or none.
  async function book(kind, rows, extra, fixedId) {
    const { collection, runTransaction, increment, serverTimestamp, doc } = M(), at = Date.now();
    const line = { type: 'stock', kind, sday: dayOf(at), at, by: who(), rows: rows.map(r => ({ n: '', u: '', ...r, d: r3(r.d) })), ...extra };
    const go = c => runTransaction(window.db, async t => {
      const L = c && (fixedId ? doc(window.db, c, fixedId) : doc(collection(window.db, c))), seen = L && fixedId ? await t.get(L) : null; if (seen && seen.exists()) throw new Error('This was already undone.');
      const R = rows.map(r => ref('ingredients', r.id)), snaps = []; for (const x of R) snaps.push(await t.get(x));
      snaps.forEach((s, k) => { if (!s.exists()) throw new Error(`${rows[k].n || 'This ingredient'} was deleted by Admin.`); });
      R.forEach((x, k) => { if (rows[k].d) t.update(x, { stock: increment(r3(rows[k].d)) }); });
      if (L) t.set(L, { ...line, createdAt: serverTimestamp() }); return L ? L.id : 'local' + at;
    });
    for (let k = S.col; k <= COLS.length; k++) {
      try { const id = await go(COLS[k]); S.col = Math.min(k, COLS.length - 1); S.logs.unshift({ _id: id, ...line }); if (k === COLS.length) toast('⚠️ Stock saved, but the history could not be saved', 'warning'); changed(); return id; }
      catch (e) { if (!denied(e) || k === COLS.length) throw e; }
    }
  }
  function undo(logId, k) {
    const l = S.logs.find(x => x._id === logId), r = l && l.rows[k]; if (!r) return Promise.reject(new Error('Not found'));
    return book('undo', [{ id: r.id, n: r.n, u: r.u, d: -r.d }], { of: `${logId}#${k}`, ok: l.kind, first: !!r.first }, `undo_${logId}_${k}`);
  }
  const canUndo = l => l.kind !== 'undo' && (admin() || l.sday === daysAgo(0));

  /* what happened to each ingredient between two days */
  function ledger(orders, logs) {
    const m = {}, g = id => m[id] = m[id] || { in: 0, sold: 0, made: 0, waste: 0, diff: 0, set: 0 };
    orders.forEach(o => { if (stateOf(o) !== 'used') return; const u = took(o); for (const id in u) g(id)[o.status === 'cancelled' ? 'made' : 'sold'] += u[id]; });
    logs.forEach(l => (l.rows || []).forEach(r => { const k = l.kind === 'undo' ? l.ok : l.kind, x = g(r.id); if (k === 'in') x.in += r.d; else if (k === 'waste') x.waste -= r.d; else if (k === 'start' || r.first || l.first) x.set += r.d; else x.diff += r.d; }));
    return m;
  }
  const net = x => x.in + x.set + x.diff - x.sold - x.made - x.waste;

  window.JTStock = { S, use, plan, run, stateOf, took, start, info, badge, canMake, book, undo, ledger, net, ordersBetween, loadLogs, loadOrders, changed, units, amt, txt, esc, dayOf, daysAgo, dayName, tm, plain, undoneSet, canUndo, who, r3, num, recipeOf };
})();
