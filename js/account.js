/* بداية — شاشة حساب العامل (تعديل للمدير / قراءة للعامل) */
window.Account = (() => {
  const { icon, esc, $, $$, toast, sheet, closeSheets, shareText } = UI;
  const STATUS = [
    ['w', 'حضر', 'check'], ['h', 'نص يوم', 'half'], ['s', 'واقف', 'factory'], ['a', 'غاب', 'x'], ['l', 'إجازة', 'leave']
  ];
  const ICON_OF = { w: 'check', h: 'half', s: 'factory', a: 'x', l: 'leave' };
  const STATUS_LABEL = { w: 'حضر', h: 'نص يوم', s: 'واقف', a: 'غاب', l: 'إجازة' };

  function statusGrid(current, attr) {
    return `<div class="status-grid">${STATUS.map(([s, label, ic]) =>
      `<button data-${attr}="${s}" class="${current === s ? 'on' : ''}">${icon(ic)}${label}</button>`).join('')}</div>`;
  }

  function render(root, ctx) {
    const now = new Date();
    let y = ctx.y != null ? ctx.y : now.getFullYear();
    let m = ctx.m != null ? ctx.m : now.getMonth();
    const data = ctx.data, ro = !!ctx.readonly;
    const key = () => Calc.monthKey(y, m);
    const locked = () => Calc.isPaid(data, key());
    const canEdit = () => !ro && !locked();
    const changed = () => { if (ctx.onChange) ctx.onChange(); draw(); };
    const notify = (text, nkey) => { if (ctx.onNotify) ctx.onNotify(text, nkey); };
    const dateLabel = d => Calc.fmt(d) + ' ' + Calc.MONTHS[m];

    function draw() {
      const k = key(), c = Calc.month(data, k);
      const dim = new Date(y, m + 1, 0).getDate();
      const first = (new Date(y, m, 1).getDay() + 1) % 7;
      const isCurrent = y === now.getFullYear() && m === now.getMonth();
      let cal = ['س','ح','ن','ث','ر','خ','ج'].map(d => `<div class="dn">${d}</div>`).join('');
      for (let i = 0; i < first; i++) cal += '<div></div>';
      for (let d = 1; d <= dim; d++) {
        const v = data.days[k + '-' + d] || '', o = data.ot[k + '-' + d] || 0;
        const today = isCurrent && d === now.getDate() ? ' today' : '';
        cal += `<button class="day ${v}${today}" data-day="${d}" style="animation-delay:${Math.min(d * 12, 360)}ms">${Calc.fmt(d)}${v ? icon(ICON_OF[v]) : ''}${o ? `<em>+${Calc.fmt(o)}</em>` : ''}</button>`;
      }
      const tk = Calc.todayKey(), tv = data.days[tk] || '';
      root.innerHTML = `
      <div class="view">
        <div class="topbar">
          ${ctx.onBack ? `<button class="text-btn" id="backWorkers">${icon('right')} العمال</button>` : ''}
          ${ro && ctx.onPhoto ? `<button class="avatar-btn" id="myPhoto" aria-label="صورتي">${UI.avatar(ctx.name, '', ctx.photo)}</button>` : UI.avatar(ctx.name, '', ctx.photo)}<div class="brand">${esc(ctx.name)}</div><div class="sp"></div>
          ${ro ? `<button class="icon-btn bell-btn" id="bellBtn" aria-label="الإشعارات">${icon('bell')}${ctx.unread ? `<em class="badge">${Calc.fmt(ctx.unread)}</em>` : ''}</button>` : ''}
          ${ctx.onLogout ? `<button class="text-btn" id="acctOut">خروج</button>` : ''}
        </div>
        <section class="acct-sum rise" id="heroCard">
          <div class="acct-top">
            <div class="lbl">صافي ${Calc.MONTHS[m]} · ${c.s.mode === 'monthly' ? 'شهري' : 'يومي'} · سعر اليوم ${Calc.fmt(c.s.rate)}</div>
            <div class="month-nav">
              <button id="mNext" aria-label="الشهر اللي بعده">${icon('right')}</button>
              <b>${Calc.MONTHS[m]} ${y}</b>
              <button id="mPrev" aria-label="الشهر اللي قبله">${icon('left')}</button>
            </div>
          </div>
          <div class="big"><span id="total">٠</span> <small>جنيه</small></div>
          ${c.paid ? '<div class="paid-line">اتقبض 🔒</div>' : ''}
          <div class="ledger">
            <div class="ledger-row"><span>أساسي</span><b>${Calc.fmt(c.base)}</b></div>
            <div class="ledger-row"><span>إضافي${c.oh ? ' · ' + Calc.fmt(c.oh) + ' ساعة' : ''}</span><b>${Calc.fmt(c.otp)}</b></div>
            ${c.bonus ? `<div class="ledger-row"><span>مكافآت</span><b>${Calc.fmt(c.bonus)}</b></div>` : ''}
            ${c.deduct ? `<div class="ledger-row"><span>خصومات</span><b>−${Calc.fmt(c.deduct)}</b></div>` : ''}
            <div class="ledger-row"><span>الإجمالي</span><b>${Calc.fmt(c.gross)}</b></div>
            <div class="ledger-row"><span>سلف</span><b>−${Calc.fmt(c.adv)}</b></div>
          </div>
          <div class="stats">
            <div class="stat"><b>${Calc.fmt(c.w)}</b>حضر</div>
            <div class="stat"><b>${Calc.fmt(c.h)}</b>نص يوم</div>
            <div class="stat"><b>${Calc.fmt(c.sp)}</b>واقف</div>
            <div class="stat"><b>${Calc.fmt(c.a)}</b>غاب</div>
            <div class="stat"><b>${Calc.fmt(c.lv)}</b>إجازة</div>
          </div>
        </section>
        ${locked() ? `<div class="lock-banner">${icon('lock')} الشهر ده اتقبض ومقفول${ro ? '' : ' — دوس «إلغاء القبض» عشان تعدّل'}</div>` : ''}
        ${isCurrent && canEdit() ? `<section class="card today-card rise d1" id="todayCard">
          <div class="date">النهارده ${Calc.fmt(now.getDate())} ${Calc.MONTHS[m]}${tv ? '' : ' · لسه ما اتسجلش'}</div>
          <div id="todayGrid">${statusGrid(tv, 'ts')}</div>
          <div class="ot-row"><span>إضافي النهارده</span>
            <div class="stepper"><button data-tot="-1">−</button><b>${Calc.fmt(data.ot[tk] || 0)}</b><button data-tot="1">+</button></div>
          </div>
        </section>` : ''}
        <section class="card rise d3" id="calCard">
          <div class="progress">
            <div class="pt"><span>اتسجل ${Calc.fmt(c.recorded)} يوم من ${Calc.fmt(dim)}</span><span>${Calc.fmt(Math.round(c.recorded / dim * 100))}٪</span></div>
            <div class="bar"><i style="width:${c.recorded / dim * 100}%"></i></div>
          </div>
          <div class="cal-grid" id="calGrid">${cal}</div>
          <div class="legend">
            <span><i style="background:var(--ok-bg)"></i>حضر</span>
            <span><i style="background:var(--half-bg)"></i>نص يوم</span>
            <span><i style="background:var(--stand-bg)"></i>واقف</span>
            <span><i style="background:var(--abs-bg)"></i>غاب</span>
            <span><i style="background:var(--leave-bg)"></i>إجازة</span>
          </div>
        </section>
        <div class="action-row rise d2">
          <button class="btn ghost" id="qAdv">${icon('wallet')} السلف${c.adv ? ' · ' + Calc.fmt(c.adv) : ''}</button>
          <button class="btn ghost" id="qSlip">${icon('doc')} كشف قبض</button>
          ${ro ? `<button class="btn ghost" id="qReqAdv">${icon('wallet')} طلب سلفة</button>
          <button class="btn ghost" id="qReqLeave">${icon('leave')} طلب إجازة</button>`
          : `<button class="btn ghost" id="qAdj">${icon('gift')} مكافأة / خصم</button>
          <button class="btn ghost" id="qPaid">${icon('check')} ${c.paid ? 'إلغاء القبض' : 'تم القبض'}</button>
          <button class="btn ghost" id="qSet">${icon('gear')} إعدادات الشهر</button>
          <button class="btn ghost" id="qMore">${icon('menu')} المزيد</button>`}
        </div>
      </div>`;
      UI.countUp($('#total', root), c.net);
      bind();
    }

    function bind() {
      const on = (sel, fn) => { const e = $(sel, root); if (e) e.onclick = fn; };
      on('#backWorkers', () => ctx.onBack());
      on('#acctOut', () => ctx.onLogout());
      on('#mPrev', () => { m--; if (m < 0) { m = 11; y--; } draw(); });
      on('#mNext', () => { m++; if (m > 11) { m = 0; y++; } draw(); });
      on('#qAdv', openAdvances);
      on('#qSlip', openPayslip);
      on('#qAdj', openAdj);
      on('#qPaid', togglePaid);
      on('#bellBtn', () => ctx.onBell && ctx.onBell());
      on('#myPhoto', openPhoto);
      on('#qReqAdv', () => ctx.onRequest && ctx.onRequest('advance'));
      on('#qReqLeave', () => ctx.onRequest && ctx.onRequest('leave'));
      on('#qSet', openSettings);
      on('#qMore', openMore);
      $$('#todayGrid [data-ts]', root).forEach(b => b.onclick = () => {
        const tk = Calc.todayKey();
        if (data.days[tk] === b.dataset.ts) { delete data.days[tk]; delete data.ot[tk]; notify('اتمسح تسجيل يوم ' + dateLabel(now.getDate()), 'att-' + tk); }
        else { data.days[tk] = b.dataset.ts; notify('اتسجل يوم ' + dateLabel(now.getDate()) + ': ' + STATUS_LABEL[b.dataset.ts], 'att-' + tk); }
        changed();
      });
      $$('[data-tot]', root).forEach(b => b.onclick = () => {
        const tk = Calc.todayKey();
        let v = (data.ot[tk] || 0) + Number(b.dataset.tot) * 0.5;
        v = Math.max(0, Math.min(24, v));
        if (v) data.ot[tk] = v; else delete data.ot[tk];
        notify('إضافي يوم ' + dateLabel(now.getDate()) + ': ' + Calc.fmt(v) + ' ساعة', 'ot-' + tk);
        changed();
      });
      $$('#calGrid .day', root).forEach(b => b.onclick = () => {
        if (ro) return;
        if (locked()) { toast('الشهر مقفول بعد القبض 🔒'); return; }
        openDay(Number(b.dataset.day));
      });
    }

    function openDay(d) {
      const k = key() + '-' + d;
      const drawSheet = () => {
        const v = data.days[k] || '', o = data.ot[k] || 0, s = Calc.settingsFor(data, key());
        sheet(`<h2>يوم ${Calc.fmt(d)} ${Calc.MONTHS[m]}</h2>
          ${STATUS.map(([st, label, ic]) =>
            `<button class="opt ${st} ${v === st ? 'sel' : ''}" data-s="${st}"><span class="oi">${icon(ic)}</span>${label}</button>`).join('')}
          <button class="opt clear" data-s=""><span class="oi">${icon('trash')}</span>مسح التسجيل</button>
          <div class="list-row"><div><b>ساعات إضافي</b><small>الساعة ${Calc.fmt(Calc.otRate(s))} جنيه${o ? ' · = ' + Calc.fmt(o * Calc.otRate(s)) + ' جنيه' : ''}</small></div>
            <div class="stepper"><button data-ot="-1">−</button><b>${Calc.fmt(o)}</b><button data-ot="1">+</button></div></div>
          <button class="btn" id="dayDone">تم</button>`, el => {
          $$('.opt', el).forEach(b => b.onclick = () => {
            if (b.dataset.s) { data.days[k] = b.dataset.s; notify('اتسجل يوم ' + dateLabel(d) + ': ' + STATUS_LABEL[b.dataset.s], 'att-' + k); }
            else { delete data.days[k]; delete data.ot[k]; notify('اتمسح تسجيل يوم ' + dateLabel(d), 'att-' + k); }
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet();
          });
          $$('[data-ot]', el).forEach(b => b.onclick = () => {
            let v = (data.ot[k] || 0) + Number(b.dataset.ot) * 0.5;
            v = Math.max(0, Math.min(24, v));
            if (v) data.ot[k] = v; else delete data.ot[k];
            notify('إضافي يوم ' + dateLabel(d) + ': ' + Calc.fmt(v) + ' ساعة', 'ot-' + k);
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet();
          });
          $('#dayDone', el).onclick = closeSheets;
        });
      };
      drawSheet();
    }

    function openSettings() {
      if (locked()) { toast('الشهر مقفول بعد القبض 🔒'); return; }
      const cur = { ...Calc.settingsFor(data, key()) };
      sheet(`<h2>إعدادات ${Calc.MONTHS[m]}</h2>
        <div class="seg" id="setMode">
          <button data-mode="monthly" class="${cur.mode === 'monthly' ? 'on' : ''}">${icon('cal')} شهري</button>
          <button data-mode="daily" class="${cur.mode === 'daily' ? 'on' : ''}">${icon('sun')} يومي</button>
        </div>
        <div class="field"><label>سعر اليوم</label><div class="input"><input id="setRate" type="number" inputmode="numeric" min="0" value="${cur.rate}"><span>جنيه</span></div></div>
        <div class="field" id="setStandWrap"><label>سعر يوم الوقفة</label><div class="input"><input id="setStand" type="number" inputmode="numeric" min="0" value="${cur.stRate}"><span>جنيه</span></div></div>
        <div class="field"><label>سعر ساعة الإضافي</label><div class="input"><input id="setOt" type="number" inputmode="numeric" min="0" value="${cur.otRate || ''}" placeholder="تلقائي: ${Calc.fmt(cur.rate / 8)}"><span>جنيه</span></div></div>
        <button class="btn accent" id="setSave">حفظ</button>`, el => {
        const sync = () => {
          $$('#setMode button', el).forEach(b => b.classList.toggle('on', b.dataset.mode === cur.mode));
          $('#setStandWrap', el).classList.toggle('hide', cur.mode !== 'monthly');
        };
        $$('#setMode button', el).forEach(b => b.onclick = () => { cur.mode = b.dataset.mode; sync(); });
        $('#setRate', el).oninput = e => { $('#setOt', el).placeholder = 'تلقائي: ' + Calc.fmt((Number(e.target.value) || 0) / 8); };
        sync();
        $('#setSave', el).onclick = () => {
          cur.rate = Store.num($('#setRate', el).value);
          cur.stRate = Store.num($('#setStand', el).value);
          cur.otRate = Store.num($('#setOt', el).value);
          data.settings[key()] = { ...cur }; data.last = { ...cur };
          notify('اتغيرت إعدادات ' + Calc.MONTHS[m] + ': سعر اليوم ' + Calc.fmt(cur.rate) + ' جنيه', 'set-' + key());
          closeSheets(); changed(); toast('اتحفظ ✓');
        };
      });
    }

    function openAdvances() {
      const k = key();
      const drawSheet = () => {
        const list = (data.adv[k] || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        const dim = new Date(y, m + 1, 0).getDate();
        const defDay = (y === now.getFullYear() && m === now.getMonth()) ? now.getDate() : 1;
        sheet(`<h2>السلف — ${Calc.MONTHS[m]}</h2>
          ${list.length ? list.map(a => `<div class="list-row"><div><b>${Calc.fmt(a.amt)} جنيه</b>
            <small>${esc([a.date ? Calc.fmt(Number(a.date.split('-')[2])) + ' ' + Calc.MONTHS[Number(a.date.split('-')[1]) - 1] : '', a.note].filter(Boolean).join(' · '))}</small></div>
            ${ro ? '' : `<button class="del-btn" data-del="${a.id}">${icon('trash')}</button>`}</div>`).join('')
            : '<div class="empty">مفيش سلف الشهر ده</div>'}
          <div class="list-row"><b>إجمالي السلف</b><b>${Calc.fmt(Calc.advSum(data, k))} جنيه</b></div>
          ${Calc.advSum(data, k) > Calc.month(data, k).gross && Calc.advSum(data, k) > 0 ? '<div class="warn">⚠️ السلف أكبر من إجمالي الشهر</div>' : ''}
          <button class="btn ghost" id="advStmt" style="margin-bottom:10px">${icon('share')} كشف سلف</button>
          ${ro || locked() ? '' : `<div class="field"><label>سلفة جديدة</label>
            <div class="input"><input id="advAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>
          <div class="two">
            <div class="input"><input id="advNote" type="text" placeholder="ملاحظة" style="font-size:15px"></div>
            <div class="input"><input id="advDate" type="date" style="font-size:14px"
              min="${k}-01" max="${k}-${String(dim).padStart(2, '0')}" value="${k}-${String(defDay).padStart(2, '0')}"></div>
          </div>
          <div class="err" id="advErr"></div>
          <button class="btn accent" id="addAdv">إضافة</button>`}`, el => {
          const stmt = $('#advStmt', el);
          if (stmt) stmt.onclick = e => shareText(Calc.advancesText(ctx.name, data, y, m), e.currentTarget);
          $$('[data-del]', el).forEach(b => b.onclick = () => {
            if (locked()) { toast('الشهر مقفول بعد القبض 🔒'); return; }
            const gone = (data.adv[k] || []).find(a => String(a.id) === b.dataset.del);
            data.adv[k] = (data.adv[k] || []).filter(a => String(a.id) !== b.dataset.del);
            if (gone) notify('اتحذفت سلفة ' + Calc.fmt(gone.amt) + ' جنيه');
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet();
          });
          const add = $('#addAdv', el);
          if (add) add.onclick = () => {
            const v = Number($('#advAmt', el).value);
            if (!(v > 0)) { $('#advErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
            const advDate = $('#advDate', el).value;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(advDate) || advDate.slice(0, 7) !== k) { $('#advErr', el).textContent = 'اختار تاريخ في ' + Calc.MONTHS[m]; return; }
            (data.adv[k] = data.adv[k] || []).push({
              id: Date.now(), amt: v,
              note: $('#advNote', el).value.trim(), date: advDate
            });
            notify('اتضافت سلفة ' + Calc.fmt(v) + ' جنيه');
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet();
            toast(Calc.advSum(data, k) > Calc.month(data, k).gross ? '⚠️ السلف عدّت إجمالي الشهر' : 'اتضافت ✓');
          };
        });
      };
      drawSheet();
    }

    function openSummary() {
      sheet(`<h2>ملخص ${Calc.MONTHS[m]}</h2>
        <textarea id="sumTa" readonly>${esc(Calc.summaryText(ctx.name, data, y, m))}</textarea>
        <button class="btn accent" id="sumShare" style="margin-top:12px">${icon('share')} مشاركة / نسخ</button>`, el => {
        $('#sumShare', el).onclick = e => shareText($('#sumTa', el).value, e.currentTarget);
      });
    }

    function openPayslip() {
      const text = Calc.payslipText(ctx.name, data, y, m);
      sheet(`<h2>كشف قبض — ${Calc.MONTHS[m]}</h2>
        <textarea id="slipTa" readonly>${esc(text)}</textarea>
        <button class="btn accent" id="slipShare" style="margin-top:12px">${icon('share')} مشاركة / واتساب</button>
        <a class="btn ghost" id="slipWa" style="margin-top:8px;text-decoration:none" target="_blank" rel="noopener"
          href="https://wa.me/?text=${encodeURIComponent(text)}">واتساب</a>`, el => {
        $('#slipShare', el).onclick = e => shareText($('#slipTa', el).value, e.currentTarget);
      });
    }
    function openAdj() {
      if (locked()) { toast('الشهر مقفول بعد القبض 🔒'); return; }
      const k = key();
      const drawSheet = () => {
        const list = Calc.adjList(data, k).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        const dim = new Date(y, m + 1, 0).getDate();
        const defDay = (y === now.getFullYear() && m === now.getMonth()) ? now.getDate() : 1;
        let kind = 'bonus';
        sheet(`<h2>مكافأة / خصم — ${Calc.MONTHS[m]}</h2>
          ${list.length ? list.map(a => `<div class="list-row"><div><b>${a.kind === 'bonus' ? 'مكافأة +' : 'خصم −'}${Calc.fmt(a.amt)} جنيه</b>
            <small>${esc([a.date, a.note].filter(Boolean).join(' · '))}</small></div>
            <button class="del-btn" data-deladj="${a.id}">${icon('trash')}</button></div>`).join('')
            : '<div class="empty">مفيش مكافآت أو خصومات</div>'}
          <div class="seg" id="adjKind">
            <button data-kind="bonus" class="on">مكافأة</button>
            <button data-kind="deduct">خصم</button>
          </div>
          <div class="field"><label>المبلغ</label>
            <div class="input"><input id="adjAmt" type="number" inputmode="numeric" min="0" placeholder="المبلغ"><span>جنيه</span></div></div>
          <div class="two">
            <div class="input"><input id="adjNote" type="text" placeholder="ملاحظة" style="font-size:15px"></div>
            <div class="input"><input id="adjDate" type="date" style="font-size:14px"
              min="${k}-01" max="${k}-${String(dim).padStart(2, '0')}" value="${k}-${String(defDay).padStart(2, '0')}"></div>
          </div>
          <div class="err" id="adjErr"></div>
          <button class="btn accent" id="adjAdd">إضافة</button>`, el => {
          $$('#adjKind button', el).forEach(b => b.onclick = () => {
            kind = b.dataset.kind;
            $$('#adjKind button', el).forEach(x => x.classList.toggle('on', x === b));
          });
          $$('[data-deladj]', el).forEach(b => b.onclick = () => {
            data.adj[k] = (data.adj[k] || []).filter(a => String(a.id) !== b.dataset.deladj);
            notify('اتحذفت مكافأة/خصم من ' + Calc.MONTHS[m]);
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet();
          });
          $('#adjAdd', el).onclick = () => {
            const v = Number($('#adjAmt', el).value);
            if (!(v > 0)) { $('#adjErr', el).textContent = 'اكتب مبلغ أكبر من صفر'; return; }
            const adjDate = $('#adjDate', el).value;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(adjDate) || adjDate.slice(0, 7) !== k) { $('#adjErr', el).textContent = 'اختار تاريخ في ' + Calc.MONTHS[m]; return; }
            (data.adj = data.adj || {}, data.adj[k] = data.adj[k] || []).push({
              id: Date.now(), kind, amt: v,
              note: $('#adjNote', el).value.trim(), date: adjDate
            });
            notify((kind === 'bonus' ? 'اتضافت مكافأة ' : 'اتخصم ') + Calc.fmt(v) + ' جنيه');
            if (ctx.onChange) ctx.onChange(); draw(); drawSheet(); toast('اتضافت ✓');
          };
        });
      };
      drawSheet();
    }
    async function togglePaid() {
      const k = key();
      if (locked()) {
        if (!(await UI.confirmBox('إلغاء القبض وفتح شهر ' + Calc.MONTHS[m] + ' للتعديل؟', 'إلغاء القبض'))) return;
        delete data.paid[k];
        notify('اتلغى قبض ' + Calc.MONTHS[m] + ' والشهر اتفتح');
      } else {
        data.paid = data.paid || {};
        data.paid[k] = { t: Date.now() };
        notify('اتقبض مرتب ' + Calc.MONTHS[m] + ' ✓');
      }
      changed(); toast(locked() ? 'تم القبض 🔒' : 'اتفتح الشهر');
    }
    function openMore() {
      sheet(`<h2>${esc(ctx.name)}</h2><div class="menu-list">
        <button class="menu-row" id="mBulk"><span class="oi">${icon('cal')}</span>تسجيل أيام كتير<span class="chev">${icon('left')}</span></button>
        <button class="menu-row" id="mCmp"><span class="oi">${icon('chart')}</span>مقارنة الشهور<span class="chev">${icon('left')}</span></button>
        <button class="menu-row" id="mSum"><span class="oi">${icon('doc')}</span>ملخص الشهر<span class="chev">${icon('left')}</span></button>
      </div>`, el => {
        $('#mBulk', el).onclick = openBulk;
        $('#mCmp', el).onclick = openCompare;
        $('#mSum', el).onclick = openSummary;
      });
    }

    function openBulk() {
      if (locked()) { toast('الشهر مقفول بعد القبض 🔒'); return; }
      const dim = new Date(y, m + 1, 0).getDate();
      let sel = 'w';
      sheet(`<h2>تسجيل أيام كتير — ${Calc.MONTHS[m]}</h2>
        <div class="two">
          <div class="field"><label>من يوم</label><div class="input"><input id="bFrom" type="number" inputmode="numeric" min="1" value="1"></div></div>
          <div class="field"><label>إلى يوم</label><div class="input"><input id="bTo" type="number" inputmode="numeric" min="1"
            value="${(y === now.getFullYear() && m === now.getMonth()) ? now.getDate() : dim}"></div></div>
        </div>
        <div class="field"><label>الحالة</label><div id="bGrid">${statusGrid(sel, 'bs')}</div>
        <button class="btn ghost" id="bClear" style="margin-top:8px">مسح الأيام دي</button></div>
        <div class="err" id="bErr"></div>
        <button class="btn accent" id="bGo">تطبيق</button>`, el => {
        $$('#bGrid [data-bs]', el).forEach(b => b.onclick = () => {
          sel = b.dataset.bs;
          $$('#bGrid [data-bs]', el).forEach(x => x.classList.toggle('on', x === b));
        });
        const apply = clear => {
          const f = Math.max(1, Number($('#bFrom', el).value) || 1);
          const t = Math.min(dim, Number($('#bTo', el).value) || dim);
          if (f > t) { $('#bErr', el).textContent = 'اليوم الأول لازم يكون قبل الأخير'; return; }
          for (let d = f; d <= t; d++) {
            const kk = key() + '-' + d;
            if (clear) { delete data.days[kk]; delete data.ot[kk]; } else data.days[kk] = sel;
          }
          notify('اتعدل تسجيل أيام في ' + Calc.MONTHS[m], 'bulk-' + key());
          closeSheets(); changed(); toast('تم ✓');
        };
        $('#bGo', el).onclick = () => apply(false);
        $('#bClear', el).onclick = () => apply(true);
      });
    }

    function openCompare() {
      const ks = new Set([
        ...Object.keys(data.days).map(d => d.slice(0, d.lastIndexOf('-'))),
        ...Object.keys(data.adv).filter(k => (data.adv[k] || []).length),
        ...Object.keys(data.adj || {}).filter(k => (data.adj[k] || []).length)
      ]);
      const arr = [...ks].sort().reverse().map(k => ({ k, ...Calc.month(data, k) }));
      const mx = Math.max(1, ...arr.map(r => r.net));
      sheet(`<h2>مقارنة الشهور</h2>
        ${arr.length ? arr.map(r => {
          const p = r.k.split('-');
          return `<div class="cmp-row"><div class="cmh"><span>${Calc.MONTHS[p[1] - 1]} ${p[0]}</span><span>${Calc.fmt(r.net)}</span></div>
            <div class="bar"><i style="width:${Math.max(3, Math.max(0, r.net) / mx * 100)}%"></i></div>
            <small>حضر ${Calc.fmt(r.w)}${r.h ? ' (+' + Calc.fmt(r.h) + ' نص)' : ''}${r.oh ? ' · إضافي ' + Calc.fmt(r.oh) + 'س' : ''} · واقف ${Calc.fmt(r.sp)} · غاب ${Calc.fmt(r.a)}${r.adv ? ' · سلف ' + Calc.fmt(r.adv) : ''}</small></div>`;
        }).join('') : '<div class="empty">لسه مفيش بيانات</div>'}`);
    }


    /* صورة العامل من موبايله: اختيار، ضغط ٢٥٦، معاينة، حفظ/حذف */
    function openPhoto() {
      let picked = ctx.photo || '';
      sheet(`<h2>صورتي</h2>
        <div id="phPrev">${picked ? `<img class="photo-prev" src="${picked}" alt="">` : ''}</div>
        <input type="file" id="phFile" accept="image/*" class="hide">
        <button class="btn accent" id="phPick">اختار صورة</button>
        <button class="btn" id="phSave" style="margin-top:8px" ${picked ? '' : 'disabled'}>حفظ</button>
        ${ctx.photo ? '<button class="btn ghost" id="phDel" style="margin-top:8px">حذف الصورة</button>' : ''}
        <div class="err" id="phErr"></div>`, el => {
        const err = $('#phErr', el), save = $('#phSave', el);
        $('#phPick', el).onclick = () => $('#phFile', el).click();
        $('#phFile', el).onchange = async e => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          if (!/^image\//.test(f.type)) { err.textContent = 'اختار صورة'; return; }
          if (f.size > 20 * 1024 * 1024) { err.textContent = 'الصورة كبيرة أوي'; return; }
          try {
            picked = await compressPhoto(f);
            $('#phPrev', el).innerHTML = `<img class="photo-prev" src="${picked}" alt="">`;
            save.disabled = false; err.textContent = '';
          } catch (x) { err.textContent = 'مقدرش يقرأ الصورة دي'; }
        };
        save.onclick = async () => {
          if (!picked) return;
          save.disabled = true;
          try { await ctx.onPhoto(picked); closeSheets(); }
          catch (x) { err.textContent = 'مقدرش يحفظ الصورة'; save.disabled = false; }
        };
        const del = $('#phDel', el);
        if (del) del.onclick = async () => { await ctx.onPhoto(''); closeSheets(); };
      });
    }
    async function compressPhoto(file) {
      const bmp = await createImageBitmap(file);
      for (const [dim, q] of [[256, .8], [256, .65], [192, .6], [160, .55]]) {
        const cv = document.createElement('canvas'); cv.width = cv.height = dim;
        const side = Math.min(bmp.width, bmp.height);
        cv.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, dim, dim);
        const url = cv.toDataURL('image/jpeg', q);
        if (url.length <= 200000) return url;
      }
      throw new Error('too big');
    }

    draw();
    return { redraw: draw, getMonth: () => ({ y, m }) };
  }

  return { render, statusGrid, STATUS };
})();
