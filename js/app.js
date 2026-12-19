/* بداية | التطبيق الرئيسي */
(() => {
  const { icon, esc, $, $$, toast, sheet, closeSheets, confirmBox, shareText, copyText } = UI;
  const app = $('#app');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const now = new Date();
  let role = null;               // 'manager' | 'worker'
  let tab = 'home';              // home | workers | settings
  let workerTab = 'account';     // account | settings (العامل)
  let openWorkerId = null;       // حساب عامل مفتوح عند المدير
  let workerView = null;         // {name, data} للعامل
  let y = now.getFullYear(), m = now.getMonth();
  let attDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let cloudState = { ok: false, user: null, msg: 'جاري التحميل…' };
  let cloudRequests = [];
  let newReqKeys = new Set();    // طلبات جديدة لسه المدير ما فتحهاش
  let reqPollTimer = null;
  const MANAGER_EMAIL = 'bedaya@shoghl.local';
  const MANAGER_USERNAME = 'bedaya';
  const APP_VERSION = '1.29'; // تتحدث مع كل إصدار
  const SHIFTS = [['morning','وردية الصبح'],['evening','وردية العصر'],['night','وردية الليل'],['supervisor','المشرفين']];
  const shiftLabel = k => (SHIFTS.find(x => x[0] === k) || [])[1] || '';
  const shiftOptions = sel => `<option value="">من غير وردية</option>` + SHIFTS.map(([k,l]) => `<option value="${k}" ${sel===k?'selected':''}>${l}</option>`).join('');
  let managerEmail = '';

  /* المظهر: تلقائي / فاتح / غامق (بيتحفظ على الجهاز) */
  const themePref = () => {
    const t = (Store.look.get() || {}).theme;
    return ['auto', 'light', 'dark'].includes(t) ? t : 'auto';
  };
  function applyTheme() {
    const pref = themePref();
    const dark = pref === 'dark' ||
      (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#171310' : '#1b1713';
  }
  applyTheme();
  document.addEventListener('click', e => {
    const img = e.target.closest && e.target.closest('img.avatar');
    if (!img || img.closest('#myPhoto')) return;
    const row = img.closest('[data-wid]');
    const w = row ? Store.worker(row.dataset.wid) : null;
    UI.photoZoom(img.src, w ? w.name : (img.dataset.name || ''));
  });
  try {
    matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => { if (themePref() === 'auto') applyTheme(); });
  } catch (e) {}
  function setTheme(pref) {
    Store.look.set({ ...(Store.look.get() || {}), theme: pref });
    applyTheme();
  }
  /* صف التحقق من التحديث (مشترك مدير/عامل) */
  const updateRowHTML = () =>
    `<button class="menu-row" id="sUpdate"><span class="oi">${icon('undo')}</span>التحقق من التحديث<span class="hint" id="appVer" style="margin-inline-start:auto"></span></button>`;
  function bindUpdateRow() {
    const verEl = $('#appVer');
    if (verEl) {
      try {
        if (window.AndroidBridge && window.AndroidBridge.getAppVersion)
          verEl.textContent = 'نسخة ' + window.AndroidBridge.getAppVersion();
      } catch (e) {}
      if (!verEl.textContent) verEl.textContent = 'نسخة ' + APP_VERSION;
    }
    const b = $('#sUpdate');
    if (b) b.onclick = () => {
      try {
        if (window.AndroidBridge && window.AndroidBridge.checkUpdate) {
          toast('بيدوّر على تحديث…');
          window.AndroidBridge.checkUpdate();
          return;
        }
      } catch (e) {}
      toast('التحديث من التطبيق نفسه');
    };
  }

  /* إشعار للعامل عند أي تغيير في حسابه (بيتدمج لنفس اليوم/النوع) */
  function notifyWorker(w, text, nkey) {
    if (!w || !w.data) return;
    w.data.notifications = w.data.notifications || [];
    if (nkey) {
      const today = Calc.todayKey();
      const ex = w.data.notifications.find(n => n.key === nkey && new Date(n.t).toDateString() === new Date().toDateString());
      if (ex) { ex.text = text; ex.t = Date.now(); return; }
    }
    w.data.notifications.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, t: Date.now(), key: nkey || '' });
    w.data.notifications = w.data.notifications.slice(-60);
  }

  /* جسر إشعارات الأندرويد الخلفية (بيشتغل جوه الـAPK بس) */
  const androidNotify = state => {
    try {
      if (window.AndroidBridge) window.AndroidBridge.setNotifyState(JSON.stringify(state));
    } catch (e) {}
  };
  const lockedMonth = (w, k) => Calc.isPaid(w.data, k || monthKey());
  function toastUndo(msg) {
    toast(msg, Store.canUndo() ? { label: 'تراجع', fn: doUndo } : null);
  }
  function doUndo() {
    if (Store.undo()) { render(); toast('اترجع ✓'); }
  }


  /* جسر السحابة */
  window.__mgr = {
    role: () => role,
    getRoot: () => Store.root,
    setRoot: o => { Store.replace(o); if (role === 'manager') render(); },
    reset: () => { Store.clear(); Store.session.set(null); },
    ui: s => { cloudState = s; const el = $('#cloudMsg'); if (el) el.textContent = s.msg;
      const o = $('#clOut');
      if (o) o.classList.toggle('hide', !s.user && !managerEmail); },
    onManagerAuth: u => {
      if (!u || String(u.email || '').toLowerCase() !== MANAGER_EMAIL) return;
      managerEmail = MANAGER_EMAIL;
      if (role === null) enterManager();
      else if (role === 'manager') Store.session.set({ role: 'manager', email: MANAGER_EMAIL });
    },
    busy: UI.busy, busyOff: UI.busyOff,
    onCloudRequests: list => { cloudRequests = list || []; checkNewRequests(true); }
  };
  Store.onSave(root => {
    if (role !== 'manager') return;
    if (window.cloudPush) window.cloudPush();
    if (window.cloudPublish) window.cloudPublish(root);
  });
  const sha256hex = async str => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  };
  window.sha256hex = sha256hex;
  window.normName = Store.normName;

  const monthKey = () => Calc.monthKey(y, m);
  const dateKey = d => Calc.monthKey(d.getFullYear(), d.getMonth()) + '-' + d.getDate();
  const isoDate = d => Calc.monthKey(d.getFullYear(), d.getMonth()) + '-' + String(d.getDate()).padStart(2, '0');
  const attKey = () => dateKey(attDate);
  const isAttToday = () => attKey() === Calc.todayKey();
  const payroll = () => Store.workers().reduce((t, w) => t + Calc.month(w.data, monthKey()).net, 0);
  function payrollParts() {
    const k = monthKey(); let base = 0, otp = 0, adv = 0, bonus = 0, deduct = 0, paid = 0, net = 0;
    Store.workers().forEach(w => {
      const c = Calc.month(w.data, k);
      base += c.base; otp += c.otp; adv += c.adv; bonus += c.bonus; deduct += c.deduct; net += c.net;
      if (c.paid) paid += c.net;
    });
    return { base, otp, adv, bonus, deduct, paid, remaining: net - paid, net };
  }
  /* صور العمال: كاش الجهاز + جلب من السحابة */
  const photoFor = w => Store.photos.get(w.name, w.code);
  let photoFetchKey = '';
  async function fetchPhotos() {
    if (!window.cloudFetchPhoto) return;
    const list = role === 'manager' ? Store.workers()
      : role === 'worker' && workerView ? [{ name: workerView.name, code: workerCreds().code }] : [];
    const key = list.map(w => Store.photos.key(w.name, w.code)).join(',');
    if (!list.length || key === photoFetchKey) return;
    photoFetchKey = key;
    let changed = false;
    await Promise.all(list.map(async w => {
      try {
        const p = await window.cloudFetchPhoto(w.name, w.code);
        if (Store.photos.valid(p) && p !== Store.photos.get(w.name, w.code)) {
          Store.photos.set(w.name, w.code, p); changed = true;
        }
      } catch (e) {}
    }));
    if (changed) render();
  }
  /* مفتاح ثابت للطلب: نفس الطلب ممكن يوصل محلي وسحابي فما يتكررش */
  const reqKey = r => [Store.normName(r.name), r.kind, Number(r.amt) || 0,
    r.date || '', String(r.note || '').trim()].join('|');
  const pendingRequests = () => {
    const seen = new Set(), out = [];
    [...Store.requests.get(), ...cloudRequests].forEach(r => {
      if (!r || r.status !== 'pending') return;
      const k = reqKey(r);
      if (seen.has(k)) return;
      seen.add(k); out.push(r);
    });
    return out;
  };
  const reqText = r => (r.name || 'عامل') + ' · ' + (r.kind === 'advance'
    ? 'طلب سلفة ' + Calc.fmt(r.amt) + ' جنيه'
    : 'طلب إجازة ' + (r.date || ''));
  function browserNotify(title, body, tag) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = { body, tag, icon: 'icon-192.png', badge: 'favicon-32.png', dir: 'rtl', lang: 'ar' };
    const plain = () => { try { new Notification(title, opts); } catch (e) {} };
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, rej) => setTimeout(rej, 400))
        ]).then(reg => {
          if (reg && reg.showNotification) return reg.showNotification(title, opts);
          plain();
        }).catch(plain);
      } else plain();
    } catch (e) { plain(); }
  }
  /* إشعار فوري للمدير أول ما عامل يبعت طلب سلفة أو إجازة */
  function checkNewRequests(renderIfNone) {
    if (role !== 'manager') return;
    const seen = new Set(Store.reqSeen.get());
    const fresh = pendingRequests().filter(r => !seen.has(reqKey(r)));
    if (!fresh.length) { if (renderIfNone && !openWorkerId) render(); return; }
    fresh.forEach(r => { seen.add(reqKey(r)); newReqKeys.add(reqKey(r)); });
    Store.reqSeen.set([...seen]);
    androidNotify({ mode: 'manager', lastReqT: Math.max(0, ...pendingRequests().map(r => Number(r.t) || 0)) });
    if (!openWorkerId) render();
    const msg = fresh.length === 1 ? '🔔 طلب جديد: ' + reqText(fresh[0])
      : '🔔 ' + Calc.fmt(fresh.length) + ' طلبات جديدة من العمال';
    toast(msg, { label: 'شوف الطلبات', fn: openRequests });
    fresh.forEach(r => browserNotify('طلب جديد من العمال', reqText(r), 'req-' + reqKey(r)));
    try { navigator.vibrate && navigator.vibrate(120); } catch (e) {}
  }
  function startReqWatch() {
    stopReqWatch();
    checkNewRequests();
    /* المحلي: تبويب/جهاز تاني على نفس المتصفح + فحص دوري، والسحابي onSnapshot */
    reqPollTimer = setInterval(checkNewRequests, 3000);
  }
  function stopReqWatch() {
    if (reqPollTimer) clearInterval(reqPollTimer);
    reqPollTimer = null;
  }
  addEventListener('storage', e => {
    if (e.key === 'shoghl_mgr_requests') checkNewRequests();
  });

  /* ---------- تسجيل الدخول ---------- */
  function renderLogin() {
    role = null; openWorkerId = null; workerView = null;
    app.className = 'no-nav';
    app.innerHTML = `<div class="view login" id="entry">
      <div class="logo" id="eLogo"><img src="logo.png" alt="بداية"></div>
      <h1 id="eTitle">بداية</h1>
      <div class="field"><label>الاسم</label><div class="input"><input id="eName" type="text" autocomplete="username" placeholder="اسم العامل"></div></div>
      <div class="field"><label>الكود</label><div class="input"><input id="eCode" type="text" autocomplete="current-password" placeholder="الكود" style="direction:ltr;text-align:end"></div></div>
      <div class="err" id="eErr"></div>
      <button class="btn accent" id="eLogin">دخول</button>
    </div>`;
    $('#eLogin').onclick = workerLogin;
    $('#eCode').addEventListener('keydown', e => { if (e.key === 'Enter') workerLogin(); });
    /* تركاية مخفية: خمس دوسات بسرعة على الشعار أو العنوان تفتح دخول المدير */
    let taps = [];
    const secretTap = () => {
      const t = Date.now();
      taps = taps.filter(x => t - x < 2000);
      taps.push(t);
      if (taps.length >= 5) { taps = []; openManagerLogin(); }
    };
    $('#eLogo').addEventListener('click', secretTap);
    $('#eTitle').addEventListener('click', secretTap);
  }
  function enterManager() {
    photoFetchKey = '';
    managerEmail = MANAGER_EMAIL;
    role = 'manager'; tab = 'home'; openWorkerId = null;
    Store.session.set({ role: 'manager', email: MANAGER_EMAIL });
    Store.autoBackups.daily();
    closeSheets();
    render();
    startReqWatch();
    checkPaydayReminder();
  }
  function openManagerLogin() {
    sheet(`<h2>${icon('lock')} دخول المدير</h2>
      <div class="field"><label>اسم المستخدم</label>
        <div class="input"><input id="mgrUser" type="text" autocomplete="username" placeholder="bedaya" style="direction:ltr;text-align:end"></div></div>
      <div class="field"><label>كلمة السر</label>
        <div class="input"><input id="mgrPass" type="password" autocomplete="current-password" placeholder="كلمة السر" style="direction:ltr;text-align:end"></div></div>
      <div class="err" id="mgrErr"></div>
      <button class="btn accent" id="mgrGo">دخول</button>
      <button class="btn ghost" id="mgrBack" style="margin-top:8px">رجوع</button>`, el => {
      $('#mgrBack', el).onclick = closeSheets;
      $('#mgrUser', el).focus();
      const go = async () => {
        const user = $('#mgrUser', el).value.trim().toLowerCase();
        const pass = $('#mgrPass', el).value;
        const err = $('#mgrErr', el);
        if (!user || !pass) { err.textContent = 'اكتب اسم المستخدم وكلمة السر'; return; }
        if (user !== MANAGER_USERNAME.toLowerCase()) { err.textContent = 'الحساب ده مش حساب المدير'; return; }
        if (!window.cloudManagerSignIn) { err.textContent = 'لازم نت أول مرة عشان تسجل دخول'; return; }
        err.textContent = '';
        const btn = $('#mgrGo', el); btn.disabled = true; btn.textContent = 'جاري الدخول…';
        try {
          const u = await window.cloudManagerSignIn(MANAGER_EMAIL, pass);
          if (!u || String(u.email || '').toLowerCase() !== MANAGER_EMAIL) {
            err.textContent = 'الحساب ده مش حساب المدير'; return;
          }
          enterManager();
        } catch (e) {
          err.textContent = e && e.code === 'manager/not-allowed' ? 'الحساب ده مش حساب المدير'
            : e && /network/.test(e.code || '') ? 'لازم نت أول مرة عشان تسجل دخول'
            : 'اسم المستخدم أو كلمة السر غلط';
        } finally { btn.disabled = false; btn.textContent = 'دخول'; }
      };
      $('#mgrGo', el).onclick = go;
      $('#mgrPass', el).addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      $('#mgrUser', el).addEventListener('keydown', e => { if (e.key === 'Enter') $('#mgrPass', el).focus(); });
    });
  }
  async function managerLogout() {
    androidNotify({ mode: '' });
    stopReqWatch();
    newReqKeys.clear();
    Store.session.set(null);
    managerEmail = '';
    role = null; openWorkerId = null;
    closeSheets();
    renderLogin();
    if (window.cloudSignOut) { try { await window.cloudSignOut(); } catch (e) {} }
  }

  async function workerLogin() {
    const name = Store.normName($('#eName').value);
    const code = $('#eCode').value.trim().toUpperCase();
    const err = $('#eErr');
    if (!name || !code) { err.textContent = 'اكتب الاسم والكود'; return; }
    err.textContent = '';
    /* نفس الجهاز */
    const local = Store.findByLogin(name, code);
    if (local) return enterWorker({ name: local.name, data: local.data }, name, code);
    /* من موبايل العامل عبر السحابة */
    if (window.cloudFetchWorker) {
      UI.busy('جاري الدخول…');
      try {
        const view = await window.cloudFetchWorker(name, code);
        UI.busyOff();
        if (view) return enterWorker(view, name, code);
      } catch (e) { UI.busyOff(); }
    }
    /* آخر نسخة محفوظة على الموبايل */
    const cache = Store.workerCache.get();
    if (cache && Store.normName(cache.name) === name && String(cache.code).toUpperCase() === code) {
      return enterWorker({ name: cache.name, data: Store.normData(cache.data) }, name, code);
    }
    err.textContent = 'الاسم أو الكود غلط';
  }

  function enterWorker(view, name, code) {
    photoFetchKey = '';
    role = 'worker';
    workerView = { name: view.name, data: Store.normData(view.data) };
    Store.workerCache.set({ name: view.name, code, data: workerView.data });
    Store.session.set({ role: 'worker', name, code });
    sha256hex(Store.normName(name) + '|' + String(code).trim().toUpperCase()).then(hash => {
      androidNotify({ mode: 'worker', hash, projectId: window.cloudProjectId || 'shoghl-a',
        lastNotifT: Math.max(0, ...(workerView.data.notifications || []).map(n => Number(n.t) || 0)) });
    }).catch(() => {});
    render();
  }

  /* ---------- هيكل المدير ---------- */
  const TABS = [
    ['home', 'الرئيسية', 'home'], ['workers', 'العمال', 'users'],
    ['settings', 'الإعدادات', 'gear']
  ];
  function renderManager() {
    app.className = '';
    if (openWorkerId) {
      const w = Store.worker(openWorkerId);
      app.innerHTML = '<div id="acctRoot"></div>' + bottomNav();
      Account.render($('#acctRoot'), {
        name: w.name, data: w.data, y, m, photo: photoFor(w),
        onChange: () => Store.save(),
        onNotify: (text, nkey) => notifyWorker(w, text, nkey),
        onBack: () => { openWorkerId = null; render(); }
      });
      bindNav();
      return;
    }
    const body = tab === 'home' ? homeHTML()
      : tab === 'workers' ? workersHTML()
      : settingsHTML();
    app.innerHTML = `<div class="view">
      <div class="topbar"><div class="logo"><img src="logo.png" alt="بداية"></div><div class="brand">بداية</div>
      <div class="sp"></div>
      ${Store.canUndo() ? `<button class="text-btn" id="mgrUndo">${icon('undo')} تراجع</button>` : ''}
      <button class="text-btn" id="mgrOut">خروج</button></div>
      ${body}</div>` + bottomNav();
    bindNav();
    $('#mgrOut').onclick = managerLogout;
    const undoBtn = $('#mgrUndo'); if (undoBtn) undoBtn.onclick = doUndo;
    bindManager();
  }
  function bottomNav() {
    return `<nav class="bottom-nav"><div class="inner">${TABS.map(([id, label, ic]) =>
      `<button data-tab="${id}" aria-label="${label}" class="${tab === id && !openWorkerId ? 'on' : ''}">${icon(ic)}</button>`).join('')}</div></nav>`;
  }
  function bindNav() {
    $$('.bottom-nav [data-tab]').forEach(b => b.onclick = () => {
      tab = b.dataset.tab; openWorkerId = null; render();
      window.scrollTo({ top: 0 });
    });
  }
  function monthNavHTML() {
    return `<div class="month-nav">
      <button data-mnav="1" aria-label="الشهر اللي بعده">${icon('right')}</button>
      <b>${Calc.MONTHS[m]} ${y}</b>
      <button data-mnav="-1" aria-label="الشهر اللي قبله">${icon('left')}</button></div>`;
  }
  function moneyHTML() {
    return `<section class="money rise d2">
      <div class="money-head"><div class="lbl">إجمالي مرتبات ${Calc.MONTHS[m]}</div>${monthNavHTML()}</div>
      <div class="big"><span id="dashTotal">٠</span> <small>جنيه</small></div>
    </section>`;
  }
  function quickAddHTML() {
    return `<div class="sec-head"><h2>عامل جديد</h2></div>
    <section class="card rise d1">
      <div class="quick-add">
        <div class="input"><input id="qaName" type="text" placeholder="اسم العامل"></div>
        <div class="input"><input id="qaRate" type="number" inputmode="numeric" min="0" placeholder="سعر اليوم"></div>
        <div class="input"><select id="qaShift">${shiftOptions('')}</select></div>
        <button class="btn accent" id="qaAdd">إضافة عامل</button>
      </div>
      <div id="qaResult"></div>
    </section>`;
  }
  function attendanceRowsHTML() {
    const tk = attKey();
    const rowHTML = (w, i) => {
      const v = w.data.days[tk] || '';
      const label = { w: 'حضر', h: 'نص يوم', s: 'واقف', a: 'غاب', l: 'إجازة' }[v] || 'لسه ما اتسجلش';
      const lk = lockedMonth(w, tk.slice(0, 7));
      return `<div class="attrow" data-wid="${w.id}" style="animation-delay:${Math.min(i * 50, 300)}ms">
        <div class="attrow-top"><span class="name-wrap">${UI.avatar(w.name, 'sm', photoFor(w))}<span class="name">${esc(w.name)}</span></span>
        <span class="st ${v ? 'done' : ''}">${lk ? '🔒 ' : ''}${label}</span></div>
        <div class="status-grid">${Account.STATUS.map(([s, l, ic]) =>
          `<button data-s="${s}" class="${v === s ? 'on' : ''}">${icon(ic)}${l}</button>`).join('')}</div>
        <div class="ot-row"><button class="chip-btn adv" data-adv>سلفة</button><span>إضافي</span>
          <div class="stepper"><button data-ot="-1">−</button><b>${Calc.fmt(w.data.ot[tk] || 0)}</b><button data-ot="1">+</button></div></div>
      </div>`;
    };
    const all = Store.workers();
    if (!all.some(w => w.shift)) return all.map(rowHTML).join('');
    const groups = [...SHIFTS, ['', 'من غير وردية']];
    return groups.map(([k, label]) => {
      const list = all.filter(w => (w.shift || '') === k);
      if (!list.length) return '';
      const present = list.filter(w => ['w','h'].includes(w.data.days[tk])).length;
      return `<div class="shift-head"><b>${label}</b><span>${Calc.fmt(present)}/${Calc.fmt(list.length)} حضروا</span></div>` + list.map(rowHTML).join('');
    }).join('');
  }
  function workerRowsHTML(list) {
    const k = monthKey();
    if (!list.length) return '<div class="empty">مفيش عمال</div>';
    return list.map((w, i) => {
      const c = Calc.month(w.data, k);
      return `<div class="wrow ${w.id === Store.root.activeId ? 'active' : ''}" data-wid="${w.id}" style="animation-delay:${Math.min(i * 50, 300)}ms">
        <div class="wrow-top"><span class="name-wrap">${UI.avatar(w.name, '', photoFor(w))}<span class="name">${esc(w.name)}</span>${c.paid ? '<span class="paid-tag">اتقبض</span>' : ''}</span>
        <span class="net">${Calc.fmt(c.net)} <small>جنيه صافي</small></span>
        <span class="move-btns"><button class="move-btn" data-move="-1" aria-label="طلّع ${esc(w.name)} لفوق" ${i === 0 ? 'disabled' : ''}>▲</button><button class="move-btn" data-move="1" aria-label="نزّل ${esc(w.name)} لتحت" ${i === list.length - 1 ? 'disabled' : ''}>▼</button></span></div>
        <div class="meta"><span>الكود</span><span class="code">${esc(w.code)}</span>
          ${w.shift ? `<span>· ${shiftLabel(w.shift)}</span>` : ''}<span>· سعر اليوم ${Calc.fmt(c.s.rate)} · حضر ${Calc.fmt(c.w)}${c.h ? ' (+' + Calc.fmt(c.h) + ' نص)' : ''} · واقف ${Calc.fmt(c.sp)}${c.lv ? ' · إجازة ' + Calc.fmt(c.lv) : ''} · غاب ${Calc.fmt(c.a)}${c.oh ? ' · إضافي ' + Calc.fmt(c.oh) + 'س' : ''}${c.bonus ? ' · مكافآت ' + Calc.fmt(c.bonus) : ''}${c.deduct ? ' · خصومات ' + Calc.fmt(c.deduct) : ''}${c.adv ? ' · سلف ' + Calc.fmt(c.adv) : ''}</span></div>
        ${c.adv > c.gross && c.adv > 0 ? '<div class="warn" style="margin-top:9px">⚠️ السلف أكبر من إجمالي الشهر</div>' : ''}
        <div class="acts">
          <button class="chip-btn open" data-act="open">فتح الحساب</button>
          <button class="chip-btn adv" data-act="adv">سلفة</button>
          <button class="chip-btn ${c.paid ? 'paid-on' : ''}" data-act="paid">${c.paid ? 'إلغاء القبض' : 'تم القبض'}</button>
          <button class="chip-btn" data-act="edit">تعديل</button>
          <button class="chip-btn del" data-act="del">حذف</button>
        </div></div>`;
    }).join('');
  }
  function paydayDaysLeft() {
    const t = new Date();
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    return last - t.getDate();
  }
  function checkPaydayReminder() {
    if (role !== 'manager') return;
    const left = paydayDaysLeft();
    if (left > 2) return;
    const key = 'payday-' + Calc.monthKey(now.getFullYear(), now.getMonth());
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch (e) {}
    const msg = left === 0 ? 'النهاردة آخر الشهر، القبض قرب' : 'القبض قرب، فاضل ' + Calc.fmt(left) + (left === 1 ? ' يوم' : ' يومين') + ' على آخر الشهر';
    toast('🔔 ' + msg);
    browserNotify('تنبيه القبض', msg, key);
  }
  function homeHTML() {
    const title = isAttToday() ? 'حضور النهاردة'
      : 'حضور ' + Calc.fmt(attDate.getDate()) + ' ' + Calc.MONTHS[attDate.getMonth()];
    const reqList = pendingRequests();
    const reqs = reqList.length;
    const newReqs = reqList.filter(r => newReqKeys.has(reqKey(r))).length;
    const pdLeft = paydayDaysLeft();
    const pdBanner = pdLeft <= 2 ? `<div class="banner">${icon('bell')} ${pdLeft === 0 ? 'النهاردة آخر الشهر، القبض قرب' : 'القبض قرب، فاضل ' + Calc.fmt(pdLeft) + (pdLeft === 1 ? ' يوم' : ' يومين') + ' على آخر الشهر'}</div>` : '';
    return `${moneyHTML()}${pdBanner}${reqs ? `<button class="banner req" id="reqStrip">${icon('bell')} طلبات العمال · ${Calc.fmt(reqs)} طلب مستني${newReqs ? `<span class="req-new">${Calc.fmt(newReqs)} جديد</span>` : ''}</button>` : ''}
      <section class="today-head rise">
        <div class="today-top">
          <h2 id="attTitle">${title}</h2>
          <div class="day-nav">
            <button id="dayNext" aria-label="اليوم اللي بعده" ${isAttToday() ? 'disabled' : ''}>${icon('right')}</button>
            <button id="dayPrev" aria-label="اليوم اللي قبله">${icon('left')}</button>
          </div>
        </div>
        <button class="btn mark-all" id="markAll">${icon('check')} الكل حضر</button>
      </section>
      <div id="homeAttList" class="att-sheet rise d1">${attendanceRowsHTML() || '<div class="empty">مفيش عمال</div>'}</div>`;
  }
  function workersHTML() {
    const k = monthKey();
    const paidN = Store.workers().filter(w => Calc.isPaid(w.data, k)).length;
    return `<div class="workers-head rise"><h2>العمال</h2>
      <span class="hint">${Calc.fmt(Store.workers().length)} عامل${paidN ? ' · ' + Calc.fmt(paidN) + ' اتقبضوا' : ''}</span></div>
      ${quickAddHTML()}
      ${Store.workers().length ? `<button class="btn ghost" id="bulkAdj" style="margin-bottom:12px">${icon('gift')} مكافأة / خصم لعدة عمال</button>` : ''}
      <div id="homeWList" class="wlist rise d1">${workerRowsHTML(Store.workers())}</div>`;
  }
  /* حالة إشعارات الطلبات: جوه التطبيق من الأندرويد، وفي المتصفح من Notification */
  function reqNotifStateText() {
    try {
      if (window.AndroidBridge && window.AndroidBridge.getNotifyPermission) {
        const p = window.AndroidBridge.getNotifyPermission();
        return p === 'granted' ? 'مفعّلة ✓' : p === 'denied' ? 'مقفولة من إعدادات الموبايل' : 'فعّلها';
      }
    } catch (e) {}
    if (window.AndroidBridge) return 'مفعّلة ✓';
    return !('Notification' in window) ? 'مش متاحة'
      : Notification.permission === 'granted' ? 'مفعّلة ✓'
      : Notification.permission === 'denied' ? 'مقفولة من المتصفح' : 'فعّلها';
  }
  function settingsHTML() {
    return `<div class="sec-head" style="margin-top:4px"><h2>الإعدادات</h2></div>
    <div class="menu-list">
      <button class="menu-row" id="sSummary"><span class="oi">${icon('doc')}</span>ملخص كل العمال<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sBackup"><span class="oi">${icon('save')}</span>نسخة احتياطية<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sCloud"><span class="oi">${icon('cloud')}</span>الحساب والمزامنة<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sXlsx"><span class="oi">${icon('doc')}</span>كشف مرتبات Excel<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sAutoBk"><span class="oi">${icon('save')}</span>نسخ تلقائية يومية<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sReqNotif"><span class="oi">${icon('bell')}</span>إشعارات طلبات العمال<span class="hint" id="reqNotifState" style="margin-inline-start:auto">${reqNotifStateText()}</span></button>
      ${updateRowHTML()}
    </div>`;
  }

  function bindManager() {
    UI.countUp($('#dashTotal'), payroll());
    $$('[data-mnav]').forEach(b => b.onclick = () => {
      m += Number(b.dataset.mnav);
      if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
      render();
    });
    const qaAdd = $('#qaAdd');
    if (qaAdd) qaAdd.onclick = async () => {
      const name = Store.normName($('#qaName').value);
      const rate = Store.num($('#qaRate').value);
      if (!name) { toast('اكتب اسم العامل'); $('#qaName').focus(); return; }
      if (!rate) { toast('اكتب سعر اليوم'); $('#qaRate').focus(); return; }
      if (Store.workers().some(x => Store.normName(x.name) === name)
        && !(await confirmBox('في عامل بنفس الاسم «' + name + '» بالفعل. تضيفه برضه؟', 'إضافة'))) return;
      const w = Store.addWorker(name, rate, $('#qaShift') ? $('#qaShift').value : '');
      render();
      const res = $('#qaResult');
      if (res) {
        res.innerHTML = `<div class="added"><b>${esc(w.name)}</b><span>الكود</span><span class="code">${esc(w.code)}</span>
          <button class="chip-btn" id="qaCopy">نسخ</button>
          <button class="chip-btn" id="qaShare">مشاركة</button>
          <button class="chip-btn dark" id="qaOpen">فتح الحساب</button></div>`;
        $('#qaCopy').onclick = () => copyText(w.code);
        $('#qaShare').onclick = e => shareText(`بداية\nالاسم: ${w.name}\nالكود: ${w.code}`, e.currentTarget);
        $('#qaOpen').onclick = () => { openWorkerId = w.id; render(); };
        res.scrollIntoView({ block: 'center' });
      }
      toast('اتضاف ' + w.name + ' ✓');
    };
    const dayPrev = $('#dayPrev'), dayNext = $('#dayNext');
    if (dayPrev) dayPrev.onclick = () => { attDate.setDate(attDate.getDate() - 1); render(); };
    if (dayNext) dayNext.onclick = () => {
      if (isAttToday()) return;
      attDate.setDate(attDate.getDate() + 1); render();
    };
    const markAll = $('#markAll');
    if (markAll) markAll.onclick = () => {
      const tk = attKey();
      Store.workers().forEach(w => {
        if (lockedMonth(w, tk.slice(0, 7))) return;
        w.data.days[tk] = 'w';
        notifyWorker(w, 'اتسجل يوم ' + Calc.fmt(attDate.getDate()) + ' ' + Calc.MONTHS[attDate.getMonth()] + ': حضر', 'att-' + tk);
      });
      Store.save(); render(); toastUndo('الكل حضر ✓');
    };
    bindAttendance(); bindWorkerRows();
    const bind = (sel, fn) => { const e = $(sel); if (e) e.onclick = fn; };
    bind('#sSummary', openAllSummary);
    bind('#sBackup', openBackup);
    bind('#sCloud', openCloud);
    bind('#sXlsx', exportXlsx);
    bind('#sAutoBk', openAutoBackups);
    bind('#sReqNotif', enableReqNotifications);
    bindUpdateRow();
    bind('#reqStrip', openRequests);
    bind('#bulkAdj', openBulkAdj);
  }
  function bindAttendance() {
    $$('#homeAttList .attrow').forEach(row => {
      const w = Store.worker(row.dataset.wid), tk = attKey();
      const advBtn = $('[data-adv]', row);
      if (advBtn) advBtn.onclick = () => openAdvance(w);
      const dayLbl = Calc.fmt(attDate.getDate()) + ' ' + Calc.MONTHS[attDate.getMonth()];
      $$('[data-s]', row).forEach(b => b.onclick = () => {
        if (lockedMonth(w, tk.slice(0, 7))) { toast('الشهر مقفول بعد القبض 🔒'); return; }
        if (w.data.days[tk] === b.dataset.s) { delete w.data.days[tk]; delete w.data.ot[tk]; notifyWorker(w, 'اتمسح تسجيل يوم ' + dayLbl, 'att-' + tk); }
        else {
          w.data.days[tk] = b.dataset.s;
          const lbl = { w: 'حضر', h: 'نص يوم', s: 'واقف', a: 'غاب', l: 'إجازة' }[b.dataset.s];
          notifyWorker(w, 'اتسجل يوم ' + dayLbl + ': ' + lbl, 'att-' + tk);
        }
        Store.save(); render();
      });
      $$('[data-ot]', row).forEach(b => b.onclick = () => {
        if (lockedMonth(w, tk.slice(0, 7))) { toast('الشهر مقفول بعد القبض 🔒'); return; }
        let v = (w.data.ot[tk] || 0) + Number(b.dataset.ot) * 0.5;
        v = Math.max(0, Math.min(24, v));
        if (v) w.data.ot[tk] = v; else delete w.data.ot[tk];
        notifyWorker(w, 'إضافي يوم ' + dayLbl + ': ' + Calc.fmt(v) + ' ساعة', 'ot-' + tk);
        Store.save(); render();
      });
    });
  }
  function bindWorkerRows() {
    $$('#homeWList .wrow').forEach(row => {
      const w = Store.worker(row.dataset.wid);
      $$('[data-move]', row).forEach(b => b.onclick = () => {
        if (Store.moveWorker(w.id, Number(b.dataset.move))) render();
      });
      $$('[data-act]', row).forEach(b => b.onclick = async () => {
        const act = b.dataset.act;
        if (act === 'adv') openAdvance(w);
        else if (act === 'adj') openAdjOutside(w);
        else if (act === 'paid') togglePaidOutside(w);
        else if (act === 'slip') openPayslip(w);
        else if (act === 'open') { Store.setActive(w.id); openWorkerId = w.id; render(); window.scrollTo({ top: 0 }); }
        else if (act === 'copy') copyText(w.code);
        else if (act === 'edit') openEditWorker(w);
        else if (act === 'del') {
          if (await confirmBox('حذف ' + w.name + ' وحسابه نهائياً؟', 'حذف')) {
            if (window.cloudDeleteWorkerView) window.cloudDeleteWorkerView(w.name, w.code);
            Store.photos.set(w.name, w.code, '');
            Store.deleteWorker(w.id); render(); toastUndo('اتحذف ✓');
          }
        }
      });
    });
  }
  function openAdvance(w) {
    sheet(`<h2>سلفة — ${esc(w.name)}</h2>
      <div class="field"><label>المبلغ</label>
        <div class="input"><input id="qAdvAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>
      <div class="two">
        <div class="input"><input id="qAdvNote" type="text" placeholder="ملاحظة" style="font-size:15px"></div>
        <div class="input"><input id="qAdvDate" type="date" value="${isoDate(new Date())}" style="font-size:14px"></div>
      </div>
      <div class="err" id="qAdvErr"></div>
      <button class="btn accent" id="qAdvAdd">إضافة سلفة</button>`, el => {
      $('#qAdvAmt', el).focus();
      $('#qAdvAdd', el).onclick = () => {
        const v = Number($('#qAdvAmt', el).value);
        const date = $('#qAdvDate', el).value;
        if (!(v > 0)) { $('#qAdvErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#qAdvErr', el).textContent = 'اختار التاريخ'; return; }
        const k = date.slice(0, 7);
        if (lockedMonth(w, k)) { $('#qAdvErr', el).textContent = 'الشهر ده اتقبض ومقفول 🔒'; return; }
        (w.data.adv[k] = w.data.adv[k] || []).push({
          id: Date.now(), amt: v, note: $('#qAdvNote', el).value.trim(), date
        });
        notifyWorker(w, 'اتضافت سلفة ' + Calc.fmt(v) + ' جنيه');
        Store.save(); closeSheets(); render();
        toastUndo(Calc.advSum(w.data, k) > Calc.month(w.data, k).gross
          ? '⚠️ سلف ' + w.name + ' عدّت إجمالي الشهر' : 'اتضافت سلفة ' + w.name + ' ✓');
      };
    });
  }
  function openEditWorker(w) {
    const s = w.data.last;
    sheet(`<h2>${esc(w.name)}</h2>
      <div class="field"><label>الاسم</label><div class="input"><input id="wName" type="text" value="${esc(w.name)}"></div></div>
      <div class="two">
        <div class="field"><label>سعر اليوم</label><div class="input"><input id="wRate" type="number" inputmode="numeric" min="0" value="${s.rate}"><span>جنيه</span></div></div>
        <div class="field"><label>سعر الوقفة</label><div class="input"><input id="wStand" type="number" inputmode="numeric" min="0" value="${s.stRate}"><span>جنيه</span></div></div>
      </div>
      <div class="field"><label>النظام</label>
        <div class="seg" id="wMode">
          <button data-mode="monthly" class="${s.mode === 'monthly' ? 'on' : ''}">شهري</button>
          <button data-mode="daily" class="${s.mode === 'daily' ? 'on' : ''}">يومي</button>
        </div></div>
      <div class="field"><label>الوردية</label><div class="input"><select id="wShift">${shiftOptions(w.shift || '')}</select></div></div>
      <div class="field"><label>الكود</label>
        <div class="input"><input id="wCode" type="text" value="${esc(w.code)}" style="direction:ltr;text-align:end">
        <button class="chip-btn" id="wGen" type="button">كود جديد</button></div></div>
      <div class="err" id="wMsg"></div>
      <button class="btn accent" id="wSave">حفظ</button>`, el => {
      let mode = s.mode;
      $$('#wMode button', el).forEach(b => b.onclick = () => {
        mode = b.dataset.mode;
        $$('#wMode button', el).forEach(x => x.classList.toggle('on', x === b));
      });
      $('#wGen', el).onclick = () => { $('#wCode', el).value = Store.genCode(); };
      $('#wSave', el).onclick = () => {
        const name = Store.normName($('#wName', el).value);
        const code = $('#wCode', el).value.trim().toUpperCase();
        if (!name) { $('#wMsg', el).textContent = 'اكتب الاسم'; return; }
        if (code.length < 4) { $('#wMsg', el).textContent = 'الكود لازم ٤ خانات على الأقل'; return; }
        const clash = Store.workers().some(x => x.id !== w.id
          && Store.normName(x.name) === name && String(x.code).toUpperCase() === code);
        if (clash) { $('#wMsg', el).textContent = 'الاسم والكود دول مستخدمين لعامل تاني'; return; }
        const codeChanged = name !== w.name || code !== w.code;
        if (codeChanged) {
          /* الصورة مربوطة بالاسم والكود: ننقلها للجديد بدل ما تتحذف، والبيانات زي ما هي */
          const oldName = w.name, oldCode = w.code, oldPhoto = Store.photos.get(oldName, oldCode);
          if (window.cloudDeleteWorkerView) window.cloudDeleteWorkerView(oldName, oldCode, true);
          if (oldPhoto) Store.photos.set(name, code, oldPhoto);
          Store.photos.set(oldName, oldCode, '');
          photoFetchKey = '';
          if (window.cloudMoveWorkerPhoto) window.cloudMoveWorkerPhoto(oldName, oldCode, name, code, oldPhoto)
            .then(p => { if (p && Store.photos.valid(p)) { Store.photos.set(name, code, p); render(); } })
            .catch(() => {});
        }
        w.name = name; w.code = code; w.shift = $('#wShift', el).value;
        if (codeChanged) notifyWorker(w, 'اتغير كود دخولك، الكود الجديد: ' + code);
        notifyWorker(w, 'اتعدلت بياناتك: سعر اليوم ' + Calc.fmt(Store.num($('#wRate', el).value)) + ' جنيه', 'edit-' + Calc.todayKey());
        const rate = Store.num($('#wRate', el).value), stand = Store.num($('#wStand', el).value);
        w.data.last = { ...w.data.last, mode, rate, stRate: stand };
        const cur = w.data.settings[monthKey()];
        if (cur) w.data.settings[monthKey()] = { ...cur, mode, rate, stRate: stand };
        Store.save(); closeSheets(); render(); toastUndo('اتحفظ ✓');
      };
    });
  }
  function openBulkAdj() {
    const list = Store.workers();
    if (!list.length) { toast('مفيش عمال'); return; }
    let kind = 'bonus';
    sheet(`<h2>مكافأة / خصم لعدة عمال</h2>
      <div class="seg" id="bAdjKind">
        <button data-kind="bonus" class="on">مكافأة</button>
        <button data-kind="deduct">خصم</button>
      </div>
      <label class="pick-row"><input type="checkbox" id="bAll" checked><b>الكل</b></label>
      <div id="bList">${list.map(w => `<label class="pick-row"><input type="checkbox" class="bPick" value="${w.id}" checked>${UI.avatar(w.name, 'sm', photoFor(w))}<span>${esc(w.name)}</span></label>`).join('')}</div>
      <div class="field" style="margin-top:12px"><label>المبلغ لكل عامل</label>
        <div class="input"><input id="bAdjAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>
      <div class="two">
        <div class="input"><input id="bAdjNote" type="text" placeholder="ملاحظة" style="font-size:15px"></div>
        <div class="input"><input id="bAdjDate" type="date" value="${isoDate(new Date())}" style="font-size:14px"></div>
      </div>
      <div class="err" id="bAdjErr"></div>
      <button class="btn accent" id="bAdjAdd">إضافة</button>`, el => {
      $$('#bAdjKind button', el).forEach(b => b.onclick = () => {
        kind = b.dataset.kind;
        $$('#bAdjKind button', el).forEach(x => x.classList.toggle('on', x === b));
      });
      $('#bAll', el).onchange = e => $$('.bPick', el).forEach(c => c.checked = e.target.checked);
      $$('.bPick', el).forEach(c => c.onchange = () => {
        $('#bAll', el).checked = $$('.bPick', el).every(x => x.checked);
      });
      $('#bAdjAdd', el).onclick = () => {
        const v = Number($('#bAdjAmt', el).value);
        const date = $('#bAdjDate', el).value;
        const picked = $$('.bPick', el).filter(c => c.checked).map(c => Store.worker(c.value)).filter(Boolean);
        if (!picked.length) { $('#bAdjErr', el).textContent = 'اختار عامل واحد على الأقل'; return; }
        if (!(v > 0)) { $('#bAdjErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#bAdjErr', el).textContent = 'اختار التاريخ'; return; }
        const kk = date.slice(0, 7);
        let done = 0, locked = 0;
        picked.forEach(w => {
          if (lockedMonth(w, kk)) { locked++; return; }
          (w.data.adj = w.data.adj || {}, w.data.adj[kk] = w.data.adj[kk] || []).push({
            id: Date.now() + done, kind, amt: v, note: $('#bAdjNote', el).value.trim(), date
          });
          notifyWorker(w, (kind === 'bonus' ? 'اتضافت مكافأة ' : 'اتخصم ') + Calc.fmt(v) + ' جنيه');
          done++;
        });
        if (!done) { $('#bAdjErr', el).textContent = 'الشهر ده اتقبض ومقفول 🔒'; return; }
        Store.save(); closeSheets(); render();
        toastUndo('اتضافت لـ ' + Calc.fmt(done) + ' عامل ✓' + (locked ? ' · ' + Calc.fmt(locked) + ' شهرهم مقفول' : ''));
      };
    });
  }
  function openAdjOutside(w) {
    const k = monthKey();
    if (lockedMonth(w, k)) { toast('الشهر مقفول بعد القبض 🔒'); return; }
    let kind = 'bonus';
    sheet(`<h2>مكافأة / خصم — ${esc(w.name)}</h2>
      <div class="seg" id="oAdjKind">
        <button data-kind="bonus" class="on">مكافأة</button>
        <button data-kind="deduct">خصم</button>
      </div>
      <div class="field"><label>المبلغ</label>
        <div class="input"><input id="oAdjAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>
      <div class="two">
        <div class="input"><input id="oAdjNote" type="text" placeholder="ملاحظة" style="font-size:15px"></div>
        <div class="input"><input id="oAdjDate" type="date" value="${isoDate(new Date())}" style="font-size:14px"></div>
      </div>
      <div class="err" id="oAdjErr"></div>
      <button class="btn accent" id="oAdjAdd">إضافة</button>`, el => {
      $$('#oAdjKind button', el).forEach(b => b.onclick = () => {
        kind = b.dataset.kind;
        $$('#oAdjKind button', el).forEach(x => x.classList.toggle('on', x === b));
      });
      $('#oAdjAmt', el).focus();
      $('#oAdjAdd', el).onclick = () => {
        const v = Number($('#oAdjAmt', el).value);
        const date = $('#oAdjDate', el).value;
        if (!(v > 0)) { $('#oAdjErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#oAdjErr', el).textContent = 'اختار التاريخ'; return; }
        const kk = date.slice(0, 7);
        if (lockedMonth(w, kk)) { $('#oAdjErr', el).textContent = 'الشهر ده اتقبض ومقفول 🔒'; return; }
        (w.data.adj = w.data.adj || {}, w.data.adj[kk] = w.data.adj[kk] || []).push({
          id: Date.now(), kind, amt: v, note: $('#oAdjNote', el).value.trim(), date
        });
        notifyWorker(w, (kind === 'bonus' ? 'اتضافت مكافأة ' : 'اتخصم ') + Calc.fmt(v) + ' جنيه');
        Store.save(); closeSheets(); render(); toastUndo('اتضافت ✓');
      };
    });
  }
  async function togglePaidOutside(w) {
    const k = monthKey();
    if (lockedMonth(w, k)) {
      if (!(await confirmBox('إلغاء قبض ' + w.name + ' وفتح الشهر للتعديل؟', 'إلغاء القبض'))) return;
      delete w.data.paid[k];
      notifyWorker(w, 'اتلغى قبض ' + Calc.MONTHS[m] + ' والشهر اتفتح');
    } else {
      w.data.paid = w.data.paid || {};
      w.data.paid[k] = { t: Date.now() };
      notifyWorker(w, 'اتقبض مرتب ' + Calc.MONTHS[m] + ' ✓');
    }
    Store.save(); render(); toastUndo(lockedMonth(w, k) ? 'تم القبض 🔒' : 'اتفتح الشهر');
  }
  function openPayslip(w) {
    const text = Calc.payslipText(w.name, w.data, y, m);
    sheet(`<h2>كشف قبض — ${esc(w.name)}</h2>
      <textarea id="slipTa" readonly>${esc(text)}</textarea>
      <button class="btn accent" id="slipShare" style="margin-top:12px">${icon('share')} مشاركة / واتساب</button>
      <a class="btn ghost" style="margin-top:8px;text-decoration:none" target="_blank" rel="noopener"
        href="https://wa.me/?text=${encodeURIComponent(text)}">واتساب</a>`, el => {
      $('#slipShare', el).onclick = e => shareText($('#slipTa', el).value, e.currentTarget);
    });
  }
  function downloadBlob(blob, fileName) {
    // في تطبيق الأندرويد: حفظ مباشر عبر الجسر بالنوع الصحيح، من غير blob URL
    if (window.AndroidDownload && AndroidDownload.saveBase64) {
      const fr = new FileReader();
      fr.onload = () => AndroidDownload.saveBase64(fileName, blob.type || '',
        String(fr.result).substring(String(fr.result).indexOf(',') + 1));
      fr.readAsDataURL(blob);
      return;
    }
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = u; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function openAllSummary() {
    const k = monthKey();
    const lines = ['مرتبات ' + Calc.MONTHS[m] + ' ' + y];
    Store.workers().forEach(w => {
      const c = Calc.month(w.data, k);
      lines.push(`${w.name}: صافي ${Calc.r2(c.net)} (حضر ${c.w}${c.h ? ' + ' + c.h + ' نص' : ''} · واقف ${c.sp} · غاب ${c.a}${c.oh ? ' · إضافي ' + c.oh + 'س' : ''}${c.adv ? ' · سلف ' + c.adv : ''})`);
    });
    lines.push('الإجمالي: ' + Calc.r2(payroll()));
    sheet(`<h2>ملخص كل العمال</h2>
      <textarea id="allTa" readonly>${esc(lines.join('\n'))}</textarea>
      <button class="btn accent" id="allShare" style="margin-top:12px">${icon('share')} مشاركة / نسخ</button>`, el => {
      $('#allShare', el).onclick = e => shareText($('#allTa', el).value, e.currentTarget);
    });
  }
  function openBackup() {
    let pend = null;
    sheet(`<h2>نسخة احتياطية</h2>
      <div class="menu-list">
        <button class="menu-row" id="bakDown"><span class="oi">${icon('save')}</span>تنزيل ملف النسخة<span class="chev">${icon('left')}</span></button>
        <button class="menu-row" id="bakUp"><span class="oi">${icon('up')}</span>رفع ملف واسترجاع<span class="chev">${icon('left')}</span></button>
      </div>
      <input type="file" id="bakFile" accept=".json,application/json" hidden>
      <div class="note hide" id="bakMsg" style="margin-top:12px"></div>
      <button class="btn accent hide" id="bakOk">تأكيد الاسترجاع</button>`, el => {
      const msg = $('#bakMsg', el), ok = $('#bakOk', el);
      $('#bakDown', el).onclick = () => {
        const d = new Date();
        const f = 'shoghl-manager-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
        downloadBlob(new Blob([JSON.stringify(Store.root, null, 1)], { type: 'application/json' }), f);
        msg.classList.remove('hide'); msg.textContent = 'الملف اتنزل ✓';
      };
      $('#bakUp', el).onclick = () => $('#bakFile', el).click();
      $('#bakFile', el).onchange = e => {
        const f = e.target.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          let parsed = null;
          try { parsed = JSON.parse(r.result); } catch (x) {}
          pend = Store.validBackup(parsed);
          msg.classList.remove('hide');
          if (pend) {
            msg.textContent = 'الملف سليم وفيه ' + Calc.fmt(pend.workers.length) + ' عامل. الاسترجاع هيستبدل البيانات الحالية.';
            ok.classList.remove('hide');
          } else {
            msg.textContent = 'الملف ده مش نسخة صحيحة.';
            ok.classList.add('hide');
          }
        };
        r.readAsText(f); e.target.value = '';
      };
      ok.onclick = () => {
        if (!pend) return;
        Store.replace(pend); Store.save(); closeSheets(); render(); toast('اتسترجعت البيانات ✓');
      };
    });
  }
  function openCloud() {
    sheet(`<h2>الحساب والمزامنة</h2>
      <div class="note">اسم المستخدم<br><b style="direction:ltr;display:inline-block">${MANAGER_USERNAME}</b></div>
      <div class="note" id="cloudMsg">${esc(cloudState.msg)}</div>
      <button class="btn ghost" id="clOut">تسجيل الخروج</button>`, el => {
      $('#clOut', el).onclick = managerLogout;
    });
  }
  async function enableReqNotifications() {
    /* جوه تطبيق الأندرويد الإشعارات خلفية (فحص كل ربع ساعة)، مش Notification بتاعة المتصفح */
    if (window.AndroidBridge) {
      let p = 'granted';
      try { if (window.AndroidBridge.getNotifyPermission) p = window.AndroidBridge.getNotifyPermission(); } catch (e) {}
      if (p === 'granted') { toast('إشعارات الطلبات مفعّلة ✓'); return; }
      if (p === 'denied') {
        toast('الإشعارات مقفولة، فعّلها من إعدادات الموبايل');
        try { if (window.AndroidBridge.openNotifySettings) window.AndroidBridge.openNotifySettings(); } catch (e) {}
        return;
      }
      try { if (window.AndroidBridge.requestNotifyPermission) window.AndroidBridge.requestNotifyPermission(); } catch (e) {}
      toast('اسمح بالإشعارات عشان توصلك طلبات العمال');
      [600, 1500, 3000].forEach(ms => setTimeout(() => { const el = $('#reqNotifState'); if (el) el.textContent = reqNotifStateText(); }, ms));
      return;
    }
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات'); return; }
    if (Notification.permission === 'granted') { toast('إشعارات الطلبات مفعّلة ✓'); return; }
    if (Notification.permission === 'denied') { toast('الإشعارات مقفولة من إعدادات المتصفح'); return; }
    try {
      const p = await Notification.requestPermission();
      render();
      toast(p === 'granted' ? 'اتفعّلت إشعارات الطلبات ✓' : 'ما اتفعّلتش الإشعارات');
      if (p === 'granted') browserNotify('بداية', 'هيوصلك إشعار أول ما عامل يبعت طلب', 'req-enabled');
    } catch (e) { toast('ما قدرناش نفعّل الإشعارات'); }
  }

  function exportXlsx() {
    const k = monthKey();
    const monthLabel = Calc.MONTHS[m] + ' ' + y;
    const now = new Date();
    const genLabel = 'بداية · اتعمل يوم ' +
      now.getDate() + ' ' + Calc.MONTHS[now.getMonth()] + ' ' + now.getFullYear();
    const workers = Store.workers();
    const calcs = workers.map(w => Calc.month(w.data, k));
    const pp = payrollParts();
    const head = ['م','العامل','سعر اليوم','حضر','نص يوم','واقف','إجازة','غاب',
      'إضافي (ساعة)','الأساسي','الإضافي','مكافآت','خصومات','سلف','الصافي','القبض'];
    const rows = [
      { h: 30, cells: [{ v: 'كشف مرتبات — ' + monthLabel, s: 'title' }] },
      { h: 20, cells: [{ v: genLabel, s: 'subtitle' }] },
      { h: 34, cells: head.map(v => ({ v, s: 'header' })) },
    ];
    workers.forEach((w, i) => {
      const c = calcs[i], alt = i % 2 === 1;
      const cn = alt ? 'centerAlt' : 'center', rn = alt ? 'rightAlt' : 'right';
      const mn = alt ? 'moneyAlt' : 'money', nn = alt ? 'numAlt' : 'num';
      rows.push({ h: 21, cells: [
        { v: i + 1, s: cn }, { v: w.name, s: rn },
        { v: Calc.r2(c.s.rate), s: mn },
        { v: c.w, s: nn }, { v: c.h, s: nn }, { v: c.sp, s: nn },
        { v: c.lv, s: nn }, { v: c.a, s: nn }, { v: Calc.r2(c.oh), s: nn },
        { v: Calc.r2(c.base), s: mn }, { v: Calc.r2(c.otp), s: mn },
        { v: Calc.r2(c.bonus), s: mn }, { v: Calc.r2(c.deduct), s: mn },
        { v: Calc.r2(c.adv), s: mn }, { v: Calc.r2(c.net), s: mn },
        { v: c.paid ? 'اتقبض' : 'لسه', s: c.paid ? 'paid' : 'unpaid' },
      ] });
    });
    const sum = f => Calc.r2(calcs.reduce((t, c) => t + f(c), 0));
    rows.push({ h: 24, cells: [
      { v: '', s: 'totCenter' }, { v: 'الإجمالي', s: 'totLabel' },
      { v: '', s: 'totCenter' },
      { v: sum(c => c.w), s: 'totCenter' }, { v: sum(c => c.h), s: 'totCenter' },
      { v: sum(c => c.sp), s: 'totCenter' }, { v: sum(c => c.lv), s: 'totCenter' },
      { v: sum(c => c.a), s: 'totCenter' }, { v: sum(c => c.oh), s: 'totCenter' },
      { v: Calc.r2(pp.base), s: 'totMoney' }, { v: Calc.r2(pp.otp), s: 'totMoney' },
      { v: Calc.r2(pp.bonus), s: 'totMoney' }, { v: Calc.r2(pp.deduct), s: 'totMoney' },
      { v: Calc.r2(pp.adv), s: 'totMoney' }, { v: Calc.r2(pp.net), s: 'totMoney' },
      { v: 'اتقبض ' + Calc.r2(pp.paid) + ' · باقي ' + Calc.r2(pp.remaining), s: 'totCenter' },
    ] });
    const payrollSheet = {
      name: 'المرتبات',
      cols: [6, 26, 13, 9, 10, 9, 9, 9, 13, 15, 14, 13, 13, 13, 16, 24],
      merges: ['A1:P1', 'A2:P2'], freeze: 3,
      filter: workers.length ? 'A3:P' + (3 + workers.length) : null,
      rows,
    };
    // ورقة السلف
    const advRows = [
      { h: 30, cells: [{ v: 'كشف سلف — ' + monthLabel, s: 'title' }] },
      { h: 20, cells: [{ v: genLabel, s: 'subtitle' }] },
      { h: 30, cells: ['م','العامل','التاريخ','المبلغ','ملاحظة'].map(v => ({ v, s: 'header' })) },
    ];
    let advTotal = 0, advCount = 0;
    workers.forEach(w => {
      ((w.data.adv && w.data.adv[k]) || []).slice()
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .forEach(a => {
          advCount++; advTotal += Number(a.amt) || 0;
          const alt = advCount % 2 === 0;
          advRows.push({ h: 21, cells: [
            { v: advCount, s: alt ? 'centerAlt' : 'center' },
            { v: w.name, s: alt ? 'rightAlt' : 'right' },
            { v: a.date || '', s: alt ? 'centerAlt' : 'center' },
            { v: Calc.r2(Number(a.amt) || 0), s: alt ? 'moneyAlt' : 'money' },
            { v: a.note || '', s: alt ? 'rightAlt' : 'right' },
          ] });
        });
    });
    if (!advCount) advRows.push({ h: 21, cells: [
      { v: '', s: 'center' }, { v: 'مفيش سلف الشهر ده', s: 'right' },
      { v: '', s: 'center' }, { v: '', s: 'center' }, { v: '', s: 'center' }] });
    advRows.push({ h: 24, cells: [
      { v: '', s: 'totCenter' }, { v: 'إجمالي السلف', s: 'totLabel' },
      { v: '', s: 'totCenter' }, { v: Calc.r2(advTotal), s: 'totMoney' },
      { v: '', s: 'totCenter' }] });
    const advSheet = {
      name: 'السلف', cols: [6, 26, 16, 16, 34],
      merges: ['A1:E1', 'A2:E2'], freeze: 3,
      filter: advCount ? 'A3:E' + (3 + advCount) : null, rows: advRows,
    };
    // ورقة الملخص
    const paidCount = calcs.filter(c => c.paid).length;
    const sumRows = [
      { h: 30, cells: [{ v: 'ملخص مرتبات — ' + monthLabel, s: 'title' }] },
      { h: 20, cells: [{ v: genLabel, s: 'subtitle' }] },
    ];
    [['عدد العمال', workers.length, 'totCenter'],
     ['الأساسي', Calc.r2(pp.base), 'sumValue'],
     ['الإضافي', Calc.r2(pp.otp), 'sumValue'],
     ['مكافآت', Calc.r2(pp.bonus), 'sumValue'],
     ['خصومات', Calc.r2(pp.deduct), 'sumValue'],
     ['سلف', Calc.r2(pp.adv), 'sumValue'],
     ['صافي المرتبات', Calc.r2(pp.net), 'sumNet'],
     ['اتقبض (' + paidCount + ' عامل)', Calc.r2(pp.paid), 'sumValue'],
     ['باقي ما اتقبضش', Calc.r2(pp.remaining), 'sumValue'],
    ].forEach(([label, val, st]) => sumRows.push({ h: 24, cells: [
      { v: label, s: 'sumLabel' }, { v: val, s: st }] }));
    const sumSheet = {
      name: 'ملخص', cols: [30, 22], merges: ['A1:B1', 'A2:B2'], rows: sumRows,
    };
    const blob = Xlsx.build([payrollSheet, advSheet, sumSheet],
      'كشف مرتبات — ' + monthLabel);
    downloadBlob(blob, 'payroll-' + k + '.xlsx');
    toast('اتنزل كشف المرتبات ✓');
  }

  function openAutoBackups() {
    const list = Store.autoBackups.list().slice().reverse();
    sheet(`<h2>نسخ تلقائية يومية</h2>
      ${list.length ? list.map((b, i) => `<div class="list-row"><div><b>${esc(b.date)}</b>
        <small>${Calc.fmt((b.root.workers || []).length)} عامل</small></div>
        <span style="display:flex;gap:7px">
          <button class="chip-btn" data-bkdown="${i}">تنزيل</button>
          <button class="chip-btn dark" data-bkrestore="${i}">استرجاع</button>
        </span></div>`).join('') : '<div class="empty">لسه مفيش نسخ</div>'}`, el => {
      $$('[data-bkdown]', el).forEach(btn => btn.onclick = () => {
        const b = list[Number(btn.dataset.bkdown)];
        downloadBlob(new Blob([JSON.stringify(b.root, null, 1)], { type: 'application/json' }), 'shoghl-manager-' + b.date + '.json');
      });
      $$('[data-bkrestore]', el).forEach(btn => btn.onclick = async () => {
        const b = list[Number(btn.dataset.bkrestore)];
        if (!(await confirmBox('استرجاع نسخة ' + b.date + '؟', 'استرجاع'))) return;
        Store.replace(b.root); Store.save(); closeSheets(); render(); toastUndo('اتسترجعت نسخة ' + b.date + ' ✓');
      });
    });
  }
  async function matchRequestWorker(req) {
    if (req.workerId) return Store.workers().find(w => w.id === req.workerId) || null;
    for (const w of Store.workers()) {
      if (await sha256hex(Store.normName(w.name) + '|' + String(w.code).trim().toUpperCase()) === req.hash) return w;
    }
    return null;
  }
  function openRequests() {
    newReqKeys.clear();
    const drawSheet = async () => {
      const reqs = pendingRequests();
      const rows = [];
      for (const r of reqs) {
        const w = await matchRequestWorker(r);
        rows.push({ r, w });
      }
      sheet(`<h2>طلبات العمال</h2>
        ${rows.length ? rows.map(({ r, w }, i) => `<div class="req-row">
          <div class="name-wrap">${UI.avatar(r.name || (w && w.name) || '؟', 'sm', w ? photoFor(w) : '')}
            <b>${esc(r.name || (w && w.name) || 'عامل')}</b></div>
          <div style="margin-top:6px;font-weight:800">${r.kind === 'advance'
            ? 'طلب سلفة ' + Calc.fmt(r.amt) + ' جنيه'
            : 'طلب إجازة ' + esc(r.date || '')}${r.note ? ' · ' + esc(r.note) : ''}</div>
          ${w ? '' : '<div class="warn" style="margin-top:8px">العامل ده مش موجود عندك</div>'}
          <div class="acts">
            <button class="chip-btn dark" data-req-ok="${i}" ${w ? '' : 'disabled'}>موافقة</button>
            <button class="chip-btn del" data-req-no="${i}">رفض</button>
          </div></div>`).join('') : '<div class="empty">مفيش طلبات</div>'}`, el => {
        const resolve = async (i, approve) => {
          const { r, w } = rows[i];
          if (approve && w) {
            if (r.kind === 'advance') {
              const date = isoDate(new Date()), k = date.slice(0, 7);
              if (lockedMonth(w, k)) { toast('الشهر مقفول بعد القبض 🔒'); return; }
              (w.data.adv[k] = w.data.adv[k] || []).push({ id: Date.now(), amt: Number(r.amt) || 0, note: r.note || 'طلب سلفة', date });
              notifyWorker(w, 'اتقبل طلب السلفة واتضافت ' + Calc.fmt(r.amt) + ' جنيه');
            } else {
              const date = r.date || isoDate(new Date()), k = date.slice(0, 7);
              if (lockedMonth(w, k)) { toast('الشهر مقفول بعد القبض 🔒'); return; }
              const dk = k + '-' + Number(date.split('-')[2]);
              w.data.days[dk] = 'l';
              notifyWorker(w, 'اتقبل طلب الإجازة يوم ' + date + ' ✓');
            }
          } else if (w) {
            notifyWorker(w, r.kind === 'advance' ? 'اترفض طلب السلفة' : 'اترفض طلب الإجازة');
          }
          const local = Store.requests.get().map(x => x.id === r.id ? { ...x, status: approve ? 'approved' : 'rejected' } : x);
          Store.requests.set(local);
          if (r.cloud && window.cloudResolveRequest) window.cloudResolveRequest(r.id, approve ? 'approved' : 'rejected');
          cloudRequests = cloudRequests.filter(x => x.id !== r.id);
          Store.save(); render(); toastUndo(approve ? 'اتقبل الطلب ✓' : 'اترفض الطلب');
          if (pendingRequests().length) drawSheet(); else closeSheets();
        };
        $$('[data-req-ok]', el).forEach(b => b.onclick = () => resolve(Number(b.dataset.reqOk), true));
        $$('[data-req-no]', el).forEach(b => b.onclick = () => resolve(Number(b.dataset.reqNo), false));
      });
    };
    drawSheet();
  }

  /* ---------- العامل (قراءة فقط) ---------- */
  function workerCreds() {
    const ses = Store.session.get() || {};
    return { name: ses.name || workerView.name, code: ses.code || '' };
  }
  function unreadCount() {
    const read = new Set(Store.notifRead.get());
    return (workerView.data.notifications || []).filter(n => !read.has(n.id)).length;
  }
  function openNotifications() {
    const read = new Set(Store.notifRead.get());
    const list = (workerView.data.notifications || []).slice().reverse();
    sheet(`<h2>${icon('bell')} الإشعارات</h2>
      ${list.length ? list.map(n => `<div class="notif-row ${read.has(n.id) ? '' : 'unread'}">
        <div>${esc(n.text)}<small>${n.t ? new Date(n.t).toLocaleString('ar-EG') : ''}</small></div></div>`).join('')
        : '<div class="empty">مفيش إشعارات</div>'}`);
    Store.notifRead.set([...read, ...list.map(n => n.id)]);
    androidNotify({ mode: 'worker', lastNotifT: Math.max(0, ...list.map(n => Number(n.t) || 0)) });
    setTimeout(render, 350);
  }
  function openWorkerRequest(kind) {
    const isAdv = kind === 'advance';
    sheet(`<h2>${isAdv ? 'طلب سلفة' : 'طلب إجازة'}</h2>
      ${isAdv ? `<div class="field"><label>المبلغ</label>
        <div class="input"><input id="rqAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>`
        : `<div class="field"><label>يوم الإجازة</label>
        <div class="input"><input id="rqDate" type="date" value="${isoDate(new Date())}"></div></div>`}
      <div class="field"><label>ملاحظة</label>
        <div class="input"><input id="rqNote" type="text" placeholder="ملاحظة"></div></div>
      <div class="err" id="rqErr"></div>
      <button class="btn accent" id="rqSend">إرسال الطلب</button>`, el => {
      let sending = false;
      $('#rqSend', el).onclick = async () => {
        if (sending) return;
        const amt = isAdv ? Number($('#rqAmt', el).value) : 0;
        const date = isAdv ? isoDate(new Date()) : $('#rqDate', el).value;
        if (isAdv && !(amt > 0)) { $('#rqErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
        if (!isAdv && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#rqErr', el).textContent = 'اختار اليوم'; return; }
        const { name, code } = workerCreds();
        const req = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name, code, kind, amt, note: $('#rqNote', el).value.trim(), date, status: 'pending', t: Date.now() };
        const localWorker = Store.findByLogin(name, code);
        if (localWorker) req.workerId = localWorker.id;
        sending = true; $('#rqSend', el).disabled = true;
        const list = Store.requests.get(); list.push(req); Store.requests.set(list);
        let cloudOk = !!localWorker;
        if (window.cloudSubmitRequest && code) {
          try { await window.cloudSubmitRequest(req); cloudOk = true; } catch (e) {}
        }
        if (!cloudOk) {
          Store.requests.set(Store.requests.get().filter(x => x.id !== req.id));
          sending = false; $('#rqSend', el).disabled = false;
          $('#rqErr', el).textContent = 'الطلب ما وصلش للمدير. اتأكد من النت وابعته تاني.';
          return;
        }
        closeSheets(); toast('اتبعت الطلب للمدير ✓');
      };
    });
  }
  function workerLogout() {
    androidNotify({ mode: '' });
    Store.session.set(null);
    workerTab = 'account';
    renderLogin();
  }
  function workerBottomNav() {
    const tabs = [['account', 'حسابي', 'home'], ['settings', 'الإعدادات', 'gear']];
    return `<nav class="bottom-nav"><div class="inner two">${tabs.map(([id, label, ic]) =>
      `<button data-wtab="${id}" aria-label="${label}" class="${workerTab === id ? 'on' : ''}">${icon(ic)}</button>`).join('')}</div></nav>`;
  }
  function bindWorkerNav() {
    $$('.bottom-nav [data-wtab]').forEach(b => b.onclick = () => {
      workerTab = b.dataset.wtab; render();
      window.scrollTo({ top: 0 });
    });
  }
  function workerSettingsHTML() {
    const pref = themePref();
    const opt = (v, label, ic) =>
      `<button data-theme-opt="${v}" class="${pref === v ? 'on' : ''}">${icon(ic)}${label}</button>`;
    return `<div class="view">
      <div class="topbar"><div class="logo"><img src="logo.png" alt="بداية"></div><div class="brand">بداية</div></div>
      <div class="sec-head" style="margin-top:4px"><h2>الإعدادات</h2></div>
      <div class="menu-list">
        <div class="look-row">
          <div class="look-head"><span class="oi">${icon('moon')}</span>المظهر</div>
          <div class="seg tri" id="themeSeg">${opt('auto', 'تلقائي', 'half')}${opt('light', 'فاتح', 'sun')}${opt('dark', 'غامق', 'moon')}</div>
        </div>
        ${updateRowHTML()}
        <button class="menu-row danger" id="wOut"><span class="oi">${icon('out')}</span>تسجيل الخروج</button>
      </div>
    </div>`;
  }
  function renderWorker() {
    app.className = '';
    if (workerTab === 'settings') {
      app.innerHTML = workerSettingsHTML() + workerBottomNav();
      bindWorkerNav();
      bindUpdateRow();
      $$('#themeSeg [data-theme-opt]').forEach(b => b.onclick = () => {
        setTheme(b.dataset.themeOpt);
        $$('#themeSeg [data-theme-opt]').forEach(x =>
          x.classList.toggle('on', x.dataset.themeOpt === themePref()));
      });
      $('#wOut').onclick = workerLogout;
      return;
    }
    app.innerHTML = '<div id="acctRoot"></div>' + workerBottomNav();
    bindWorkerNav();
    const creds = workerCreds();
    Account.render($('#acctRoot'), {
      name: workerView.name, data: workerView.data, readonly: true, y, m,
      photo: Store.photos.get(creds.name, creds.code),
      onPhoto: async photo => {
        if (photo && !Store.photos.valid(photo)) throw new Error('invalid photo');
        Store.photos.set(creds.name, creds.code, photo);
        let cloudOk = false;
        try {
          if (photo && window.cloudSavePhoto) { await window.cloudSavePhoto(creds.name, creds.code, photo); cloudOk = true; }
          if (!photo && window.cloudDeletePhoto) { await window.cloudDeletePhoto(creds.name, creds.code); cloudOk = true; }
        } catch (e) {}
        render();
        toast(photo ? (cloudOk ? 'اتحفظت صورتك ✓' : 'اتحفظت على موبايلك، هتوصل للمدير لما النت يرجع') : 'اتحذفت الصورة ✓');
      },
      unread: unreadCount(),
      onBell: openNotifications,
      onRequest: openWorkerRequest,
      onLogout: workerLogout
    });
  }

  function render() {
    if (role === 'manager') renderManager();
    else if (role === 'worker' && workerView) renderWorker();
    else renderLogin();
    if (role) { setTimeout(fetchPhotos, 300); setTimeout(fetchPhotos, 2500); }
  }

  /* بداية التشغيل: استرجاع الجلسة */
  const ses = Store.session.get();
  if (ses && ses.role === 'manager' && String(ses.email || '').toLowerCase() === MANAGER_EMAIL) { managerEmail = MANAGER_EMAIL; role = 'manager'; Store.autoBackups.daily(); render(); startReqWatch(); checkPaydayReminder(); }
  else if (ses && ses.role === 'worker' && ses.name && ses.code) {
    const local = Store.findByLogin(ses.name, ses.code);
    const cache = Store.workerCache.get();
    if (local) enterWorker({ name: local.name, data: local.data }, ses.name, ses.code);
    else if (cache && Store.normName(cache.name) === Store.normName(ses.name)
      && String(cache.code).toUpperCase() === String(ses.code).toUpperCase())
      enterWorker({ name: cache.name, data: cache.data }, ses.name, ses.code);
    else renderLogin();
  } else renderLogin();

  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (had && !window.__rl) { window.__rl = 1; location.reload(); }
    });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  /* السحابة تتحمل بعد الواجهة */
  const cs = document.createElement('script');
  cs.type = 'module'; cs.src = 'js/cloud.js';
  cs.onerror = () => { cloudState = { ok: false, user: null, msg: 'السحابة مش متاحة دلوقتي. التطبيق شغال على الجهاز.' }; };
  document.body.appendChild(cs);
})();
