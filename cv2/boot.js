/* Juice Therapy — how the app opens.
   index.html paints a splash (#jts) straight away. This file decides when to leave it and how:
     customer home / delivery panel → the logo flies into the header and the purple screen folds up into the header
     login screen                   → the logo flies to its place on the login page and the white card rises
     staff / admin                  → a short fade, nothing to wait for
   It also gives the login screen its behaviour (busy button, inline errors, Enter key, staff switch).
   Loaded as a plain script after the main app code, so the wrapped functions exist and no sign-in has finished yet. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let el = $('#jts');
  const tpl = el ? el.cloneNode(true) : null;
  let t0 = 0, leaving = false, waitingFor = null;   // t0: when the scene started to move (0 = it has not yet)
  const OPEN = 3200;                                  // how long the opening plays before the app takes over
  const fast = document.documentElement.classList.contains('jts-fast');
  const ls = $('#loginScreen'), metaTC = $('meta[name=theme-color]');
  const tcPanel = window.__jtsTC || (metaTC && metaTC.content);
  const setTC = c => { if (metaTC && c) metaTC.content = c; };

  async function hold(ms) {
    if (!t0) { await window.__jtsGo; t0 = window.__jts0 || performance.now(); }
    const left = (fast ? 700 : calm ? 250 : ms) - (performance.now() - t0); if (left > 0) await sleep(left);
  }
  function gone() { document.documentElement.classList.remove('jts-boot'); if (el) el.remove(); el = null; leaving = false; waitingFor = null; }
  const anim = (n, k, o) => (n && n.animate) ? n.animate(k, Object.assign({ fill: 'forwards', easing: 'cubic-bezier(.62,0,.18,1)' }, o)) : null;

  // logoTo: the logo that will be on screen afterwards. fold: the header the purple area turns into (or null: just fade)
  async function leave(logoTo, fold) {
    if (!el || leaving) return; leaving = true;
    const root = el, logo = $('.jts-logo', root), bg = $('.jts-bg', root);
    root.style.pointerEvents = 'none';
    if (calm || !root.animate || !logoTo || !logo) {
      const a = anim(root, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease' }); if (a) await a.finished.catch(() => { }); return gone();
    }
    const from = logo.getBoundingClientRect(), to = logoTo.getBoundingClientRect(), D = 640;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2), sc = to.width / from.width;
    logoTo.style.visibility = 'hidden';
    const late = $('.jts-load', root); if (late) late.remove();   // the "slow network" note never flashes on the way out
    root.querySelectorAll('.jts-t').forEach(n => anim(n, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 200 }));
    root.querySelectorAll('.jts-drop,.jts-f').forEach(n => anim(n, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 }));
    anim($('.jts-juice', root), [{ transform: 'translateY(0)' }, { transform: 'translateY(105%)' }], { duration: 460, easing: 'cubic-bezier(.5,0,.8,.4)' });
    const fly = anim(logo, [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(${sc})` }], { duration: D });
    if (fold) {
      const f = fold.getBoundingClientRect(), W = innerWidth, H = innerHeight;
      anim(bg, [{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { clipPath: `inset(0px ${Math.max(0, W - f.right)}px ${Math.max(0, H - f.bottom)}px ${Math.max(0, f.left)}px round 0px 0px 28px 28px)` }], { duration: D });
      anim(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 170, delay: D - 60, easing: 'linear' });
    } else anim(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'linear' });   // same purple underneath
    const done = () => { logoTo.style.visibility = ''; };
    try { if (fly) await Promise.race([fly.finished, sleep(D + 400)]); } catch (e) { }
    done(); if (fold) await sleep(120); gone();
  }

  const shown = n => !!(n && n.offsetParent !== null || (n && getComputedStyle(n).position === 'fixed' && getComputedStyle(n).display !== 'none'));

  async function toCustomer() {
    if (!el) return; waitingFor = 'cust';
    const t = performance.now();
    for (;;) {   // open on a filled page: menu in, or the delivery panel; never wait more than 3.5 s
      if (shown($('#jtr'))) break;
      const cv = $('#cv2');
      if (shown(cv) && (cv.querySelector('.list .item') || performance.now() - t > 3500)) break;
      if (performance.now() - t > 9000) return leave(null);
      await sleep(60);
    }
    await hold(el && el.classList.contains('cover') ? 1100 : OPEN);
    if (waitingFor !== 'cust') return;
    const rider = shown($('#jtr')), root = rider ? $('#jtr') : $('#cv2');
    if (!rider) { root.scrollTop = 0; root.classList.add('enter'); setTimeout(() => root.classList.remove('enter'), 1500); }
    leave($('.lg', root), $(rider ? '.hd' : '.brandHd', root));
  }
  async function toLogin() {
    if (!el) return; waitingFor = 'login';
    await hold(OPEN); if (waitingFor !== 'login') return;
    ls.classList.remove('hidden'); ls.classList.add('jl-in'); setTimeout(() => ls.classList.remove('jl-in'), 1100);
    leave($('.jl-logo', ls), null);
  }
  async function toStaff() {
    if (!el) return; waitingFor = 'staff';
    await hold(900); if (waitingFor === 'staff') leave(null);
  }

  // the same purple screen, shown briefly between "Continue" and the home page
  function cover(name) {
    if (el || !tpl) return;
    el = tpl.cloneNode(true); el.classList.add('cover', 'go'); t0 = performance.now(); leaving = false;
    const big = $('.jts-n', el), small = $('.jts-o', el), first = String(name || '').trim().split(/\s+/)[0];
    if (big && first) big.textContent = 'Welcome, ' + first; if (small && first) small.textContent = 'Opening the menu';
    document.body.appendChild(el);
  }

  // ── hooks into the existing app ──
  const oShow = window.showPanel;
  window.showPanel = function (id) {
    let viaLogin = false;
    if (id === 'customerPanel') { const u = typeof STATE !== 'undefined' && STATE.user; viaLogin = !el && !ls.classList.contains('hidden'); if (!el) cover(u && u.name); setTC('#34194f'); }
    else if (id === 'adminPanel' || id === 'outletPanel') setTC(tcPanel);
    const r = oShow.apply(this, arguments);
    if (viaLogin && !calm) {   // the login page stays behind the purple screen while it fades in; its white card slides away
      ls.classList.remove('hidden'); ls.classList.add('jl-bye');
      setTimeout(() => { ls.classList.add('hidden'); ls.classList.remove('jl-bye'); }, 420);
    }
    if (id === 'customerPanel') toCustomer(); else toStaff();
    return r;
  };
  const oLock = window.showOutletLock;
  if (oLock) window.showOutletLock = function () { const r = oLock.apply(this, arguments); setTC(tcPanel); toStaff(); return r; };

  // ── login screen ──
  const phone = $('#custPhoneLogin'), go = $('#jlGo'), sgo = $('#jlStaffGo');
  const err = (id, t, field) => { const e = $(id); if (e) e.textContent = t || ''; if (field) { field.classList.remove('bad'); if (t) { void field.offsetWidth; field.classList.add('bad'); } } };
  const sync = () => document.body.classList.toggle('jl-on', !ls.classList.contains('hidden'));
  new MutationObserver(sync).observe(ls, { attributes: true, attributeFilter: ['class'] }); sync();

  const oMode = window.setLoginMode;
  window.setLoginMode = function (m) { oMode.apply(this, arguments); try { localStorage.setItem('jt_login_mode', m); } catch (e) { } err('#jlErr', ''); err('#jlStaffErr', ''); };
  let mode = 'customer'; try { mode = localStorage.getItem('jt_login_mode') || 'customer'; } catch (e) { }
  oMode(mode === 'staff' ? 'staff' : 'customer');   // outlet devices come back to the staff form by themselves

  const oCust = window.loginCustomer;
  window.loginCustomer = async function () {
    const n = phone.value.replace(/\D/g, '').slice(-10), box = phone.closest('.jl-f');
    if (n.length !== 10) { err('#jlErr', 'Enter your 10-digit phone number', box); phone.focus(); return; }
    err('#jlErr', '', box); go.classList.add('busy'); phone.blur();
    try { return await oCust.apply(this, arguments); } finally { go.classList.remove('busy'); }
  };
  const oStaff = window.loginStaff;
  window.loginStaff = async function () {
    const em = $('#staffEmail'), pw = $('#staffPass');
    if (!em.value.trim() || !pw.value) { err('#jlStaffErr', 'Enter your email and password', (em.value.trim() ? pw : em).closest('.jl-f')); return; }
    err('#jlStaffErr', ''); sgo.classList.add('busy');
    try { return await oStaff.apply(this, arguments); } finally { sgo.classList.remove('busy'); }
  };
  phone.addEventListener('input', () => { err('#jlErr', '', phone.closest('.jl-f')); });
  phone.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); window.loginCustomer(); } });
  $('#staffEmail').addEventListener('keydown', e => { if (e.key === 'Enter') $('#staffPass').focus(); });
  $('#staffPass').addEventListener('keydown', e => { if (e.key === 'Enter') window.loginStaff(); });
  $('#jlEye').addEventListener('click', e => { const p = $('#staffPass'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; e.currentTarget.textContent = on ? 'Hide' : 'Show'; });
  const nm = $('#newCustName'); if (nm) nm.addEventListener('keydown', e => { if (e.key === 'Enter') window.saveCustomerName(); });

  // install chip: shown only while the app's own install button would be
  const inst = $('#jlInst'), src = () => ['pwaInstallBtn', 'iosInstallBtn'].map(i => document.getElementById(i)).find(b => b && !b.classList.contains('hidden'));
  inst.addEventListener('click', () => { const b = src(); if (b) b.click(); });
  setInterval(() => { if (document.body.classList.contains('jl-on')) inst.hidden = !src(); }, 800);

  window.JTBoot = { login: toLogin };
})();
