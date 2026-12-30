/*! 線頂答題・成績 Excel — © 2026 詹宗龍（臺中明道中學）保留一切權利。 */
/* v54：不靠外部套件，直接組出 .xlsx（未壓縮 zip）。兩個分頁：「小組換算」（公式可改可重算）、「個人成績」；黑、白、黃。 */

const FONT = 'Microsoft JhengHei';
const esc = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (n) => { let s = ''; for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

/* 樣式編號（對應下方 cellXfs 順序） */
const S = { none: 0, title: 1, label: 2, input: 3, note: 4, head: 5, center: 6, left: 7, add: 8, score: 9, headWrap: 10, wrong: 11 };
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="6">${[
    '<sz val="11"/><color rgb="FF000000"/>', '<b/><sz val="14"/><color rgb="FF000000"/>', '<b/><sz val="11"/><color rgb="FF000000"/>',
    '<sz val="11"/><color rgb="FF666666"/>', '<b/><sz val="11"/><color rgb="FFFFD400"/>',
    '<sz val="11"/><color rgb="FFC00000"/>',
  ].map((f) => `<font>${f}<name val="${FONT}"/><family val="2"/></font>`).join('')}</fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${
  ['FF111111', 'FFFFD400', 'FFFFF6BF'].map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')
}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${
  ['left', 'right', 'top', 'bottom'].map((b) => `<${b} style="thin"><color rgb="FFBBBBBB"/></${b}>`).join('')
}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12">${[
    [0, 0, 0, ''], [1, 0, 0, ''], [2, 0, 1, 'center'], [2, 4, 1, 'center'], [3, 0, 0, ''], [4, 2, 1, 'center'],
    [0, 0, 1, 'center'], [0, 0, 1, 'left'], [0, 4, 1, 'center'], [2, 3, 1, 'center'], [4, 2, 1, 'center', 1], [5, 0, 1, 'center'],
  ].map(([f, fill, b, h, wrap]) => `<xf numFmtId="0" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${h ? ` horizontal="${h}"` : ''}${wrap ? ' wrapText="1"' : ''}/></xf>`).join('')
}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** 儲存格：{ v 值, f 公式, s 樣式 }；文字一律以字串存，1-1、001 不會被 Excel 轉成日期或數字。 */
const c = (v, s = S.none, f = '') => ({ v, s, f });

