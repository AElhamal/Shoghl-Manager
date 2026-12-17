/* حساب الشغل — كاتب ملفات Excel (.xlsx) منظم، من غير مكتبات خارجية.
   بيبني ملف XLSX حقيقي (ZIP + XML) بتنسيقات: عناوين، ألوان، حدود،
   تجميد صفوف، فلاتر، وإعداد طباعة. بيفتح في Excel وGoogle Sheets. */
window.Xlsx = (() => {
  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const colName = i => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = (i - 1 - r) / 26; } return s; };

  /* ---------- CRC32 + ZIP (تخزين من غير ضغط) ---------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  const crc32 = bytes => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  function zip(files) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const u16 = v => [v & 255, (v >> 8) & 255];
    const u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255];
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      const local = new Uint8Array([].concat(
        u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0)));
      chunks.push(local, name, data);
      central.push(new Uint8Array([].concat(
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
        u32(crc), u32(data.length), u32(data.length), u16(name.length),
        u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
      offset += local.length + name.length + data.length;
    }
    const cdSize = central.reduce((t, c) => t + c.length, 0);
    const end = new Uint8Array([].concat(
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(cdSize), u32(offset), u16(0)));
    return new Blob(chunks.concat(central, [end]),
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /* ---------- التنسيقات ---------- */
  const DARK = '1A1611', ORANGE = 'E85D04', CREAM = 'F7F1E5', GOLD = 'FFE3C2';
  const fonts = [
    { name: 'Calibri', size: 11 },
    { name: 'Calibri', size: 16, bold: true, color: 'FFFFFF' },   // عنوان
    { name: 'Calibri', size: 11, color: '6B5D4F' },               // عنوان فرعي
    { name: 'Calibri', size: 11, bold: true, color: 'FFFFFF' },   // رأس الجدول
    { name: 'Calibri', size: 11, bold: true },                     // عريض
    { name: 'Calibri', size: 11, bold: true, color: '146C2E' },   // اتقبض
    { name: 'Calibri', size: 11, bold: true, color: '9A4A00' },   // لسه
    { name: 'Calibri', size: 13, bold: true },                     // ملخص قيمة
  ];
  const fills = ['none', 'gray125', DARK, CREAM, 'FFFFFF', GOLD, 'D9F2E3', 'FFE8D6', ORANGE];
  const thin = '<border><left style="thin"><color rgb="FFD8CDBB"/></left>' +
    '<right style="thin"><color rgb="FFD8CDBB"/></right>' +
    '<top style="thin"><color rgb="FFD8CDBB"/></top>' +
    '<bottom style="thin"><color rgb="FFD8CDBB"/></bottom></border>';
  const borders = ['<border/>', thin];
  const MONEY = '#,##0.00', NUM = '#,##0.##';
  // كل تنسيق: خط، تعبئة، حدود، محاذاة، صيغة رقم
  const STYLES = {
    title:    { f: 1, fill: 1, align: 'center' },
    subtitle: { f: 2, fill: 2, align: 'center' },
    header:   { f: 3, fill: 1, border: 1, align: 'center', wrap: true },
    center:   { f: 0, border: 1, align: 'center' },
    right:    { f: 0, border: 1, align: 'right' },
    centerAlt:{ f: 0, fill: 2, border: 1, align: 'center' },
    rightAlt: { f: 0, fill: 2, border: 1, align: 'right' },
    money:    { f: 0, border: 1, align: 'center', fmt: MONEY },
    moneyAlt: { f: 0, fill: 2, border: 1, align: 'center', fmt: MONEY },
    num:      { f: 0, border: 1, align: 'center', fmt: NUM },
    numAlt:   { f: 0, fill: 2, border: 1, align: 'center', fmt: NUM },
    totLabel: { f: 4, fill: 4, border: 1, align: 'right' },
    totCenter:{ f: 4, fill: 4, border: 1, align: 'center', fmt: NUM },
    totMoney: { f: 4, fill: 4, border: 1, align: 'center', fmt: MONEY },
    paid:     { f: 5, fill: 5, border: 1, align: 'center' },
    unpaid:   { f: 6, fill: 6, border: 1, align: 'center' },
    sumLabel: { f: 4, fill: 2, border: 1, align: 'right' },
    sumValue: { f: 7, border: 1, align: 'center', fmt: MONEY },
    sumNet:   { f: 7, fill: 4, border: 1, align: 'center', fmt: MONEY },
  };
  const styleIds = Object.keys(STYLES);
  const styleIndex = name => styleIds.indexOf(name) + 1; // 0 = افتراضي

  function stylesXml() {
    const fontsXml = fonts.map(f =>
      `<font><name val="${f.name}"/><family val="2"/>${f.bold ? '<b/>' : ''}` +
      (f.color ? `<color rgb="FF${f.color}"/>` : `<color theme="1"/>`) +
      `<sz val="${f.size}"/></font>`).join('');
    const fillsXml = fills.map((f, i) => i === 0
      ? '<fill><patternFill patternType="none"/></fill>'
      : i === 1
      ? '<fill><patternFill patternType="gray125"/></fill>'
      : `<fill><patternFill patternType="solid"><fgColor rgb="FF${f}"/><bgColor rgb="FF${f}"/></patternFill></fill>`).join('');
    const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>']
      .concat(styleIds.map(id => {
        const s = STYLES[id];
        const fmtId = s.fmt === MONEY ? 164 : s.fmt === NUM ? 165 : 0;
        return `<xf numFmtId="${fmtId}" fontId="${s.f}" fillId="${s.fill ? s.fill + 1 : 0}" borderId="${s.border || 0}" xfId="0"` +
          (fmtId ? ' applyNumberFormat="1"' : '') + ' applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
          `<alignment horizontal="${s.align || 'general'}" vertical="center"${s.wrap ? ' wrapText="1"' : ''}/></xf>`;
      })).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<numFmts count="2"><numFmt numFmtId="164" formatCode="${MONEY}"/>` +
      `<numFmt numFmtId="165" formatCode="${NUM}"/></numFmts>` +
      `<fonts count="${fonts.length}">${fontsXml}</fonts>` +
      `<fills count="${fills.length}">${fillsXml}</fills>` +
      `<borders count="${borders.length}">${borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${styleIds.length + 1}">${xfs}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  /* ---------- بناء ورقة ---------- */
  // sheet: {name, cols:[widths], merges:['A1:P1'], freeze:rows, filter:'A3:P9',
  //         rows:[{h, cells:[{v, s} | null]}]}
  function sheetXml(sh, shared) {
    const cols = (sh.cols || []).map((w, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const rows = sh.rows.map((row, ri) => {
      const cells = (row.cells || []).map((c, ci) => {
        if (!c) return '';
        const ref = colName(ci) + (ri + 1);
        const s = c.s ? ` s="${styleIndex(c.s)}"` : '';
        if (typeof c.v === 'number' && isFinite(c.v))
          return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
        if (c.v === '' || c.v == null) return `<c r="${ref}"${s}/>`;
        return `<c r="${ref}"${s} t="s"><v>${shared.index.get(String(c.v))}</v></c>`;
      }).join('');
      return `<row r="${ri + 1}"${row.h ? ` ht="${row.h}" customHeight="1"` : ''}>${cells}</row>`;
    }).join('');
    const merges = sh.merges && sh.merges.length
      ? `<mergeCells count="${sh.merges.length}">` +
        sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('') + '</mergeCells>' : '';
    const freeze = sh.freeze
      ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` +
        '<selection pane="bottomLeft" activeCell="A' + (sh.freeze + 1) + '" sqref="A' + (sh.freeze + 1) + '"/>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      `<dimension ref="A1:${colName(Math.max(1, ...sh.rows.map(r => (r.cells || []).length)) - 1)}${sh.rows.length}"/>` +
      `<sheetViews><sheetView workbookViewId="0" rightToLeft="1">${freeze}</sheetView></sheetViews>` +
      '<sheetFormatPr defaultRowHeight="18"/>' +
      (cols ? `<cols>${cols}</cols>` : '') +
      `<sheetData>${rows}</sheetData>` +
      (sh.filter ? `<autoFilter ref="${sh.filter}"/>` : '') + merges +
      '<printOptions horizontalCentered="1"/>' +
      '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
      '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  function build(sheets, title) {
    const shared = { index: new Map(), list: [], total: 0 };
    sheets.forEach(sh => sh.rows.forEach(row => (row.cells || []).forEach(c => {
      if (c && typeof c.v !== 'number' && c.v !== '' && c.v != null) {
        shared.total++;
        const key = String(c.v);
        if (!shared.index.has(key)) { shared.index.set(key, shared.list.length); shared.list.push(key); }
      }
    })));
    const sharedXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.total}" uniqueCount="${shared.list.length}">` +
      shared.list.map(t => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('') + '</sst>';
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>';
    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="16000" windowHeight="9000"/></bookViews>' +
      '<sheets>' + sheets.map((s, i) =>
        `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets><calcPr calcId="124519" fullCalcOnLoad="1"/></workbook>';
    const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `<Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
    const now = new Date().toISOString();
    const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${esc(title || 'كشف مرتبات')}</dc:title><dc:creator>حساب الشغل</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`;
    const app = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
      '<Application>حساب الشغل</Application></Properties>';
    return zip([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/styles.xml', data: stylesXml() },
      { name: 'xl/sharedStrings.xml', data: sharedXml },
      ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s, shared) })),
      { name: 'docProps/core.xml', data: core },
      { name: 'docProps/app.xml', data: app },
    ]);
  }
  return { build };
})();
