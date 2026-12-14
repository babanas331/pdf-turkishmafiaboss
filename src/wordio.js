// Yazi (Word benzeri) editoru icin ana surec tarafi: .docx -> HTML, belge modeli -> .docx, HTML -> PDF
const fs = require('fs');
const os = require('os');
const path = require('path');
const mammoth = require('mammoth');
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, ExternalHyperlink,
  AlignmentType, HeadingLevel, LevelFormat, WidthType, BorderStyle, ShadingType,
} = require('docx');

// ---- .docx -> HTML -----------------------------------------------------------------------
// mammoth hizalama ve yazi tipi/boyutu gibi biciimleri HTML'e tasimaz; gecici isaretlerle tasiyip sonra style'a ceviriyoruz
const PA = '', PB = '', RA = '', RB = '', RC = '';
const ALIGN_CSS = { C: 'center', R: 'right', J: 'justify' };

async function docxToHtml(file) {
  const para = mammoth.transforms.paragraph((p) => {
    const a = p.alignment === 'center' ? 'C' : p.alignment === 'right' ? 'R' : (p.alignment === 'both' || p.alignment === 'distribute') ? 'J' : null;
    if (!a) return p;
    return { ...p, children: [{ type: 'run', children: [{ type: 'text', value: PA + a + PB }] }, ...p.children] };
  });
  const run = mammoth.transforms.run((r) => {
    if (!r.font && !r.fontSize) return r;
    const font = String(r.font || '').replace(/[|"'<>&-]/g, '');
    const size = r.fontSize ? String(r.fontSize) : '';
    return { ...r, children: [{ type: 'text', value: RA + font + '|' + size + RB }, ...r.children, { type: 'text', value: RC }] };
  });
  let res;
  try {
    res = await mammoth.convertToHtml({ path: file }, { transformDocument: (d) => run(para(d)), ignoreEmptyParagraphs: false, styleMap: ['u => u'] });
  } catch (e) {
    throw new Error('Bu dosya geçerli bir .docx belgesi gibi görünmüyor.');
  }
  let html = res.value;
  html = html.replace(new RegExp(RA + '([^|' + RB + ']*)\\|([^' + RB + ']*)' + RB + '([\\s\\S]*?)' + RC, 'g'), (m, font, size, inner) => {
    const st = [];
    if (font) st.push('font-family:' + font);
    if (size) st.push('font-size:' + size + 'pt');
    return st.length ? '<span style="' + st.join(';') + '">' + inner + '</span>' : inner;
  });
  html = html.replace(new RegExp('<(p|h[1-6]|li)>' + PA + '([CRJ])' + PB, 'g'), (m, tag, a) => '<' + tag + ' style="text-align:' + ALIGN_CSS[a] + '">');
  html = html.replace(new RegExp(PA + '[CRJ]' + PB, 'g'), '').replace(/[-]/g, '');
  html = html.replace(/<(p|h[1-6])([^>]*)><\/\1>/g, '<$1$2><br></$1>');
  return { html, name: path.basename(file) };
}

// ---- belge modeli -> .docx ---------------------------------------------------------------
// Model (renderer'da editor DOM'undan cikarilir):
//  blok: {t:'p', align, h:0-3, list:null|{kind:'ul'|'ol', level, id}, runs:[...]} | {t:'table', widths:[oran], rows:[[{cs,rs,blocks:[]}]]}
//  run : {x, b, i, u, s, color, hl, size, font, sup, sub, link} | {img:{data, w, h, type}} | {br:true}
const DEF_FONT = 'Calibri';
const CONTENT_DXA = 9026; // A4, her kenardan 2,54 cm
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };
const HEAD = [null, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
const hex6 = (c) => (/^[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : null);

function makeRun(r) {
  if (r.img) {
    const w = Math.max(1, Math.round(r.img.w)), h = Math.max(1, Math.round(r.img.h));
    return new ImageRun({
      type: r.img.type, data: Buffer.from(r.img.data, 'base64'), transformation: { width: w, height: h },
      altText: { name: 'Resim', title: 'Resim', description: 'Resim' },
    });
  }
  if (r.br) return new TextRun({ break: 1 });
  const o = { text: String(r.x == null ? '' : r.x).replace(/ /g, ' ') };
  if (r.b != null) o.bold = !!r.b;
  if (r.i) o.italics = true;
  if (r.u) o.underline = {};
  if (r.s) o.strike = true;
  if (hex6(r.color)) o.color = hex6(r.color);
  if (hex6(r.hl)) o.shading = { type: ShadingType.CLEAR, fill: hex6(r.hl), color: 'auto' };
  if (r.size) o.size = Math.round(r.size * 2);
  if (r.font && r.font.toLowerCase() !== DEF_FONT.toLowerCase()) o.font = r.font;
  if (r.sup) o.superScript = true;
  if (r.sub) o.subScript = true;
  const tr = new TextRun(o);
  if (r.link) return new ExternalHyperlink({ link: r.link, children: [tr] });
  return tr;
}

const LIST_SYMBOLS = ['•', '◦', '▪'];
const ORD_FORMATS = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN];
function listLevels(kind) {
  return Array.from({ length: 9 }, (_, level) => ({
    level,
    format: kind === 'ul' ? LevelFormat.BULLET : ORD_FORMATS[level % 3],
    text: kind === 'ul' ? LIST_SYMBOLS[level % 3] : '%' + (level + 1) + '.',
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 } } },
  }));
}

