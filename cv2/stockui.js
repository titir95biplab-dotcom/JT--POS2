/* Juice Therapy — inventory screens. The same Stock page for the outlet (📦) and Admin; Admin also gets Recipes and Report.
   All numbers and all writes come from cv2/stock.js. */
(function () {
  const J = window.JTStock, { S, esc, txt, amt, units, info, num, r3, daysAgo, dayOf, dayName, tm, plain } = J, M = () => window.firebaseModules;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], toast = (m, t) => showToast(m, t);
  const WASTE = ['Spoiled / expired', 'Dropped or burnt', 'Staff food', 'Tasting', 'Other'];
  const STATION = { Assembly: 'Assemble', Fryer: 'Fry', 'Pizza Oven': 'Bake', Beverage: 'Blend', Grill: 'Grill', Tandoor: 'Tandoor' };
  const LABEL = { out: 'Finished', low: 'Low', ok: 'OK', new: 'Not counted' }, KIND = { in: '➕ Stock in', waste: '🗑️ Waste', count: '🧮 Count', start: '✨ New', undo: '↩️ Undone' };

  function css() {
    if ($('#ivCss')) return; const st = document.createElement('style'); st.id = 'ivCss';
    st.textContent = `
.iv-tag{margin-top:6px;font-size:.68rem;font-weight:800;color:var(--warning)}.iv-tag.out{color:var(--danger)}
.iv-n{position:absolute;top:3px;right:3px;min-width:18px;height:18px;border-radius:9px;background:var(--danger);color:#fff;font-size:.68rem;font-weight:800;line-height:18px;text-align:center;padding:0 4px}#btn-adm-inventory .iv-n{top:-7px;right:-7px} /* the counter tabs scroll sideways and would cut it off there */
.iv{color:var(--text)}.iv button,.iv input,.iv select,.iv textarea{font:inherit}.iv p{margin:0}
.iv button{cursor:pointer}.iv button:focus-visible,.iv input:focus-visible,.iv select:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.iv-modes{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px}
.iv-modes button,.iv-chip,.iv-b{min-height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:var(--text);font-weight:700;font-size:.82rem;padding:6px 8px}
.iv-modes button.on,.iv-chip.on{background:var(--primary);color:var(--bg);border-color:var(--primary)}
.iv-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 12px}.iv-chip{min-height:38px;padding:4px 12px;border-radius:19px}
.iv-b{padding:6px 14px}.iv-b.go{background:var(--success);color:#06170f;border-color:var(--success)}.iv-b.main{background:var(--primary);color:var(--bg);border-color:var(--primary)}.iv-b.red{color:var(--danger);border-color:var(--danger)}.iv-b:disabled{opacity:.45;cursor:default}
.iv-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.iv-tip{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:12px 14px;margin-bottom:12px;font-size:.88rem;line-height:1.5}.iv-tip.warn{border-color:var(--warning)}.iv-tip .iv-b{margin-top:8px}
.iv-s{width:100%;min-height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:var(--text);padding:8px 12px}
.iv-s option{color:#111}
.iv-l{border-top:1px solid rgba(255,255,255,.12)}
.iv-r{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.12);color:var(--text);padding:12px 2px;min-height:60px}
.iv-r .nm{flex:1;min-width:0}.iv-r .nm b{display:block;font-size:.98rem;overflow-wrap:anywhere}.iv-r small{display:block;color:var(--text-muted);font-size:.76rem;margin-top:2px;line-height:1.4}
.iv-r .q{text-align:right;font-weight:800;font-size:1.08rem;white-space:nowrap}.iv-r .q small{font-weight:700}
.iv-r .q.out,.iv .out{color:var(--danger)}.iv-r .q.low,.iv .low{color:var(--warning)}.iv-r .q.new{color:var(--text-muted)}.iv .good{color:var(--success)}
.iv-in{display:flex;gap:6px;flex:none}.iv-in input{width:92px;text-align:right;font-weight:800;font-size:1.02rem}.iv-in select{width:auto;max-width:112px;padding:8px 6px;font-size:.82rem}
.iv-r.on{background:rgba(255,255,255,.05)}.iv-r .pv{font-weight:700;color:var(--text)}
.iv-save{position:sticky;bottom:0;margin:14px -2px 0;padding:12px;background:var(--surface);border:1px solid rgba(255,255,255,.18);border-radius:14px;display:flex;gap:8px;align-items:center;box-shadow:0 -8px 24px rgba(0,0,0,.35)}.iv-save .iv-b{min-height:50px}.iv-save .go{flex:1;font-size:.95rem}
.iv-ask{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.iv-ov{position:fixed;inset:0;z-index:600;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:14px}
.iv-box{width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--surface);color:var(--text);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:18px}.iv-box h3{margin:0 0 4px;font-size:1.15rem;overflow-wrap:anywhere}.iv-box h4{margin:18px 0 6px;font-size:.92rem}
.iv-box label{display:block;font-size:.8rem;color:var(--text-muted);margin:12px 0 4px}.iv-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.iv-end{display:flex;gap:8px;margin-top:18px}.iv-end .iv-b{flex:1;min-height:48px}
.iv-scroll{overflow-x:auto}.iv th{white-space:normal}.iv table{width:100%;border-collapse:collapse;font-size:.82rem;font-variant-numeric:tabular-nums}.iv th,.iv td{padding:8px 7px;text-align:right;border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap}.iv th:first-child,.iv td:first-child{text-align:left;white-space:normal;min-width:120px}.iv th{color:var(--text-muted);font-weight:700}
.iv-day{margin:18px 0 4px;font-weight:800;font-size:.92rem}.iv-e{border-bottom:1px solid rgba(255,255,255,.12);padding:10px 0;font-size:.86rem}.iv-e .h{display:flex;justify-content:space-between;gap:8px;color:var(--text-muted);font-size:.78rem;margin-bottom:4px}.iv-e .li{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:32px}.iv-e .li>span:last-child{text-align:right}.iv-e .li.x{text-decoration:line-through;opacity:.55}.iv-e .u{border:0;background:none;color:var(--primary);font-weight:700;font-size:.78rem;min-height:36px;padding:0 6px}
.iv-st{display:grid;grid-template-columns:1fr 78px 1fr 40px;gap:6px;align-items:center;margin-bottom:8px}.iv-st .iv-s{padding:8px;min-width:0}.iv-st button{min-height:44px}
@media(max-width:480px){.iv-r.rc{flex-wrap:wrap}.iv-r.rc .nm{flex:1 1 100%}.iv-r.rc .iv-bar{width:100%}.iv-r.rc .iv-bar .iv-b{flex:1}.iv-modes button{font-size:.74rem;padding:4px}.iv-st{grid-template-columns:1fr 70px 40px}.iv-st select.stn{grid-column:1/-1;order:9}}`;
    document.head.appendChild(st);
  }

  /* ── small window ── */
  function open(html, cls) { css(); shut(); const o = document.createElement('div'); o.className = 'iv-ov iv ' + (cls || ''); o.id = 'ivOv'; o.innerHTML = `<div class="iv-box">${html}</div>`; o.addEventListener('mousedown', e => { if (e.target === o) shut(); }); document.body.appendChild(o); $$('[data-x]', o).forEach(b => b.onclick = shut); return o; }
  function shut() { const o = $('#ivOv'); if (o) o.remove(); }
  async function saving(btn, job) { if (btn.disabled) return; const t = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…'; try { return await job(); } catch (e) { console.error(e); toast(plain(e), 'error'); btn.disabled = false; btn.textContent = t; } }
  const last = (k, v) => { try { const m = JSON.parse(localStorage.getItem('jt_iv_unit') || '{}'); if (v === undefined) return m[k]; m[k] = v; localStorage.setItem('jt_iv_unit', JSON.stringify(m)); } catch (e) { } };

  /* ═════════ Stock page ═════════ */
  function stockPage(root, isAdmin) {
    css(); root.classList.add('iv');
    const V = { mode: 'view', f: 'all', q: '', val: {}, unit: {}, seen: {}, why: '', note: '', made: null };
    root.innerHTML = `<div class="iv-modes" role="tablist"><button data-m="view">📦 Stock</button><button data-m="in">➕ Stock in</button><button data-m="waste">🗑️ Waste</button><button data-m="count">🧮 Count</button></div>
      <div class="iv-top"></div><input class="iv-s iv-q" type="search" placeholder="Search ingredient" aria-label="Search ingredient"><div class="iv-mid"></div><div class="iv-l"></div><div class="iv-foot"></div>`;
    const top = $('.iv-top', root), mid = $('.iv-mid', root), list = $('.iv-l', root), foot = $('.iv-foot', root);
    const list0 = () => S.ing.filter(i => (!V.q || i.name.toLowerCase().includes(V.q)) && (V.mode !== 'view' || V.f === 'all' || info(i).state === V.f));
    const heldNow = () => S.ing.filter(i => info(i).held > 0);

    function head() {
      $$('.iv-modes button', root).forEach(b => b.classList.toggle('on', b.dataset.m === V.mode));
      const L = S.ing.map(info), n = k => L.filter(x => x.state === k).length, fresh = n('new'); let h = '';
      if (S.err) h = `<div class="iv-tip warn">${esc(S.err)}</div>`;
      else if (!S.ready) h = '<p class="iv-tip">Loading the stock…</p>';
      else if (!S.ing.length) h = `<div class="iv-tip">No ingredients yet. ${isAdmin ? 'Add the first one, then connect it to the menu under Recipes.' : 'Ask Admin to add them.'}</div>`;
      else if (V.mode === 'view' && fresh) h = `<div class="iv-tip warn"><b>${fresh === S.ing.length ? 'Start with one full count.' : `${fresh} not counted yet.`}</b> Count what is really on the shelf once. After that the stock goes down by itself with every bill.<br><button class="iv-b main" data-m="count">🧮 Count now</button></div>`;
      else if (V.mode === 'in') h = '<div class="iv-tip">Goods arrived? Write only what came in. It is added to the stock.</div>';
      else if (V.mode === 'waste') h = `<div class="iv-tip"><b>Why?</b><div class="iv-ask">${WASTE.map(w => `<button class="iv-chip ${V.why === w ? 'on' : ''}" data-why="${esc(w)}">${w}</button>`).join('')}</div></div>`;
      else if (V.mode === 'count') { const H = heldNow(), k = S.held.length; h = `<div class="iv-tip">Write what is really on the shelf now. Leave the rest empty.${H.length ? `<div style="margin-top:10px"><b>${k} order${k > 1 ? 's are' : ' is'} not billed yet. Is ${k > 1 ? 'their' : 'its'} food already made?</b><div class="iv-ask"><button class="iv-chip ${V.made === true ? 'on' : ''}" data-made="1">Yes, already made</button><button class="iv-chip ${V.made === false ? 'on' : ''}" data-made="0">Not yet</button></div></div>` : ''}</div>`; }
      if (top.innerHTML !== h && top._h !== h) { top._h = h; top.innerHTML = h; }
      const m = V.mode === 'view' && S.ing.length ? `<div class="iv-chips">${[['all', 'All', S.ing.length], ['low', 'Low', n('low')], ['out', 'Finished', n('out')], ['new', 'Not counted', fresh]].filter(x => x[0] === 'all' || x[2]).map(x => `<button class="iv-chip ${V.f === x[0] ? 'on' : ''}" data-f="${x[0]}">${x[1]} ${x[2]}</button>`).join('')}</div>
        <div class="iv-bar" style="margin-bottom:12px"><button class="iv-b" data-a="hist">📜 History</button><button class="iv-b" data-a="buy">🛒 To buy</button>${isAdmin ? '<button class="iv-b main" data-a="new">➕ New ingredient</button>' : ''}</div>` : '<div style="height:12px"></div>';
      if (mid._h !== m) { mid._h = m; mid.innerHTML = m; }
    }
    // the typed value in the ingredient's own unit; NaN when empty or wrong
    const typed = i => { const v = V.val[i.id]; if (v === undefined || String(v).trim() === '') return NaN; const n = +String(v).replace(',', '.'); return n >= 0 ? r3(n * unitOf(i).q) : NaN; };
    const unitOf = i => { const U = units(i), k = V.unit[i.id] !== undefined ? V.unit[i.id] : V.mode === 'in' ? last(i.id) || (U.find(u => u.pack) || U[0]).n : U[0].n; return U.find(u => u.n === k) || U[0]; };
    // what this row will do: { d: difference, … } or null
    function move(i) {
      const v = typed(i), f = info(i); if (isNaN(v)) return null;
      if (V.mode === 'in') return v > 0 ? { d: v } : null; if (V.mode === 'waste') return v > 0 ? { d: -v } : null;
      const s = V.seen[i.id] || { stock: num(i.stock), held: f.held }, want = r3(v + (V.made ? s.held : 0)); return { d: r3(want - s.stock), c: v, s: r3(s.stock - (V.made ? s.held : 0)), first: f.state === 'new' };
    }
    function preview(i) {
      const m = move(i), f = info(i); if (!m) return '';
      if (V.mode !== 'count') { const n = r3(num(i.stock) + m.d); return `${amt(i, Math.abs(m.d))} ${V.mode === 'in' ? 'in' : 'out'}, becomes <span class="${n < 0 ? 'out' : ''}">${n < 0 ? '−' : ''}${amt(i, n)}</span>`; }
      if (m.first) return 'First count'; if (!m.d) return '<span class="good">Matches</span>';
      return `System ${m.s < 0 ? '−' : ''}${amt(i, m.s)} · <span class="${m.d < 0 ? 'out' : 'low'}">${amt(i, m.d)} ${m.d < 0 ? 'missing' : 'extra'}</span>`;
    }
    function row(i) {
      const f = info(i);
      if (V.mode === 'view') return `<button class="iv-r" data-i="${i.id}"><span class="nm"><b>${esc(i.name)}</b><small>${[f.held ? amt(i, f.held) + ' in open orders' : '', f.state !== 'new' && f.days ? `about ${f.days < 1 ? 'less than 1 day' : Math.floor(f.days) + (Math.floor(f.days) > 1 ? ' days' : ' day')} left` : ''].filter(Boolean).join(' · ')}</small></span><span class="q ${f.state}">${f.left < 0 ? '−' : ''}${amt(i, f.left)}<small class="${f.state}">${f.state === 'out' && f.left < 0 ? 'Count again' : f.state === 'ok' ? '' : LABEL[f.state]}</small></span></button>`;
      const U = units(i), u = unitOf(i); return `<div class="iv-r ${V.val[i.id] ? 'on' : ''}" data-row="${i.id}"><span class="nm"><b>${esc(i.name)}</b><small class="pv">${preview(i)}</small></span><span class="iv-in"><input class="iv-s" type="text" inputmode="decimal" autocomplete="off" data-v="${i.id}" value="${esc(V.val[i.id] || '')}" placeholder="0" aria-label="${esc(i.name)}">${U.length > 1 ? `<select class="iv-s" data-u="${i.id}" aria-label="Unit">${U.map(x => `<option value="${esc(x.n)}" ${x.n === u.n ? 'selected' : ''}>${esc(x.n)}${x.pack ? ' ×' + txt(x.q) : ''}</option>`).join('')}</select>` : `<span class="iv-u" style="align-self:center;min-width:44px;font-size:.8rem">${esc(U[0].n)}</span>`}</span></div>`;
    }
    function body() { const L = list0(); list.innerHTML = L.map(row).join('') || (S.ready && S.ing.length ? '<p style="padding:20px 2px;color:var(--text-muted)">Nothing here.</p>' : ''); }
    const moves = () => S.ing.map(i => [i, move(i)]).filter(x => x[1]);
    function bar() {
      if (V.mode === 'view') { foot.innerHTML = ''; return; } const n = moves().length, bad = S.ing.some(i => String(V.val[i.id] || '').trim() !== '' && isNaN(typed(i)));
      if (!$('.iv-save', foot)) foot.innerHTML = `<div class="iv-save"><button class="iv-b" data-a="clear">Cancel</button>${V.mode === 'in' ? '<input class="iv-s iv-note" style="flex:1;min-width:0" placeholder="Shop or bill no. (optional)" maxlength="80">' : ''}<button class="iv-b go" data-a="save"></button></div>`;
      const b = $('[data-a=save]', foot); b.disabled = !n || bad; b.textContent = bad ? 'Check the numbers' : n ? `Save ${n} item${n > 1 ? 's' : ''}` : V.mode === 'in' ? 'Save' : 'Nothing written';
    }
    function draw() { head(); body(); foot.innerHTML = ''; bar(); $('.iv-q', root).style.display = S.ing.length > 6 ? '' : 'none'; }
    function mode(m) { V.mode = m; V.val = {}; V.unit = {}; V.seen = {}; V.why = ''; V.made = null; V.f = 'all'; draw(); }

    async function save(btn) {
      if (!J.who()) return toast('Select your name at the top first', 'error');
      if (V.mode === 'waste' && !V.why) { top.scrollIntoView({ block: 'center' }); return toast('Choose why it was wasted', 'error'); }
      if (V.mode === 'count' && V.made === null && moves().some(([i]) => (V.seen[i.id] || {}).held > 0)) { top.scrollIntoView({ block: 'center' }); return toast('First say if the food of the open orders is made', 'error'); }
      const R = moves().map(([i, m]) => ({ id: i.id, n: i.name, u: i.unit || '', d: m.d, ...(V.mode === 'count' ? { c: m.c, s: m.s, ...(m.first ? { first: true } : {}) } : {}) })), note = ($('.iv-note', foot) || {}).value;
      await saving(btn, async () => {
        await J.book(V.mode, R, V.mode === 'waste' ? { why: V.why } : note && note.trim() ? { note: note.trim() } : {});
        if (V.mode === 'in') R.forEach(r => last(r.id, unitOf(S.byId[r.id] || r).n)); const k = V.mode; mode('view'); toast(k === 'in' ? `✅ Added ${R.length} item${R.length > 1 ? 's' : ''} to the stock` : k === 'waste' ? '✅ Waste saved' : `✅ Count saved${R.some(r => r.d && !r.first) ? ', differences are in the history' : ''}`);
      });
    }

    root.addEventListener('input', e => {
      const t = e.target; if (t.classList.contains('iv-q')) { V.q = t.value.trim().toLowerCase(); return body(); }
      if (t.dataset.v) { const i = S.byId[t.dataset.v]; if (!i) return; V.val[i.id] = t.value; if (t.value.trim() === '') delete V.seen[i.id]; else V.seen[i.id] = { stock: num(i.stock), held: info(i).held }; paint(i); }
    });
    root.addEventListener('change', e => { const t = e.target; if (t.dataset.u) { V.unit[t.dataset.u] = t.value; paint(S.byId[t.dataset.u]); } });
    function paint(i) { const r = i && $(`[data-row="${i.id}"]`, root); if (r) { r.classList.toggle('on', !!V.val[i.id]); $('.pv', r).innerHTML = preview(i); } bar(); }
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-m],[data-f],[data-why],[data-made],[data-a],[data-i]'); if (!t || !root.contains(t)) return; const d = t.dataset;
      if (d.m) { const typedAny = Object.values(V.val).some(v => String(v).trim()); if (d.m !== V.mode && typedAny && !confirm('Leave without saving what you wrote?')) return; return mode(d.m); }
      if (d.f) { V.f = d.f; return draw(); } if (d.why) { V.why = d.why; return head(); }
      if (d.made) { V.made = d.made === '1'; head(); return S.ing.forEach(i => { if (V.val[i.id]) paint(i); }); }
      if (d.i) return detail(d.i, isAdmin); if (d.a === 'save') return save(t); if (d.a === 'clear') return mode('view');
      if (d.a === 'hist') return history(); if (d.a === 'buy') return buy(); if (d.a === 'new') return ingForm();
    });
    draw();
    // live numbers: never touch a field someone is typing in
    return { root, tick() { if (!root.isConnected) return; head(); if (V.mode === 'view') { body(); $('.iv-q', root).style.display = S.ing.length > 6 ? '' : 'none'; } else { S.ing.forEach(i => { if (V.val[i.id]) paint(i); }); if ($$('[data-row]', root).length !== list0().length) body(); bar(); } } };
  }

  /* ── one ingredient ── */
  function uses(id) { return STATE.menu.filter(m => (m.recipe || []).some(s => s.ingId === id)); }
  function detail(id, isAdmin, again) {
    const i = S.byId[id]; if (!i) return; if (!again) J.loadOrders(7, true).then(() => { const o = $('#ivOv'); if (o && o._ing === id) detail(id, isAdmin, true); });   // today's sales, fresh
    const f = info(i), day = {}, from = daysAgo(6);
    for (let k = 0; k < 7; k++) day[daysAgo(k)] = J.ledger(S.orders.filter(o => o._day === daysAgo(k)), S.logs.filter(l => l.sday === daysAgo(k)))[id];
    const U = uses(id), sg = x => x ? (x > 0 ? '+' : '−') + txt(Math.abs(x)) : '';
    const w = open(`<h3>${esc(i.name)}</h3><p><span class="${f.state === 'ok' ? 'good' : f.state}" style="font-weight:800;font-size:1.3rem">${f.left < 0 ? '−' : ''}${amt(i, f.left)}</span> left${f.held ? `, and ${amt(i, f.held)} in open orders` : ''}</p>
      <p style="color:var(--text-muted);font-size:.84rem;margin-top:4px">${[f.avg ? `Uses about ${amt(i, f.avg)} a day` : '', f.low ? `low under ${amt(i, f.low)}` : '', f.counted ? `last counted ${dayName(dayOf(f.counted)).replace(/^(Today|Yesterday)$/, x => x.toLowerCase())}` : 'never counted'].filter(Boolean).join(' · ')}</p>
      <h4>Last 7 days</h4><div class="iv-scroll"><table><tr><th>Day</th><th>In</th><th>Sold</th><th>Waste</th><th>Count</th></tr>${Object.keys(day).map(k => { const x = day[k]; return `<tr><td>${dayName(k)}</td>${x ? `<td>${sg(x.in)}</td><td>${sg(-x.sold)}</td><td>${sg(-(x.waste + x.made))}</td><td>${[x.set ? 'first' : '', sg(x.diff)].join(' ')}</td>` : '<td></td><td></td><td></td><td></td>'}</tr>`; }).join('')}</table></div>
      <h4>Used in ${U.length} item${U.length === 1 ? '' : 's'}</h4><p style="font-size:.86rem;line-height:1.6">${U.map(m => { const q = m.recipe.filter(s => s.ingId === id).reduce((n, s) => n + num(s.qty), 0); return `${esc(m.name.trim())} <span style="color:var(--text-muted)">${amt(i, q)}</span>`; }).join(', ') || 'Not in any recipe, so sales do not lower it.'}</p>
      <div class="iv-end"><button class="iv-b" data-x>Close</button>${isAdmin ? '<button class="iv-b main" data-ed>✏️ Edit</button>' : ''}</div>`);
    w._ing = id; const b = $('[data-ed]', w); if (b) b.onclick = () => ingForm(id);
  }

  /* ── history ── */
  function history() {
    J.loadLogs().then(() => { if ($('#ivOv.hist')) paint(); });
    const w = open('<h3>Stock history</h3><div class="b"></div><div class="iv-end"><button class="iv-b" data-x>Close</button></div>', 'hist'), box = $('.b', w);
    function paint() {
      const gone = J.undoneSet(), D = {}; S.logs.filter(l => l.kind !== 'undo').forEach(l => (D[l.sday] = D[l.sday] || []).push(l));
      box.innerHTML = Object.keys(D).sort().reverse().map(d => `<div class="iv-day">${dayName(d)}</div>` + D[d].map(l => `<div class="iv-e"><div class="h"><span>${KIND[l.kind] || l.kind}${l.why ? ' · ' + esc(l.why) : ''}${l.note ? ' · ' + esc(l.note) : ''}</span><span>${esc(l.by || '')} · ${tm(l.at)}</span></div>${l.rows.map((r, k) => { const i = { unit: r.u }, x = gone.has(l._id + '#' + k); return `<div class="li ${x ? 'x' : ''}"><span>${esc(r.n)}</span><span>${l.kind === 'count' ? `counted ${amt(i, r.c)}${r.first ? '' : r.d ? ` <b class="${r.d < 0 ? 'out' : 'low'}">(${amt(i, r.d)} ${r.d < 0 ? 'missing' : 'extra'})</b>` : ' <span class="good">matches</span>'}` : `<b>${r.d < 0 ? '−' : '+'}${amt(i, r.d)}</b>`}${!x && r.d && J.canUndo(l) ? ` <button class="u" data-un="${esc(l._id)}" data-k="${k}">Undo</button>` : ''}</span></div>`; }).join('')}</div>`).join('')).join('') || '<p style="padding:16px 0;color:var(--text-muted)">Nothing yet. Stock in, waste and counts will show here with the name and time.</p>';
    }
    paint();
    box.onclick = e => { const b = e.target.closest('[data-un]'); if (!b || !J.who()) { if (b) toast('Select your name at the top first', 'error'); return; } if (!confirm('Undo this line? The stock goes back by the same amount.')) return; saving(b, async () => { await J.undo(b.dataset.un, +b.dataset.k); toast('↩️ Undone'); paint(); }); };
  }

  /* ── shopping list: enough for the next 3 days ── */
  function buy() {
    const L = S.ing.map(i => ({ i, f: info(i) })).filter(x => /low|out/.test(x.f.state)).map(x => { const need = Math.max(x.f.avg * 3, x.f.low * 2) - x.f.left, u = units(x.i).find(u => u.pack) || (Math.abs(need) >= 1000 ? units(x.i).find(u => u.q === 1000) : null) || units(x.i)[0]; return { ...x, n: Math.max(1, Math.ceil(need / u.q)), u }; });
    const text = L.map(x => `• ${x.i.name}: ${x.n} ${x.u.n}${x.u.pack ? ` (${txt(x.n * x.u.q)} ${x.i.unit || ''})` : ''}`).join('\n');
    const w = open(`<h3>To buy</h3>${L.length ? `<p style="color:var(--text-muted);font-size:.84rem">Low or finished. The amount is a guess for about 3 days, change it as you like.</p><textarea class="iv-s" rows="${Math.min(12, L.length + 2)}" style="margin-top:12px;line-height:1.6">${esc(text)}</textarea>` : '<p style="padding:14px 0">Nothing is low right now.</p>'}<div class="iv-end"><button class="iv-b" data-x>Close</button>${L.length ? '<button class="iv-b go" data-wa>Send on WhatsApp</button>' : ''}</div>`);
    const b = $('[data-wa]', w); if (b) b.onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(`🛒 *To buy* (${dayName(daysAgo(0))}, ${((STATE.storeSettings || {}).name || 'Juice Therapy')})\n` + $('textarea', w).value), '_blank');
  }

  /* ═════════ Admin: ingredient form ═════════ */
  const UNITS = ['pcs', 'g', 'ml', 'slice', 'packet', 'bottle', 'litre', 'kg'];
  function ingForm(id, name, after) {
    const i = id ? S.byId[id] : { name: name || '', unit: 'pcs' }; if (!i) return; const U = UNITS.includes(i.unit) ? UNITS : [i.unit].concat(UNITS).filter(Boolean);
    const w = open(`<h3>${id ? 'Edit ingredient' : 'New ingredient'}</h3><label for="ivName">Name</label><input id="ivName" class="iv-s" value="${esc(i.name)}" maxlength="60">
      <div class="iv-2"><div><label for="ivUnit">Counted in</label><select id="ivUnit" class="iv-s">${U.map(u => `<option ${u === i.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div><div><label for="ivLow">Warn when under</label><input id="ivLow" class="iv-s" inputmode="decimal" value="${num(i.low) || ''}" placeholder="${id && info(i).avg ? 'auto: ' + txt(info(i).avg) : 'auto'}"></div></div>
      <div class="iv-2"><div><label for="ivPn">Bought in (optional)</label><input id="ivPn" class="iv-s" value="${esc((i.pack || {}).n || '')}" placeholder="Packet, box, crate" maxlength="20"></div><div><label for="ivPq">How many in one</label><input id="ivPq" class="iv-s" inputmode="decimal" value="${num((i.pack || {}).q) || ''}" placeholder="e.g. 50"></div></div>
      ${id ? '<p style="font-size:.82rem;color:var(--text-muted);margin-top:12px">To correct the amount, use Count.</p>' : '<label for="ivQty">On the shelf now</label><input id="ivQty" class="iv-s" inputmode="decimal" placeholder="Leave empty to count later">'}
      <div class="iv-end"><button class="iv-b" data-x>Cancel</button>${id ? '<button class="iv-b red" data-del>Delete</button>' : ''}<button class="iv-b go" data-ok>Save</button></div>`);
    const v = s => $(s, w).value.trim(), n = s => { const x = v(s); return x === '' ? 0 : +x.replace(',', '.'); };
    $('[data-ok]', w).onclick = e => {
      const nm = v('#ivName'), unit = v('#ivUnit'), low = n('#ivLow'), pn = v('#ivPn'), pq = n('#ivPq'), qty = id ? 0 : n('#ivQty');
      if (!nm) return toast('Write the name', 'error'); if ([low, pq, qty].some(x => !(x >= 0))) return toast('Check the numbers', 'error'); if (!!pn !== pq > 0) return toast('For a packet, write both its name and how many are in it', 'error');
      if (S.ing.some(x => x.id !== id && x.name.trim().toLowerCase() === nm.toLowerCase())) return toast('This ingredient is already there', 'error');
      const U2 = id ? uses(id) : []; if (id && unit !== i.unit && U2.length && !confirm(`The unit changes from ${i.unit || '—'} to ${unit}. The numbers in ${U2.length} recipe${U2.length > 1 ? 's' : ''} and the stock stay as they are, so check them. Continue?`)) return;
      saving(e.target, async () => {
        const { doc, addDoc, updateDoc, collection } = M(), data = { name: nm, unit, low: low || null, pack: pn ? { n: pn, q: pq } : null }; let nid = id;
        if (id) { await updateDoc(doc(window.db, 'ingredients', id), data); if (nm !== i.name || unit !== i.unit) for (const m of U2) await updateDoc(doc(window.db, 'menu', m.id), { recipe: m.recipe.map(s => s.ingId === id ? { ...s, name: nm, unit } : s) }); }
        else { nid = (await addDoc(collection(window.db, 'ingredients'), { ...data, stock: 0, blockedStock: 0 })).id; if (v('#ivQty') !== '') await J.book('start', [{ id: nid, n: nm, u: unit, d: qty }]); }
        shut(); toast('✅ Saved'); if (after) after({ id: nid, ...data });
      });
    };
    const del = $('[data-del]', w); if (del) del.onclick = () => {
      const U2 = uses(id); if (U2.length) return toast(`Still used in ${U2.length} recipe${U2.length > 1 ? 's' : ''}: ${U2.slice(0, 3).map(m => m.name.trim()).join(', ')}${U2.length > 3 ? '…' : ''}. Take it out there first.`, 'error');
      if (info(i).held > 0) return toast('An open order still needs it. Finish that order first.', 'error');
      if (confirm(`Delete "${i.name}" for good?`)) saving(del, async () => { await M().deleteDoc(M().doc(window.db, 'ingredients', id)); shut(); toast('Deleted'); });
    };
  }

  /* ═════════ Admin: recipes ═════════ */
  const stationFor = m => { const same = {}; STATE.menu.filter(x => x.category === m.category).forEach(x => (x.recipe || []).forEach(s => { same[s.station] = (same[s.station] || 0) + 1; })); const top = Object.entries(same).filter(x => STATION[x[0]]).sort((a, b) => b[1] - a[1])[0]; return top ? top[0] : /juice|mojito|shake|coffee|tea|water|soda|drink|lassi|shikanji|sundae/i.test(m.category + ' ' + m.name) ? 'Beverage' : 'Assembly'; };
  const broken = m => S.ready && (m.recipe || []).some(s => !S.byId[s.ingId]);
  const kindOf = m => broken(m) ? 'bad' : (m.recipe || []).length ? 'ok' : m.noStock ? 'off' : 'none';
  function recipesPage(root) {
    css(); root.classList.add('iv'); const V = { f: '', q: '' }; J.loadOrders(30);
    root.innerHTML = '<div class="t"></div><input class="iv-s iv-q" type="search" placeholder="Search menu item" aria-label="Search menu item"><div class="iv-l" style="margin-top:12px"></div>';
    function draw() {
      const sold = {}; S.orders.forEach(o => { if (o.status === 'completed') (o.items || []).forEach(i => { sold[i.id] = (sold[i.id] || 0) + num(i.qty); }); });
      const all = STATE.menu.map(m => ({ m, k: kindOf(m), n: sold[m.id] || 0 })), c = k => all.filter(x => x.k === k).length, none = c('none'), bad = c('bad'); if (!V.f) V.f = bad ? 'bad' : none ? 'none' : 'ok'; if (!c(V.f) && V.f !== 'ok') V.f = none ? 'none' : 'ok';
      const S1 = all.reduce((n, x) => n + x.n, 0), S0 = all.filter(x => x.k === 'none').reduce((n, x) => n + x.n, 0);
      const h = `<div class="iv-tip ${none ? 'warn' : ''}">${none ? `<b>${none} of ${all.length} items are not connected.</b> When they are sold, nothing is taken from the stock${S1 ? ` (${Math.round(S0 / S1 * 100)}% of what you sold in 30 days)` : ''}. The most sold are first.` : '<b>Every item is connected.</b>'}</div><div class="iv-chips">${[['none', 'Not connected'], ['bad', 'Broken'], ['ok', 'Connected'], ['off', 'No stock needed']].filter(x => c(x[0]) || x[0] === 'ok').map(x => `<button class="iv-chip ${V.f === x[0] ? 'on' : ''}" data-f="${x[0]}">${x[1]} ${c(x[0])}</button>`).join('')}</div>`;
      const t = $('.t', root); if (t._h !== h) { t._h = h; t.innerHTML = h; }
      const L = all.filter(x => V.q ? x.m.name.toLowerCase().includes(V.q) : x.k === V.f).sort((a, b) => b.n - a.n || a.m.name.localeCompare(b.m.name));
      $('.iv-l', root).innerHTML = L.map(({ m, k, n }) => `<div class="iv-r rc"><span class="nm"><b>${esc(m.name.trim())}</b><small>${(m.recipe || []).map(s => S.byId[s.ingId] || !S.ready ? `${esc(s.name)} ${txt(num(s.qty))} ${esc(s.unit || '')}` : `<span class="out">${esc(s.name)}: deleted</span>`).join(', ') || (m.noStock ? 'No stock needed' : `${esc((m.category || '').trim())}`)}${n ? ` · sold ${n} in 30 days` : ''}</small></span><span class="iv-bar" style="justify-content:flex-end">${k === 'none' ? `<button class="iv-b main" data-self="${m.id}" title="For things sold as they are, like a water bottle">Count it by piece</button>` : ''}<button class="iv-b" data-ed="${m.id}">${k === 'none' ? 'Add recipe' : 'Edit'}</button></span></div>`).join('') || '<p style="padding:20px 2px;color:var(--text-muted)">Nothing here.</p>';
    }
    root.addEventListener('input', e => { if (e.target.classList.contains('iv-q')) { V.q = e.target.value.trim().toLowerCase(); draw(); } });
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-f],[data-self],[data-ed]'); if (!b) return; if (b.dataset.f) { V.f = b.dataset.f; V.q = ''; $('.iv-q', root).value = ''; return draw(); }
      const m = STATE.menu.find(x => x.id === (b.dataset.self || b.dataset.ed)); if (!m) return; if (b.dataset.ed) return recipeForm(m);
      if (!confirm(`"${m.name.trim()}" will be counted by itself: every sale takes 1 piece from the stock. Right for a bottle, a packet or a ready-made piece. Continue?`)) return;
      saving(b, async () => { const s = await selfIngredient(m); await M().updateDoc(M().doc(window.db, 'menu', m.id), { recipe: [step(s, 1, stationFor(m))], noStock: false }); toast('✅ Connected. Now count it once.'); });
    });
    draw(); return { root, tick() { if (root.isConnected) draw(); } };
  }
  async function selfIngredient(m) { const nm = m.name.trim(), old = S.ing.find(i => i.name.trim().toLowerCase() === nm.toLowerCase()); if (old) return old; const d = { name: nm, unit: 'pcs', low: null, pack: null }; return { id: (await M().addDoc(M().collection(window.db, 'ingredients'), { ...d, stock: 0, blockedStock: 0 })).id, ...d }; }
  const step = (i, qty, station, old) => ({ ingId: i.id, name: i.name, qty, unit: i.unit || 'pcs', station, action: old && old.station === station && old.action ? old.action : STATION[station] || 'Prepare' });

  function recipeForm(m) {
    const st0 = stationFor(m); let R = (m.recipe || []).map(s => ({ ...s, ing: s.ingId })), dirty = false; if (!R.length) R = [{ ing: '', qty: '', station: st0 }];
    const like = STATE.menu.filter(x => x.id !== m.id && (x.recipe || []).length), W = s => new Set(s.toLowerCase().split(/[^a-zঀ-৿]+/).filter(w => w.length > 2)), mine = W(m.name); like.forEach(x => { const o = W(x.name); x._s = [...mine].filter(w => o.has(w)).length * 2 + (x.category === m.category ? 1 : 0); }); like.sort((a, b) => b._s - a._s || a.name.localeCompare(b.name));
    const w = open(`<h3>${esc(m.name.trim())}</h3><p style="color:var(--text-muted);font-size:.84rem">What goes into one plate or glass?</p>${like.length ? `<label for="ivCopy">Same as another item</label><select id="ivCopy" class="iv-s"><option value="">Choose to copy its recipe</option>${like.map(x => `<option value="${x.id}">${esc(x.name.trim())}</option>`).join('')}</select>` : ''}<label>Ingredients</label><div class="st"></div><button class="iv-b" data-add>➕ One more ingredient</button>
      <div class="iv-end"><button class="iv-b" data-x>Cancel</button><button class="iv-b go" data-ok>Save recipe</button></div><div style="margin-top:14px;text-align:center"><button class="iv-b" data-off>${m.noStock ? 'It does need stock' : 'This item needs no stock'}</button></div>`);
    const box = $('.st', w);
    const draw = () => { box.innerHTML = R.map((s, k) => { const i = S.byId[s.ing]; return `<div class="iv-st"><select class="iv-s" data-k="${k}" data-p="ing" aria-label="Ingredient"><option value="">Choose</option>${s.ing && !i ? `<option value="${esc(s.ing)}" selected>⚠ ${esc(s.name)} (deleted)</option>` : ''}${S.ing.map(x => `<option value="${x.id}" ${x.id === s.ing ? 'selected' : ''}>${esc(x.name)} (${esc(x.unit || '')})</option>`).join('')}<option value="+">➕ New ingredient…</option></select><input class="iv-s" data-k="${k}" data-p="qty" inputmode="decimal" value="${esc(s.qty)}" placeholder="${i ? esc(i.unit) : 'Qty'}" aria-label="Quantity"><select class="iv-s stn" data-k="${k}" data-p="station" aria-label="Made at">${Object.keys(STATION).map(x => `<option ${x === s.station ? 'selected' : ''}>${x}</option>`).join('')}</select><button class="iv-b red" data-rm="${k}" aria-label="Remove">✕</button></div>`; }).join(''); }; draw();
    box.addEventListener('input', e => { const t = e.target; if (t.dataset.p === 'qty') { R[+t.dataset.k].qty = t.value; dirty = true; } });
    box.addEventListener('change', e => { const t = e.target, s = R[+t.dataset.k]; if (!s) return; if (t.dataset.p === 'station') s.station = t.value; if (t.dataset.p === 'ing') { if (t.value === '+') { const keep = R; return ingForm(null, '', x => { S.byId[x.id] = S.byId[x.id] || x; if (!S.ing.some(y => y.id === x.id)) S.ing.push(x); recipeForm(Object.assign({}, m, { recipe: keep.map(y => y === s ? { ...y, ingId: x.id, name: x.name } : { ...y, ingId: y.ing }) })); }); } s.ing = t.value; } dirty = true; draw(); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { R.splice(+b.dataset.rm, 1); dirty = true; draw(); } });
    $('[data-add]', w).onclick = () => { R.push({ ing: '', qty: '', station: R.length ? R[R.length - 1].station : st0 }); draw(); };
    const cp = $('#ivCopy', w); if (cp) cp.onchange = () => { const x = STATE.menu.find(y => y.id === cp.value); if (!x) return; if (dirty && !confirm('Replace what you wrote?')) { cp.value = ''; return; } R = x.recipe.map(s => ({ ...s, ing: s.ingId })); draw(); };
    const put = (data, msg) => async () => { await M().updateDoc(M().doc(window.db, 'menu', m.id), data); shut(); toast(msg); };
    $('[data-ok]', w).onclick = e => {
      const L = R.filter(s => s.ing || String(s.qty).trim()); if (L.some(s => !S.byId[s.ing])) return toast('Choose an ingredient on every line', 'error'); if (L.some(s => !(+String(s.qty).replace(',', '.') > 0))) return toast('Write how much of each', 'error');
      if (new Set(L.map(s => s.ing)).size !== L.length) return toast('The same ingredient is there twice', 'error'); if (!L.length && !confirm('Save without ingredients? Selling it will not lower the stock.')) return;
      saving(e.target, put({ recipe: L.map(s => step(S.byId[s.ing], r3(+String(s.qty).replace(',', '.')), s.station || st0, s)), noStock: false }, '✅ Recipe saved. New orders use it.'));
    };
    $('[data-off]', w).onclick = e => { if (!m.noStock && (m.recipe || []).length && !confirm('Remove its recipe? Selling it will not lower the stock any more.')) return; saving(e.target, put(m.noStock ? { noStock: false } : { noStock: true, recipe: [] }, '✅ Saved')); };
  }

  /* ═════════ Admin: report ═════════ */
  function reportPage(root) {
    css(); root.classList.add('iv'); const V = { from: daysAgo(6), to: daysAgo(0), rows: null, n: 0 };
    root.innerHTML = `<div class="iv-chips">${[['Today', 0], ['7 days', 6], ['30 days', 29]].map(x => `<button class="iv-chip" data-d="${x[1]}">${x[0]}</button>`).join('')}</div><div class="iv-2" style="margin-bottom:12px"><input type="date" class="iv-s" data-p="from" aria-label="From"><input type="date" class="iv-s" data-p="to" aria-label="To"></div><div class="b"></div>`;
    const box = $('.b', root);
    async function load() {
      $$('[data-p]', root).forEach(x => { x.value = V[x.dataset.p]; }); $$('[data-d]', root).forEach(b => b.classList.toggle('on', V.to === daysAgo(0) && V.from === daysAgo(+b.dataset.d))); if (V.from > V.to) { box.innerHTML = '<p class="iv-tip warn">The first date is after the second.</p>'; return; }
      const n = ++V.n; box.innerHTML = '<p style="padding:14px 0;color:var(--text-muted)">Loading…</p>';
      try {
        const [orders, logs] = await Promise.all([J.ordersBetween(V.from, V.to), logsBetween(V.from, V.to)]); if (n !== V.n) return;
        const L = J.ledger(orders, logs), now = V.to === daysAgo(0); V.rows = S.ing.map(i => { const x = L[i.id] || J.ledger([], []); const y = Object.assign({ in: 0, sold: 0, made: 0, waste: 0, diff: 0, set: 0 }, x); return { i, ...y, end: num(i.stock), start: r3(num(i.stock) - J.net(y)) }; }).filter(x => x.in || x.sold || x.made || x.waste || x.diff || x.set || now);
        const miss = V.rows.filter(x => x.diff < 0).length, c = x => x ? txt(x) : '';
        box.innerHTML = V.rows.length ? `<div class="iv-tip ${miss ? 'warn' : ''}">${miss ? `<b>${miss} ingredient${miss > 1 ? 's' : ''} came up short when counted.</b> Missing means the shelf had less than the bills explain: wrong recipe amounts, waste not written down, or food given without a bill.` : 'No shortage found by the counts in these days.'}</div><div class="iv-scroll"><table><tr><th>Ingredient</th>${now ? '<th>Now</th>' : ''}<th>Missing / extra</th><th>Sold</th><th>Stock in</th><th>Waste</th>${now ? '<th>At start</th>' : ''}</tr>${V.rows.map(x => `<tr><td>${esc(x.i.name)} <span style="color:var(--text-muted)">${esc(x.i.unit || '')}</span></td>${now ? `<td><b>${txt(x.end)}</b></td>` : ''}<td class="${x.diff < 0 ? 'out' : x.diff > 0 ? 'low' : ''}">${x.diff ? (x.diff < 0 ? '−' : '+') + txt(Math.abs(x.diff)) : ''}</td><td>${c(x.sold)}</td><td>${c(x.in)}</td><td>${c(x.waste + x.made)}</td>${now ? `<td>${txt(x.start + x.set)}</td>` : ''}</tr>`).join('')}</table></div><button class="iv-b" data-xl style="margin-top:12px">📊 Download Excel</button>` : '<p style="padding:14px 0;color:var(--text-muted)">Nothing happened in these days.</p>';
      } catch (e) { console.error(e); if (n === V.n) box.innerHTML = `<p class="iv-tip warn">${esc(plain(e))}</p>`; }
    }
    root.addEventListener('click', e => { const b = e.target.closest('[data-d],[data-xl]'); if (!b) return; if (b.dataset.d) { V.from = daysAgo(+b.dataset.d); V.to = daysAgo(0); return load(); } excel(); });
    root.addEventListener('change', e => { if (e.target.dataset.p && e.target.value) { V[e.target.dataset.p] = e.target.value; load(); } });
    function excel() { if (!_xlsxReady()) return; const now = V.to === daysAgo(0); _saveWorkbook([{ name: 'Inventory', rows: [['JUICE THERAPY — INVENTORY'], [`${V.from} to ${V.to}`], [], ['Ingredient', 'Unit', ...(now ? ['At start'] : []), 'Stock in', 'Sold', 'Made, not sold', 'Waste', 'Missing / extra', ...(now ? ['Now'] : [])], ...V.rows.map(x => [x.i.name, x.i.unit || '', ...(now ? [r3(x.start + x.set)] : []), x.in, r3(x.sold), r3(x.made), r3(x.waste), r3(x.diff), ...(now ? [x.end] : [])])], widths: [26, 10, 12, 12, 12, 14, 12, 14, 12] }], `Inventory_${V.from}_to_${V.to}.xlsx`); }
    load(); return { root, tick() { } };
  }
  async function logsBetween(from, to) { if (from >= daysAgo(45)) { await J.loadLogs(); return S.logs.filter(l => l.sday >= from && l.sday <= to); } const { collection, query, where, getDocs } = M(), out = []; await Promise.all(['stockLog', 'cashEntries'].map(async c => { try { (await getDocs(query(collection(window.db, c), where('sday', '>=', from), where('sday', '<=', to)))).forEach(d => out.push({ _id: d.id, ...d.data() })); } catch (e) { } })); return out.filter(l => l.type === 'stock'); }

  /* ═════════ mounting ═════════ */
  const reg = (key, v) => { S.views = S.views.filter(x => x.key !== key && x.root.isConnected); S.views.push(Object.assign(v, { key })); };
  J.openOutlet = () => { J.start(); const el = document.getElementById('stockPos'); if (el && !el._v) el._v = 1, reg('pos', stockPage(el, false)); else { J.loadLogs(); } J.loadOrders(7); };
  J.openAdmin = () => {
    J.start(); css(); const el = document.getElementById('stockAdmin'); if (!el) return;
    if (!el._v) {
      el._v = 1; el.innerHTML = '<div class="iv"><div class="iv-chips ivt"><button class="iv-chip on" data-t="stock">📦 Stock</button><button class="iv-chip" data-t="recipes">🔗 Recipes</button><button class="iv-chip" data-t="report">📊 Report</button></div><div class="ivp"></div></div>';
      $('.ivt', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) tab(b.dataset.t); };
      const tab = t => { $$('.ivt [data-t]', el).forEach(b => b.classList.toggle('on', b.dataset.t === t)); const p = document.createElement('div'); $('.ivp', el).replaceChildren(p); reg('adm', t === 'stock' ? stockPage(p, true) : t === 'recipes' ? recipesPage(p) : reportPage(p)); }; el._tab = tab; tab('stock');
    } else J.loadLogs();
    J.loadOrders(7);
  };
  css();
})();
