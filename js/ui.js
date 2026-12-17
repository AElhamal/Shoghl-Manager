/* حساب الشغل — عناصر واجهة مشتركة */
window.UI = (() => {
  const P = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    check: '<path d="M5 13l4 4L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    half: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/>',
    factory: '<path d="M3 21V9l6 4V9l6 4V4h3v17z"/>',
    wallet: '<path d="M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M3 7l12-3v3M16 14h2"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    cal: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    moon: '<path d="M20 14A8 8 0 1110 4a6.5 6.5 0 0010 10z"/>',
    left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5a3.5 3.5 0 010 7M21 20c0-2.8-1.8-4.7-4.5-5.3"/>',
    home: '<path d="M4 11l8-7 8 7M6 10v10h12V10"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    save: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    up: '<path d="M12 21V9M7 14l5-5 5 5M4 4h16"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    edit: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 00-3-3L5 17zM13.5 6.5l3 3"/>',
    cloud: '<path d="M7 18h10a4 4 0 000-8 6 6 0 00-11.5 1.5A3.5 3.5 0 007 18z"/>',
    out: '<path d="M9 21H6a2 2 0 01-2-2V5a2 2 0 012-2h3M16 17l5-5-5-5M21 12H9"/>'
  };
  const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[k] || ''}</svg>`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  let toastTimer = null;
  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }
  function busy(msg, done) {
    let b = $('#busy');
    if (!b) {
      b = document.createElement('div'); b.id = 'busy'; b.className = 'busy';
      b.innerHTML = '<div class="box"><div class="spin"></div><div id="busyTxt"></div></div>';
      document.body.appendChild(b);
    }
    b.classList.add('on'); b.classList.toggle('done', !!done);
    $('.spin', b).innerHTML = done ? icon('check') : '';
    $('#busyTxt', b).textContent = msg;
    if (done) setTimeout(busyOff, 1100);
  }
  function busyOff() { const b = $('#busy'); if (b) b.classList.remove('on'); }

  /* Bottom sheet: returns element; content HTML + onMount */
  function sheet(html, onMount) {
    closeSheets();
    const s = document.createElement('div');
    s.className = 'sheet on';
    s.innerHTML = `<div class="panel"><div class="grab"></div>${html}</div>`;
    s.addEventListener('click', e => { if (e.target === s) closeSheets(); });
    document.body.appendChild(s);
    if (onMount) onMount(s);
    return s;
  }
  function closeSheets() { $$('.sheet').forEach(s => s.remove()); }

  function confirmBox(title, okLabel) {
    return new Promise(resolve => {
      const s = sheet(`<h2>${esc(title)}</h2>
        <button class="btn danger" id="cfOk">${esc(okLabel || 'تأكيد')}</button>
        <button class="btn ghost" id="cfNo" style="margin-top:8px">إلغاء</button>`, el => {
        $('#cfOk', el).onclick = () => { closeSheets(); resolve(true); };
        $('#cfNo', el).onclick = () => { closeSheets(); resolve(false); };
      });
      s.addEventListener('click', e => { if (e.target === s) resolve(false); });
    });
  }

  async function shareText(text, btn) {
    try { if (navigator.share) { await navigator.share({ text }); return; } }
    catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('اتنسخ ✓'); }
    catch (e) { toast('انسخه يدوي'); }
    if (btn) btn.blur();
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('اتنسخ ✓'); }
    catch (e) { toast(text); }
  }
  /* عدّاد أرقام للصافي */
  function countUp(el, value) {
    if (!el) return;
    const target = Number(value) || 0;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = Calc.fmt(target); return; }
    const t0 = performance.now(), dur = 650;
    const tick = t => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Calc.fmt(target * e);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  return { icon, esc, $, $$, toast, busy, busyOff, sheet, closeSheets, confirmBox, shareText, copyText, countUp };
})();