function buildBlocks(blocks, ctx, inCell) {
  const out = [];
  for (const b of blocks || []) {
    if (b.t === 'table') {
      out.push(makeTable(b, ctx));
      continue;
    }
    const o = { children: (b.runs || []).map(makeRun) };
    if (b.align && ALIGN[b.align]) o.alignment = ALIGN[b.align];
    if (b.h && HEAD[b.h]) o.heading = HEAD[b.h];
    if (b.list) {
      let ref = 'bul';
      if (b.list.kind === 'ol') { ref = 'num' + b.list.id; ctx.ols.add(b.list.id); }
      o.numbering = { reference: ref, level: Math.max(0, Math.min(8, b.list.level || 0)) };
      o.contextualSpacing = true;
    }
    out.push(new Paragraph(o));
  }
  if (!out.length || out[out.length - 1] instanceof Table) out.push(new Paragraph({ children: [] }));
  return out;
}

function makeTable(t, ctx) {
  const cols = Math.max(1, (t.widths || []).length);
  const w = (t.widths && t.widths.length ? t.widths : [1]).map((f) => Math.max(200, Math.round(f * CONTENT_DXA)));
  const line = { style: BorderStyle.SINGLE, size: 4, color: '8A8A8A' };
  return new Table({
    width: { size: CONTENT_DXA, type: WidthType.DXA },
    columnWidths: w,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: (t.rows || []).map((row) => {
      let ci = 0;
      return new TableRow({
        children: row.map((c) => {
          const cs = Math.max(1, Math.min(c.cs || 1, cols - ci));
          const size = w.slice(ci, ci + cs).reduce((a, b) => a + b, 0) || w[0];
          ci += cs;
          const o = { width: { size, type: WidthType.DXA }, children: buildBlocks(c.blocks, ctx, true) };
          if (cs > 1) o.columnSpan = cs;
          if (c.rs > 1) o.rowSpan = c.rs;
          return new TableCell(o);
        }),
      });
    }),
  });
}

async function modelToDocx(model, title) {
  const ctx = { ols: new Set() };
  const children = buildBlocks(model.blocks, ctx, false);
  const head = (pt, before) => ({ run: { size: pt * 2, bold: true, color: '000000', font: DEF_FONT }, paragraph: { spacing: { before, after: 120 }, keepNext: true } });
  const doc = new Document({
    creator: 'PDF-TURKİSHMAFİABOSS',
    title: title || 'Belge',
    styles: {
      default: {
        document: { run: { font: DEF_FONT, size: 22 }, paragraph: { spacing: { after: 160, line: 276 } } },
        heading1: head(20, 240),
        heading2: head(16, 200),
        heading3: head(13, 160),
      },
    },
    numbering: {
      config: [
        { reference: 'bul', levels: listLevels('ul') },
        ...[...ctx.ols].map((id) => ({ reference: 'num' + id, levels: listLevels('ol') })),
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

// ---- HTML -> PDF (gizli pencerede yazdirma) ---------------------------------------------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function htmlToPdf(bodyHtml, title) {
  const { BrowserWindow } = require('electron');
  const css = fs.readFileSync(path.join(__dirname, 'renderer', 'word-doc.css'), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmbpdf-w-'));
  const file = path.join(dir, 'belge.html');
  fs.writeFileSync(file, '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + css +
    '\nbody{margin:0;background:#fff}</style></head><body><div class="wdoc">' + bodyHtml + '</div></body></html>');
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await w.loadFile(file);
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 1, bottom: 1, left: 1, right: 1 } });
  } finally {
    try { w.destroy(); } catch (e) { /* yoksay */ }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* yoksay */ }
  }
}

