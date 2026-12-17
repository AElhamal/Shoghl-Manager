/* حساب الشغل — حسابات المرتب */
window.Calc = (() => {
  const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const fmt = x => (Math.round(Number(x || 0) * 100) / 100)
    .toLocaleString('ar-EG', { maximumFractionDigits: 2, useGrouping: false }).replace('٫', '.');
  const r2 = x => Math.round(x * 100) / 100;
  const monthKey = (y, m) => y + '-' + String(m + 1).padStart(2, '0');
  const todayKey = () => { const d = new Date(); return monthKey(d.getFullYear(), d.getMonth()) + '-' + d.getDate(); };
  const otRate = s => s.otRate > 0 ? s.otRate : (s.rate || 0) / 8;
  const settingsFor = (data, k) => (data.settings && data.settings[k]) || data.last;
  const advSum = (data, k) => ((data.adv && data.adv[k]) || []).reduce((t, a) => t + (Number(a.amt) || 0), 0);

  function month(data, k) {
    let w = 0, h = 0, sp = 0, a = 0, oh = 0;
    for (const d in data.days) if (d.startsWith(k + '-')) {
      const v = data.days[d];
      if (v === 'w') w++; else if (v === 'h') h++; else if (v === 's') sp++; else if (v === 'a') a++;
    }
    for (const d in data.ot) if (d.startsWith(k + '-')) oh += Number(data.ot[d]) || 0;
    const s = settingsFor(data, k);
    const otp = oh * otRate(s);
    const gross = w * s.rate + h * s.rate / 2 + (s.mode === 'monthly' ? sp * s.stRate : 0) + otp;
    const adv = advSum(data, k);
    return { w, h, sp, a, oh, otp, s, gross, adv, net: gross - adv, recorded: w + h + sp + a };
  }

  function summaryText(name, data, y, m) {
    const k = monthKey(y, m), c = month(data, k), mo = c.s.mode === 'monthly';
    const L = ['حساب ' + name + ' — ' + MONTHS[m] + ' ' + y, 'النظام: ' + (mo ? 'شهري' : 'يومي'),
      'أيام الشغل: ' + c.w + ' × ' + c.s.rate];
    if (c.h) L.push('نص يوم: ' + c.h + ' × ' + r2(c.s.rate / 2));
    L.push(mo ? 'أيام واقف: ' + c.sp + ' × ' + c.s.stRate : 'أيام واقف: ' + c.sp, 'أيام الغياب: ' + c.a);
    if (c.oh) L.push('ساعات إضافي: ' + c.oh + ' × ' + r2(otRate(c.s)) + ' = ' + r2(c.otp));
    L.push('الإجمالي: ' + r2(c.gross));
    ((data.adv && data.adv[k]) || []).forEach(x =>
      L.push('سلفة' + (x.date ? ' ' + x.date : '') + ': ' + x.amt + (x.note ? ' (' + x.note + ')' : '')));
    L.push('إجمالي السلف: ' + c.adv, 'الصافي: ' + r2(c.net));
    return L.join('\n');
  }

  return { MONTHS, fmt, r2, monthKey, todayKey, otRate, settingsFor, advSum, month, summaryText };
})();
