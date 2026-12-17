/* حساب الشغل — المدير والعمال | التطبيق الرئيسي */
(() => {
  const { icon, esc, $, $$, toast, sheet, closeSheets, confirmBox, shareText, copyText } = UI;
  const app = $('#app');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const now = new Date();
  let role = null;               // 'manager' | 'worker'
  let tab = 'home';              // home | workers | settings
  let openWorkerId = null;       // حساب عامل مفتوح عند المدير
  let workerView = null;         // {name, data} للعامل
  let y = now.getFullYear(), m = now.getMonth();
  let attDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let cloudState = { ok: false, user: null, msg: 'جاري التحميل…' };

  /* المظهر */
  const look = Object.assign({ t: 'auto' }, Store.look.get());
  function applyLook() {
    if (look.t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = look.t;
    Store.look.set(look);
  }
  applyLook();

  /* جسر السحابة */
  window.__mgr = {
    role: () => role,
    getRoot: () => Store.root,
    setRoot: o => { Store.replace(o); if (role === 'manager') render(); },
    reset: () => { Store.clear(); Store.session.set(null); },
    ui: s => { cloudState = s; const el = $('#cloudMsg'); if (el) el.textContent = s.msg;
      const i = $('#clIn'), o = $('#clOut');
      if (i) i.classList.toggle('hide', !s.ok || !!s.user);
      if (o) o.classList.toggle('hide', !s.user); },
    busy: UI.busy, busyOff: UI.busyOff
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

  /* ---------- تسجيل الدخول ---------- */
  function renderLogin() {
    role = null; openWorkerId = null; workerView = null;
    app.className = 'no-nav';
    app.innerHTML = `<div class="view login" id="entry">
      <div class="logo">${icon('factory')}</div>
      <h1>حساب الشغل</h1>
      <div class="field"><label>الاسم</label><div class="input"><input id="eName" type="text" autocomplete="username" placeholder="اسم العامل"></div></div>
      <div class="field"><label>الكود</label><div class="input"><input id="eCode" type="text" autocomplete="current-password" placeholder="الكود" style="direction:ltr;text-align:end"></div></div>
      <div class="err" id="eErr"></div>
      <button class="btn accent" id="eLogin">دخول</button>
      <button class="mgr-link" id="eManager">دخول المدير</button>
    </div>`;
    $('#eLogin').onclick = workerLogin;
    $('#eCode').addEventListener('keydown', e => { if (e.key === 'Enter') workerLogin(); });
    $('#eManager').onclick = () => {
      role = 'manager'; tab = 'home';
      Store.session.set({ role: 'manager' });
      render();
    };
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
    role = 'worker';
    workerView = { name: view.name, data: Store.normData(view.data) };
    Store.workerCache.set({ name: view.name, code, data: workerView.data });
    Store.session.set({ role: 'worker', name, code });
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
        name: w.name, data: w.data, y, m,
        onChange: () => Store.save(),
        onBack: () => { openWorkerId = null; render(); }
      });
      bindNav();
      return;
    }
    const body = tab === 'home' ? homeHTML()
      : tab === 'workers' ? workersHTML()
      : settingsHTML();
    app.innerHTML = `<div class="view">
      <div class="topbar"><div class="logo">${icon('factory')}</div><div class="brand">حساب الشغل</div>
      <div class="sp"></div><button class="text-btn" id="mgrOut">خروج</button></div>
      ${body}</div>` + bottomNav();
    bindNav();
    $('#mgrOut').onclick = () => { Store.session.set(null); renderLogin(); };
    bindManager();
  }
  function bottomNav() {
    return `<nav class="bottom-nav"><div class="inner">${TABS.map(([id, label, ic]) =>
      `<button data-tab="${id}" class="${tab === id && !openWorkerId ? 'on' : ''}">${icon(ic)}${label}</button>`).join('')}</div></nav>`;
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
  function heroHTML() {
    return `<section class="hero rise">
      <div class="hero-row"><div>
        <div class="lbl">إجمالي مرتبات ${Calc.MONTHS[m]}</div>
        <div class="big"><span id="dashTotal">٠</span> <small>جنيه</small></div>
        <div class="sub" id="dashMeta">${Calc.fmt(Store.workers().length)} عامل</div>
      </div>${monthNavHTML()}</div></section>`;
  }
  function quickAddHTML() {
    return `<div class="sec-head"><h2>عامل جديد</h2></div>
    <section class="card rise d1">
      <div class="quick-add">
        <div class="input"><input id="qaName" type="text" placeholder="اسم العامل"></div>
        <div class="input"><input id="qaRate" type="number" inputmode="numeric" min="0" placeholder="سعر اليوم"></div>
        <button class="btn accent" id="qaAdd">إضافة عامل</button>
      </div>
      <div id="qaResult"></div>
    </section>`;
  }
  function attendanceRowsHTML() {
    const tk = attKey();
    return Store.workers().map((w, i) => {
      const v = w.data.days[tk] || '';
      const label = { w: 'حضر', h: 'نص يوم', s: 'واقف', a: 'غاب' }[v] || 'لسه ما اتسجلش';
      return `<div class="attrow" data-wid="${w.id}" style="animation-delay:${Math.min(i * 50, 300)}ms">
        <div class="attrow-top"><span class="name">${esc(w.name)}</span>
        <span class="st ${v ? 'done' : ''}">${label}</span></div>
        <div class="status-grid">${Account.STATUS.map(([s, l, ic]) =>
          `<button data-s="${s}" class="${v === s ? 'on' : ''}">${icon(ic)}${l}</button>`).join('')}</div>
        <div class="ot-row"><button class="chip-btn adv" data-adv>سلفة</button><span>إضافي</span>
          <div class="stepper"><button data-ot="-1">−</button><b>${Calc.fmt(w.data.ot[tk] || 0)}</b><button data-ot="1">+</button></div></div>
      </div>`;
    }).join('');
  }
  function workerRowsHTML(list) {
    const k = monthKey();
    if (!list.length) return '<div class="empty">مفيش عمال</div>';
    return list.map((w, i) => {
      const c = Calc.month(w.data, k);
      return `<div class="wrow ${w.id === Store.root.activeId ? 'active' : ''}" data-wid="${w.id}" style="animation-delay:${Math.min(i * 50, 300)}ms">
        <div class="wrow-top"><span class="name">${esc(w.name)}</span>
        <span class="net">${Calc.fmt(c.net)} <small>جنيه صافي</small></span></div>
        <div class="meta"><span>الكود</span><span class="code">${esc(w.code)}</span>
          <span>· سعر اليوم ${Calc.fmt(c.s.rate)} · حضر ${Calc.fmt(c.w)}${c.h ? ' (+' + Calc.fmt(c.h) + ' نص)' : ''} · واقف ${Calc.fmt(c.sp)} · غاب ${Calc.fmt(c.a)}${c.oh ? ' · إضافي ' + Calc.fmt(c.oh) + 'س' : ''}${c.adv ? ' · سلف ' + Calc.fmt(c.adv) : ''}</span></div>
        <div class="acts">
          <button class="chip-btn open" data-act="open">فتح الحساب</button>
          <button class="chip-btn adv" data-act="adv">سلفة</button>
          <button class="chip-btn" data-act="copy">نسخ الكود</button>
          <button class="chip-btn" data-act="edit">تعديل</button>
          <button class="chip-btn del" data-act="del">حذف</button>
        </div></div>`;
    }).join('');
  }
  function homeHTML() {
    const title = isAttToday() ? 'حضور النهاردة'
      : 'حضور ' + Calc.fmt(attDate.getDate()) + ' ' + Calc.MONTHS[attDate.getMonth()];
    return `${heroHTML()}
      <div class="sec-head"><h2 id="attTitle">${title}</h2>
        <div class="day-nav">
          <button id="dayNext" aria-label="اليوم اللي بعده" ${isAttToday() ? 'disabled' : ''}>${icon('right')}</button>
          <span class="hint">${Calc.fmt(attDate.getDate())} ${Calc.MONTHS[attDate.getMonth()]}</span>
          <button id="dayPrev" aria-label="اليوم اللي قبله">${icon('left')}</button>
        </div></div>
      <button class="btn accent" id="markAll" style="margin-bottom:14px">${icon('check')} الكل حضر</button>
      <div id="homeAttList">${attendanceRowsHTML()}</div>`;
  }
  function workersHTML() {
    return `${quickAddHTML()}
      <div class="sec-head"><h2>العمال</h2><span class="hint">${Calc.fmt(Store.workers().length)} عامل</span></div>
      <div id="homeWList">${workerRowsHTML(Store.workers())}</div>`;
  }
  function settingsHTML() {
    return `<div class="sec-head" style="margin-top:4px"><h2>الإعدادات</h2></div>
    <div class="menu-list">
      <button class="menu-row" id="sSummary"><span class="oi">${icon('doc')}</span>ملخص كل العمال<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sBackup"><span class="oi">${icon('save')}</span>نسخة احتياطية<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sCloud"><span class="oi">${icon('cloud')}</span>الحساب والمزامنة<span class="chev">${icon('left')}</span></button>
      <button class="menu-row" id="sLook"><span class="oi">${icon('sun')}</span>المظهر<span class="chev">${icon('left')}</span></button>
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
    if (qaAdd) qaAdd.onclick = () => {
      const name = Store.normName($('#qaName').value);
      const rate = Store.num($('#qaRate').value);
      if (!name) { toast('اكتب اسم العامل'); $('#qaName').focus(); return; }
      if (!rate) { toast('اكتب سعر اليوم'); $('#qaRate').focus(); return; }
      const w = Store.addWorker(name, rate);
      render();
      const res = $('#qaResult');
      if (res) {
        res.innerHTML = `<div class="added"><b>${esc(w.name)}</b><span>الكود</span><span class="code">${esc(w.code)}</span>
          <button class="chip-btn" id="qaCopy">نسخ</button>
          <button class="chip-btn" id="qaShare">مشاركة</button>
          <button class="chip-btn dark" id="qaOpen">فتح الحساب</button></div>`;
        $('#qaCopy').onclick = () => copyText(w.code);
        $('#qaShare').onclick = e => shareText(`حساب الشغل\nالاسم: ${w.name}\nالكود: ${w.code}`, e.currentTarget);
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
      Store.workers().forEach(w => { w.data.days[tk] = 'w'; });
      Store.save(); render(); toast('الكل حضر ✓');
    };
    bindAttendance(); bindWorkerRows();
    const bind = (sel, fn) => { const e = $(sel); if (e) e.onclick = fn; };
    bind('#sSummary', openAllSummary);
    bind('#sBackup', openBackup);
    bind('#sCloud', openCloud);
    bind('#sLook', openLook);
  }
  function bindAttendance() {
    $$('#homeAttList .attrow').forEach(row => {
      const w = Store.worker(row.dataset.wid), tk = attKey();
      const advBtn = $('[data-adv]', row);
      if (advBtn) advBtn.onclick = () => openAdvance(w);
      $$('[data-s]', row).forEach(b => b.onclick = () => {
        if (w.data.days[tk] === b.dataset.s) { delete w.data.days[tk]; delete w.data.ot[tk]; }
        else w.data.days[tk] = b.dataset.s;
        Store.save(); render();
      });
      $$('[data-ot]', row).forEach(b => b.onclick = () => {
        let v = (w.data.ot[tk] || 0) + Number(b.dataset.ot) * 0.5;
        v = Math.max(0, Math.min(24, v));
        if (v) w.data.ot[tk] = v; else delete w.data.ot[tk];
        Store.save(); render();
      });
    });
  }
  function bindWorkerRows() {
    $$('#homeWList .wrow').forEach(row => {
      const w = Store.worker(row.dataset.wid);
      $$('[data-act]', row).forEach(b => b.onclick = async () => {
        const act = b.dataset.act;
        if (act === 'adv') openAdvance(w);
        else if (act === 'open') { Store.setActive(w.id); openWorkerId = w.id; render(); window.scrollTo({ top: 0 }); }
        else if (act === 'copy') copyText(w.code);
        else if (act === 'edit') openEditWorker(w);
        else if (act === 'del') {
          if (await confirmBox('حذف ' + w.name + ' وحسابه نهائياً؟', 'حذف')) {
            if (window.cloudDeleteWorkerView) window.cloudDeleteWorkerView(w.name, w.code);
            Store.deleteWorker(w.id); render(); toast('اتحذف ✓');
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
        (w.data.adv[k] = w.data.adv[k] || []).push({
          id: Date.now(), amt: v, note: $('#qAdvNote', el).value.trim(), date
        });
        Store.save(); closeSheets(); render(); toast('اتضافت سلفة ' + w.name + ' ✓');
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
      <div class="field"><label>الكود</label>
        <div class="input"><input id="wCode" type="text" value="${esc(w.code)}" style="direction:ltr;text-align:end">
        <button class="chip-btn" id="wGen" type="button">توليد</button></div></div>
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
        if ((name !== w.name || code !== w.code) && window.cloudDeleteWorkerView)
          window.cloudDeleteWorkerView(w.name, w.code);
        w.name = name; w.code = code;
        const rate = Store.num($('#wRate', el).value), stand = Store.num($('#wStand', el).value);
        w.data.last = { ...w.data.last, mode, rate, stRate: stand };
        const cur = w.data.settings[monthKey()];
        if (cur) w.data.settings[monthKey()] = { ...cur, mode, rate, stRate: stand };
        Store.save(); closeSheets(); render(); toast('اتحفظ ✓');
      };
    });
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
        const u = URL.createObjectURL(new Blob([JSON.stringify(Store.root, null, 1)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = u; a.download = f;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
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
      <div class="note" id="cloudMsg">${esc(cloudState.msg)}</div>
      <button class="btn accent ${cloudState.ok && !cloudState.user ? '' : 'hide'}" id="clIn">تسجيل الدخول بحساب جوجل</button>
      <button class="btn ghost ${cloudState.user ? '' : 'hide'}" id="clOut" style="margin-top:8px">تسجيل الخروج</button>`, el => {
      $('#clIn', el).onclick = () => window.cloudSignIn && window.cloudSignIn();
      $('#clOut', el).onclick = () => window.cloudSignOut && window.cloudSignOut();
    });
  }
  function openLook() {
    sheet(`<h2>المظهر</h2>
      <div class="seg tri" id="thSeg">
        <button data-t="auto" class="${look.t === 'auto' ? 'on' : ''}">تلقائي</button>
        <button data-t="light" class="${look.t === 'light' ? 'on' : ''}">${icon('sun')} نهاري</button>
        <button data-t="dark" class="${look.t === 'dark' ? 'on' : ''}">${icon('moon')} ليلي</button>
      </div>`, el => {
      $$('#thSeg button', el).forEach(b => b.onclick = () => {
        look.t = b.dataset.t; applyLook();
        $$('#thSeg button', el).forEach(x => x.classList.toggle('on', x === b));
      });
    });
  }

  /* ---------- العامل (قراءة فقط) ---------- */
  function renderWorker() {
    app.className = 'no-nav';
    app.innerHTML = '<div id="acctRoot"></div>';
    Account.render($('#acctRoot'), {
      name: workerView.name, data: workerView.data, readonly: true, y, m,
      onLogout: () => { Store.session.set(null); renderLogin(); }
    });
  }

  function render() {
    if (role === 'manager') renderManager();
    else if (role === 'worker' && workerView) renderWorker();
    else renderLogin();
  }

  /* بداية التشغيل: استرجاع الجلسة */
  const ses = Store.session.get();
  if (ses && ses.role === 'manager') { role = 'manager'; render(); }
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