// ---- PDF -> yazi editoru HTML'i ----------------------------------------------------------
// PDF'in paragraf/satir tespitinden (engine.getParagraphs) sade HTML uretir: baslik, kalin/italik, boyut, renk, hizalama korunur.
// Resimler, tablo cizgileri ve sayfa duzeni aktarilmaz; sutunlu sayfalarda sol sutun once okunur.
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function pdfToHtml(engine) {
  const n = engine.doc.countPages();
  const pages = [];
  const sizeVotes = new Map();
  for (let i = 0; i < n; i++) {
    const w = engine.pageSize(i).width;
    const ps = engine.getParagraphs(i).filter((p) => p.text && p.text.trim());
    for (const p of ps) for (const r of p.runs) { const k = Math.round(r.size * 2) / 2; sizeVotes.set(k, (sizeVotes.get(k) || 0) + r.text.length); }
    pages.push({ w, ps });
  }
  let body = 11, best = 0;
  for (const [k, v] of sizeVotes) if (v > best) { best = v; body = k; }
  const ordered = [];
  for (const { w, ps } of pages) {
    // okuma sirasi: genis (tam satir) paragraflar ayirici; aralarindaki dar paragraflar sol sutun, sonra sag sutun
    const wide = (p) => p.bbox[2] - p.bbox[0] >= 0.6 * w;
    let group = [];
    const flush = () => {
      const l = group.filter((p) => (p.bbox[0] + p.bbox[2]) / 2 < w / 2), r = group.filter((p) => (p.bbox[0] + p.bbox[2]) / 2 >= w / 2);
      const cols = l.length && r.length && l.every((p) => p.bbox[2] < w * 0.58) && r.every((p) => p.bbox[0] > w * 0.42);
      ordered.push(...(cols ? [...l, ...r] : group));
      group = [];
    };
    for (const p of ps) { if (wide(p)) { flush(); ordered.push(p); } else group.push(p); }
    flush();
  }
  const out = [];
  let prev = null;
  for (const p of ordered) {
    const text = p.text.trim();
    const maxSize = Math.max(...p.runs.map((r) => r.size));
    const allBold = p.runs.every((r) => r.bold);
    let tag = 'p';
    if (text.length <= 120 && p.vlines.length <= 2) {
      if (maxSize >= body * 1.6) tag = 'h1';
      else if (maxSize >= body * 1.3) tag = 'h2';
      else if (allBold && maxSize >= body * 1.05 && !/[.:;,]$/.test(text)) tag = 'h3';
    }
    const align = p.align === 'justify' || p.align === 'center' || p.align === 'right' ? 'text-align:' + p.align : '';
    // onceki sayfadan/sutundan devam eden cumle: tek paragrafta birlestir
    if (tag === 'p' && prev && prev.tag === 'p' && !/[.!?…:;)"”]\s*$/.test(prev.text) && /^[a-zçğıöşü]/.test(text)) {
      prev.parts.push(' ' + paraRuns(p, body));
      prev.text += ' ' + text;
      continue;
    }
    prev = { tag, align, parts: [paraRuns(p, body, tag !== 'p')], text };
    out.push(prev);
  }
  return out.map((o) => '<' + o.tag + (o.align ? ' style="' + o.align + '"' : '') + '>' + o.parts.join('') + '</' + o.tag + '>').join('');
}
function paraRuns(p, body, heading) {
  return p.runs.map((r) => {
    const st = [];
    const pt = Math.round(r.size * 2) / 2;
    if (!heading && pt > 4 && pt < 100 && Math.abs(pt - body) >= 0.5) st.push('font-size:' + pt + 'pt');
    if (r.bold && !heading) st.push('font-weight:bold');
    if (r.italic) st.push('font-style:italic');
    if (r.color && /^#[0-9a-f]{6}$/i.test(r.color) && !/^#(000000|0{0,6})$/i.test(r.color)) st.push('color:' + r.color);
    const t = escHtml(r.text.replace(/\s*\n\s*/g, ' '));
    return st.length ? '<span style="' + st.join(';') + '">' + t + '</span>' : t;
  }).join('');
}

module.exports = { docxToHtml, modelToDocx, htmlToPdf, pdfToHtml };
