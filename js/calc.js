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
  const adjList = (data, k) => (data.adj && data.adj[k]) || [];
  const bonusSum = (data, k) => adjList(data, k).filter(a => a.kind === 'bonus').reduce((t, a) => t + (Number(a.amt) || 0), 0);
  const deductSum = (data, k) => adjList(data, k).filter(a => a.kind === 'deduct').reduce((t, a) => t + (Number(a.amt) || 0), 0);
  const isPaid = (data, k) => !!(data.paid && data.paid[k]);

  function month(data, k) {
    let w = 0, h = 0, sp = 0, a = 0, lv = 0, oh = 0;
    for (const d in data.days) if (d.startsWith(k + '-')) {
      const v = data.days[d];
      if (v === 'w') w++; else if (v === 'h') h++; else if (v === 's') sp++; else if (v === 'a') a++; else if (v === 'l') lv++;
    }
    for (const d in data.ot) if (d.startsWith(k + '-')) oh += Number(data.ot[d]) || 0;
    const s = settingsFor(data, k);
    const otp = oh * otRate(s);
    const base = w * s.rate + h * s.rate / 2 + (s.mode === 'monthly' ? (sp + lv) * s.stRate : 0);
    const bonus = bonusSum(data, k), deduct = deductSum(data, k);
    const gross = base + otp + bonus - deduct;
    const adv = advSum(data, k);
    return { w, h, sp, a, lv, oh, otp, s, base, bonus, deduct, gross, adv, net: gross - adv,
      paid: isPaid(data, k), recorded: w + h + sp + a + lv };
  }

  function summaryText(name, data, y, m) {
    const k = monthKey(y, m), c = month(data, k), mo = c.s.mode === 'monthly';
    const L = ['حساب ' + name + ' — ' + MONTHS[m] + ' ' + y, 'النظام: ' + (mo ? 'شهري' : 'يومي'),
      'أيام الشغل: ' + c.w + ' × ' + c.s.rate];
    if (c.h) L.push('نص يوم: ' + c.h + ' × ' + r2(c.s.rate / 2));
    L.push(mo ? 'أيام واقف: ' + c.sp + ' × ' + c.s.stRate : 'أيام واقف: ' + c.sp, 'أيام الغياب: ' + c.a);
    if (c.lv) L.push('أيام إجازة: ' + c.lv + (mo ? ' × ' + c.s.stRate : ''));
    if (c.oh) L.push('ساعات إضافي: ' + c.oh + ' × ' + r2(otRate(c.s)) + ' = ' + r2(c.otp));
    L.push('الإجمالي: ' + r2(c.gross));
    ((data.adv && data.adv[k]) || []).forEach(x =>
      L.push('سلفة' + (x.date ? ' ' + x.date : '') + ': ' + x.amt + (x.note ? ' (' + x.note + ')' : '')));
    if (c.bonus) L.push('مكافآت: ' + r2(c.bonus));
    if (c.deduct) L.push('خصومات: ' + r2(c.deduct));
    L.push('إجمالي السلف: ' + c.adv, 'الصافي: ' + r2(c.net));
    return L.join('\n');
  }

  function payslipText(name, data, y, m) {
    const k = monthKey(y, m), c = month(data, k);
    const L = ['كشف قبض — ' + name, MONTHS[m] + ' ' + y,
      'حضر: ' + c.w + ' يوم × ' + r2(c.s.rate) + ' = ' + r2(c.w * c.s.rate)];
    if (c.h) L.push('نص يوم: ' + c.h + ' × ' + r2(c.s.rate / 2) + ' = ' + r2(c.h * c.s.rate / 2));
    if (c.sp) L.push('واقف: ' + c.sp + (c.s.mode === 'monthly' ? ' × ' + r2(c.s.stRate) + ' = ' + r2(c.sp * c.s.stRate) : ''));
    if (c.lv) L.push('إجازة: ' + c.lv + (c.s.mode === 'monthly' ? ' × ' + r2(c.s.stRate) + ' = ' + r2(c.lv * c.s.stRate) : ''));
    if (c.a) L.push('غاب: ' + c.a);
    if (c.oh) L.push('إضافي: ' + c.oh + ' ساعة × ' + r2(otRate(c.s)) + ' = ' + r2(c.otp));
    adjList(data, k).forEach(x => L.push((x.kind === 'bonus' ? 'مكافأة' : 'خصم') +
      (x.note ? ' (' + x.note + ')' : '') + ': ' + (x.kind === 'bonus' ? '+' : '-') + r2(x.amt)));
    L.push('الإجمالي: ' + r2(c.gross), 'سلف: -' + r2(c.adv), 'الصافي: ' + r2(c.net) + ' جنيه',
      c.paid ? 'الحالة: اتقبض ✓' : 'الحالة: لسه ما اتقبضش');
    return L.join('\n');
  }
  function advancesText(name, data, y, m) {
    const k = monthKey(y, m);
    const list = ((data.adv && data.adv[k]) || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const L = ['كشف سلف — ' + name, MONTHS[m] + ' ' + y];
    if (!list.length) L.push('مفيش سلف الشهر ده');
    list.forEach(a => L.push((a.date || '') + ' — ' + r2(a.amt) + ' جنيه' + (a.note ? ' (' + a.note + ')' : '')));
    L.push('إجمالي السلف: ' + r2(advSum(data, k)) + ' جنيه');
    return L.join('\n');
  }
  return { MONTHS, fmt, r2, monthKey, todayKey, otRate, settingsFor, advSum, adjList, bonusSum, deductSum,
    isPaid, month, summaryText, payslipText, advancesText };
})();