function sheetXml({ rows, widths, heights = {}, freeze }, strings, active) {
  const cell = (x, r, i) => {
    if (!x) return '';
    const ref = `${col(i)}${r}`;
    if (x.f) return `<c r="${ref}" s="${x.s}"><f>${esc(x.f)}</f><v>${Number(x.v) || 0}</v></c>`;
    if (x.v === '' || x.v == null) return `<c r="${ref}" s="${x.s}"/>`;
    if (typeof x.v === 'number') return `<c r="${ref}" s="${x.s}"><v>${x.v}</v></c>`;
    if (!strings.has(x.v)) strings.set(x.v, strings.size);
    return `<c r="${ref}" s="${x.s}" t="s"><v>${strings.get(x.v)}</v></c>`;
  };
  let pane = '';
  if (freeze) {
    const [, L, R] = /^([A-Z]+)(\d+)$/.exec(freeze);
    const x = [...L].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    pane = `<pane xSplit="${x}" ySplit="${R - 1}" topLeftCell="${freeze}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight"/>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView${active ? ' tabSelected="1"' : ''} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${
  widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${
  rows.map((r, i) => `<row r="${i + 1}"${heights[i + 1] ? ` ht="${heights[i + 1]}" customHeight="1"` : ''}>${r.map((x, j) => cell(x, i + 1, j)).join('')}</row>`).join('')
}</sheetData></worksheet>`;
}

/* 顯示寬度：全形字算 2，半形算 1（組合調符不佔寬） */
const textWidth = (t) => [...String(t).normalize('NFC').replace(/[\u0300-\u036f]/g, '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f || /[→✓✗⭕❌]/.test(ch) ? 2 : 1), 0);

/**
 * @param t { info:[標題列文字…], className, byGroup, lo, hi, people:[{rank,cls,name,group(文字),score,right,tried,gone,rounds:[]}], roundHead:[],
 *            groups:[{name,members:[],total,scaled}] }
 * @returns Uint8Array（.xlsx 檔案內容）
 */
export function buildScoreXlsx(t) {
  const sheets = [];
  const first = 3, last = first + t.people.length - 1;       // 個人成績：第 1 列資訊、第 2 列表頭、第 3 列起
  const g1 = 5, g2 = g1 + t.groups.length - 1;               // 小組換算：第 4 列表頭、第 5 列起
  const grouped = t.byGroup && t.groups.length > 0;
  if (grouped) {
    const T = `$F$${g1}:$F$${g2}`;            // v59：A 組別、B 組員、C 換算分數、D 組員分數合計、E 加分、F 小組總分
    const rows = [
      [c(`${t.className}　小組換算成績`, S.title)],
      [c('最低分', S.label), c(t.lo, S.input), c('最高分', S.label), c(t.hi, S.input), c('← 黃底兩格可改，全部自動重算', S.note)],
      [],
      ['組別', '組員', '換算分數', '組員分數合計', '加分', '小組總分'].map((h) => c(h, S.head)),
      ...t.groups.map((g, i) => {
        const r = g1 + i;
        return [c(g.name, S.center), c(g.members.join('、'), S.left),
          c(g.scaled, S.score, `IF(MAX(${T})=MIN(${T}),$D$2,ROUND($B$2+(F${r}-MIN(${T}))/(MAX(${T})-MIN(${T}))*($D$2-$B$2),0))`),
          c(g.total, S.center, `SUMIF(個人成績!$D$${first}:$D$${last},A${r},個人成績!$E$${first}:$E$${last})`),
          c(0, S.add), c(g.total, S.center, `D${r}+E${r}`)];
      }),
    ];
    const memberW = Math.min(90, Math.max(30, ...t.groups.map((g) => textWidth(g.members.join('、')) + 3)));
    sheets.push({ name: '小組換算', rows, widths: [11, memberW, 12, 15, 11, 12], heights: { 1: 22, 2: 18, 4: 18 } });
  }
  const anyGone = t.people.some((p) => p.gone);
  const groupByName = Object.fromEntries(t.groups.map((g) => [g.name, g]));
  const heads = ['名次', '學生班級', '姓名', '組別', '總分', ...(grouped ? ['小組總分', '換算分數'] : []), '答對題數', '作答次數', ...(anyGone ? ['備註'] : []), ...t.roundHead];
  const fromGroup = (L, r) => `INDEX(小組換算!$${L}$${g1}:$${L}$${g2},MATCH(D${r},小組換算!$A$${g1}:$A$${g2},0))`;
  const rows = [
    [c(t.info.join('　'), S.note)],
    heads.map((h) => c(h, S.headWrap)),
    ...t.people.map((p, i) => {
      const r = first + i, g = groupByName[p.group];
      return [c(p.rank, S.center), c(p.cls, S.center), c(p.name, S.left), c(p.group, S.center), c(p.score, S.center),
        ...(!grouped ? [] : g ? [c(g.total, S.center, fromGroup('F', r)), c(g.scaled, S.score, fromGroup('C', r))] : [c('', S.center), c('', S.center)]),
        c(p.right, S.center), c(p.tried, S.center), ...(anyGone ? [c(p.gone ? '已移除' : '', S.center)] : []),
        ...p.rounds.map((x) => c(x, String(x).includes('✗') ? S.wrong : S.center))];
    }),
  ];
  const nameW = Math.min(40, Math.max(15, ...t.people.map((p) => textWidth(p.name) + 3)));
  const clsW = Math.min(24, Math.max(10, ...t.people.map((p) => textWidth(p.cls) + 3)));
  const roundW = t.roundHead.map((_, i) => Math.min(30, Math.max(15, ...t.people.map((p) => textWidth(p.rounds[i] || '') + 2))));
  sheets.push({
    name: '個人成績', rows, freeze: grouped ? 'H3' : 'F3',
    widths: [7, clsW, nameW, 9, 10, ...(grouped ? [10, 10] : []), 10, 10, ...(anyGone ? [10] : []), ...roundW], heights: { 2: 34 },
  });

  const strings = new Map();
  const xml = sheets.map((s, i) => sheetXml(s, strings, i === 0));
  const NS = 'http://schemas.openxmlformats.org', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = `${NS}/officeDocument/2006/relationships`, CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const n = sheets.length;
  return zip({
    '[Content_Types].xml': `${H}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CT}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${H}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${H}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${H}<Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
    'xl/sharedStrings.xml': `${H}<sst xmlns="${NS}/spreadsheetml/2006/main" uniqueCount="${strings.size}">${[...strings.keys()].map((v) => `<si><t xml:space="preserve">${esc(v)}</t></si>`).join('')}</sst>`,
    ...Object.fromEntries(xml.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x])),
  });
}

/* ── 未壓縮 zip ── */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let x = n; for (let k = 0; k < 8; k++) x = x & 1 ? 0xEDB88320 ^ (x >>> 1) : x >>> 1; return x >>> 0; });
const crc32 = (b) => { let x = 0xFFFFFFFF; for (const v of b) x = CRC[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  const rec = (size, fill) => { const b = new Uint8Array(size); fill(new DataView(b.buffer)); return b; };
  for (const [name, text] of Object.entries(files)) {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const common = (d, o) => {                                // 版本、旗標（UTF-8）、不壓縮、時間、日期 1980-01-01、crc、大小、檔名長
      d.setUint16(o, 20, true); d.setUint16(o + 2, 0x800, true); d.setUint16(o + 8, 0x21, true);
      d.setUint32(o + 10, crc, true); d.setUint32(o + 14, data.length, true); d.setUint32(o + 18, data.length, true); d.setUint16(o + 22, nm.length, true);
    };
    const local = rec(30, (d) => { d.setUint32(0, 0x04034b50, true); common(d, 4); });
    const start = offset;
    central.push(rec(46, (d) => { d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); common(d, 6); d.setUint32(42, start, true); }), nm);
    parts.push(local, nm, data); offset += 30 + nm.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0), count = central.length / 2;
  parts.push(...central, rec(22, (d) => { d.setUint32(0, 0x06054b50, true); d.setUint16(8, count, true); d.setUint16(10, count, true); d.setUint32(12, size, true); d.setUint32(16, offset, true); }));
  const out = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}

export const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
