const fs = require('fs');
const fonts = require('./fonts');
const para = require('./paragraph');

let mupdf = null;
async function load() {
  if (!mupdf) mupdf = await import('mupdf');
  return mupdf;
}

const OCR_FONT = 'PDFStudioOCR';
const TEXT_GAMMA = parseFloat(process.env.PS_GAMMA || '1.2');

function hex2(n) {
  return Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
}
function colorToHex(c) {
  if (!c) return '#000000';
  if (c.length === 1) return '#' + hex2(c[0]).repeat(3);
  if (c.length === 3) return '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
  if (c.length === 4) {
    const k = c[3];
    return '#' + hex2((1 - c[0]) * (1 - k)) + hex2((1 - c[1]) * (1 - k)) + hex2((1 - c[2]) * (1 - k));
  }
  return '#000000';
}
function hexToRgb(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
  const v = m ? parseInt(m[1], 16) : 0;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
function invert(m) {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
function apply(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
const num = (n) => (Math.round(n * 1000) / 1000).toString();

class Engine {
  static preload() { return load().catch(() => {}); }

  constructor() {
    this.doc = null;
    this.pages = new Map();
    this.fontCache = new Map(); // dosya yolu -> {font, ref}
    this.lineCache = new Map(); // sayfa -> satirlar
    this.paraCache = new Map(); // sayfa -> paragraflar
    this.ocrPages = new Set();
    this.path = null;
  }

  async open(input, filePath) {
    const m = await load();
    this.m = m;
    const data = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
    this.doc = m.Document.openDocument(data, 'application/pdf');
    this.path = filePath || (typeof input === 'string' ? input : null);
    this.pages.clear();
    this.fontCache.clear();
    this.lineCache.clear();
    this.paraCache.clear();
    if (this.textCache) this.textCache.clear();
    if (this.ruleCache) this.ruleCache.clear();
    this.ocrPages.clear();
    const info = { needsPassword: this.doc.needsPassword() };
    if (!info.needsPassword) this._afterOpen(info);
    return info;
  }

  authenticate(pw) {
    const ok = this.doc.authenticatePassword(pw) > 0;
    const info = { ok };
    if (ok) this._afterOpen(info);
    return info;
  }

  _afterOpen(info) {
    info.pageCount = this.doc.countPages();
    info.title = this.doc.getMetaData ? this.doc.getMetaData('info:Title') : '';
    if (this.doc.enableJournal) {
      try { this.doc.enableJournal(); } catch (e) { /* ignore */ }
    }
  }

  page(i) {
    let p = this.pages.get(i);
    if (!p) {
      p = this.doc.loadPage(i);
      this.pages.set(i, p);
    }
    return p;
  }
  invalidate(i) {
    const p = this.pages.get(i);
    if (p && p.destroy) { try { p.destroy(); } catch (e) { /* ignore */ } }
    this.pages.delete(i);
    this.lineCache.delete(i);
    this.paraCache.delete(i);
    if (this.textCache) this.textCache.delete(i);
    if (this.ruleCache) this.ruleCache.delete(i);
  }
  invalidateAll() {
    for (const i of [...this.pages.keys()]) this.invalidate(i);
    this.lineCache.clear();
    this.paraCache.clear();
    if (this.textCache) this.textCache.clear();
    if (this.ruleCache) this.ruleCache.clear();
  }

  pageSize(i) {
    const b = this.page(i).getBounds();
    return { width: b[2] - b[0], height: b[3] - b[1] };
  }

  allPageSizes() {
    const out = [];
    for (let i = 0; i < this.doc.countPages(); i++) out.push(this.pageSize(i));
    return out;
  }

  // zoom: sayi ya da [sx, sy]. sharp: ekran icin yazi kenarlarini biraz koyulastir (ince yazi silik kalmasin)
  render(i, zoom, fmt = 'png', sharp = false) {
    const m = mupdf;
    const [sx, sy] = Array.isArray(zoom) ? zoom : [zoom, zoom];
    const pix = this.page(i).toPixmap(m.Matrix.scale(sx, sy), m.ColorSpace.DeviceRGB, false, true);
    if (sharp && TEXT_GAMMA !== 1) pix.gamma(TEXT_GAMMA);
    const buf = fmt === 'jpeg' ? pix.asJPEG(92, false) : pix.asPNG();
    const out = { data: Buffer.from(buf), width: pix.getWidth(), height: pix.getHeight() };
    pix.destroy && pix.destroy();
    return out;
  }

  // Piksel ornekleme (arka plan rengi icin)
  samplePixmap(i, zoom = 2) {
    const m = mupdf;
    return this.page(i).toPixmap(m.Matrix.scale(zoom, zoom), m.ColorSpace.DeviceRGB, false, false);
  }

  getLines(i) {
    if (this.lineCache.has(i)) return this.lineCache.get(i);
    const page = this.page(i);
    const st = page.toStructuredText('preserve-whitespace,preserve-spans');
    const lines = [];
    const ocrKey = page.getObject().get(OCR_FONT);
    const isOcr = !!(ocrKey && !ocrKey.isNull());
    let blockIdx = -1;
    let cur = null;
    st.walk({
      beginTextBlock() { blockIdx++; },
      beginLine(bbox, wmode, dir) {
        cur = { bbox: [...bbox], wmode, dir: [...dir], chars: [], block: blockIdx };
      },
      onChar(c, origin, font, size, quad, color) {
        if (!cur) return;
        cur.chars.push({ c, origin: [...origin], font, size, color, quad: [...quad] });
      },
      endLine() {
        if (!cur) return;
        // tablo hucreleri gibi birbirinden uzak parcalar ayri satir olur: yalniz tiklanan parca duzenlenir
        const groups = [];
        let g = [];
        let prevR = null;
        for (const x of cur.chars) {
          if (x.c.trim()) {
            const xs = [x.quad[0], x.quad[2], x.quad[4], x.quad[6]];
            const l0 = Math.min(...xs), r0 = Math.max(...xs);
            if (!isOcr && prevR != null && g.length && l0 - prevR > Math.max(6, x.size * 1.6) && cur.wmode === 0) { groups.push(g); g = []; }
            prevR = r0;
          }
          g.push(x);
        }
        if (g.length) groups.push(g);
        for (const ch of groups) {
          const text = ch.map((x) => x.c).join('');
          if (!text.trim().length) continue;
          const first = ch.find((x) => x.c.trim()) || ch[0];
          const fname = first.font.getName();
          let x0 = cur.bbox[0], x1 = cur.bbox[2];
          let bb = cur.bbox;
          if (groups.length > 1) {
            const xs = ch.filter((x) => x.c.trim()).flatMap((x) => [x.quad[0], x.quad[2], x.quad[4], x.quad[6]]);
            x0 = Math.min(...xs); x1 = Math.max(...xs);
            bb = [x0, cur.bbox[1], x1, cur.bbox[3]];
          }
          lines.push({
            id: lines.length,
            block: cur.block,
            bbox: [...bb],
            text,
            font: fname,
            size: Math.round(Math.min(first.size, Math.max(4, (cur.bbox[3] - cur.bbox[1]) / 1.1)) * 100) / 100,
            color: colorToHex(first.color),
            bold: first.font.isBold(),
            italic: first.font.isItalic(),
            mono: first.font.isMono(),
            serif: first.font.isSerif(),
            origin: first.origin,
            baseline: (() => { const ys = ch.filter((x) => x.c.trim()).map((x) => Math.round(x.origin[1] * 10) / 10); const cnt = new Map(); let best = ys[0], bc = 0; for (const y of ys) { const c = (cnt.get(y) || 0) + 1; cnt.set(y, c); if (c > bc) { bc = c; best = y; } } return best != null ? best : ch[ch.length - 1].origin[1]; })(),
            horizontal: cur.wmode === 0 && Math.abs(cur.dir[1]) < 0.01 && cur.dir[0] > 0,
            ocr: isOcr,
            width: x1 - x0,
          });
        }
        cur = null;
      },
    });
    st.destroy && st.destroy();
    this.lineCache.set(i, lines);
    return lines;
  }


  // Satir cevresinden arka plan rengi, satir icinden en koyu renk (taranmis sayfalar)
  _sampleStyle(i, bbox) {
    const Z = 2;
    const pix = this.samplePixmap(i, Z);
    const W = pix.getWidth(), H = pix.getHeight(), n = pix.getNumberOfComponents(), stride = pix.getStride();
    const px = pix.getPixels();
    const at = (x, y) => {
      x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(H - 1, y));
      const o = y * stride + x * n;
      return [px[o], px[o + 1], px[o + 2]];
    };
    const x0 = Math.floor(bbox[0] * Z), y0 = Math.floor(bbox[1] * Z), x1 = Math.ceil(bbox[2] * Z), y1 = Math.ceil(bbox[3] * Z);
    const samples = [];
    for (let x = x0; x <= x1; x += 2) { samples.push(at(x, y0 - 3)); samples.push(at(x, y1 + 3)); }
    for (let y = y0; y <= y1; y += 2) { samples.push(at(x0 - 3, y)); samples.push(at(x1 + 3, y)); }
    const med = (k) => { const a = samples.map((s) => s[k]).sort((p, q) => p - q); return a[a.length >> 1] || 255; };
    const bg = [med(0), med(1), med(2)];
    let dark = [0, 0, 0], dl = 1e9;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = at(x, y); const l = c[0] + c[1] + c[2];
      if (l < dl) { dl = l; dark = c; }
    }
    pix.destroy && pix.destroy();
    const h = (v) => v.toString(16).padStart(2, '0');
    return { bg: '#' + bg.map(h).join(''), fg: '#' + dark.map(h).join('') };
  }

  // ---- metin duzenleme -------------------------------------------------

  _fontRef(file) {
    let e = this.fontCache.get(file);
    if (!e) {
      const font = new mupdf.Font('F' + this.fontCache.size, file);
      const ref = this.doc.addFont(font);
      e = { font, ref, name: 'PSF' + this.fontCache.size };
      this.fontCache.set(file, e);
    }
    return e;
  }

  _measure(entry, text, size) {
    let w = 0;
    let missing = false;
    const gids = [];
    for (const ch of text) {
      const gid = entry.font.encodeCharacter(ch.codePointAt(0));
      if (!gid && ch !== ' ' && ch !== ' ') missing = true;
      gids.push(gid);
      w += entry.font.advanceGlyph(gid) * size;
    }
    return { width: w, gids, missing };
  }

  // Sayfa kaynaklarina font ekle (sayfa basina bir kez)
  _ensureResourceFont(page, entry) {
    const pageObj = page.getObject();
    let res = pageObj.getInheritable('Resources');
    if (!res || res.isNull()) {
      res = this.doc.newDictionary();
      pageObj.put('Resources', res);
    } else if (!pageObj.get('Resources') || pageObj.get('Resources').isNull()) {
      // miras alinan kaynaklari sayfaya kopyala
      const copy = this.doc.newDictionary();
      res.forEach((v, k) => copy.put(k, v));
      pageObj.put('Resources', copy);
      res = pageObj.get('Resources');
    }
    let fd = res.get('Font');
    if (!fd || fd.isNull()) {
      fd = this.doc.newDictionary();
      res.put('Font', fd);
      fd = res.get('Font');
    }
    if (!fd.get(entry.name) || fd.get(entry.name).isNull()) fd.put(entry.name, entry.ref);
  }

  _appendContent(page, text) {
    const doc = this.doc;
    const pageObj = page.getObject();
    const contents = pageObj.get('Contents');
    const mk = (s) => doc.addStream(Buffer.from(s, 'latin1'), {});
    const arr = doc.newArray();
    arr.push(mk('q\n'));
    if (contents && contents.isArray()) {
      for (let k = 0; k < contents.length; k++) arr.push(contents.get(k));
    } else if (contents && !contents.isNull()) {
      arr.push(contents);
    }
    arr.push(mk('\nQ\n'));
    arr.push(mk(text));
    pageObj.put('Contents', arr);
  }

  /**
   * edits: [{ line (getLines ogesi), text, family?, bold?, italic?, size?, color?, align?, cover?:hex, fit?:bool }]
   */
  applyEdits(i, edits) {
    const doc = this.doc;
    const page = this.page(i);
    const m = mupdf;
    const T = page.getTransform();
    const Ti = invert(T);
    const ops = [];
    doc.beginOperation('Metin düzenle');
    try {
      // 1) orijinal metni sil (OCR/taranmis satirlar icin ortu kutusu kullanilir)
      let redacted = 0;
      for (const e of edits) {
        const l = e.line;
        if (l.ocr || e.coverOnly || e.cover) continue;
        const [x0, y0, x1, y1] = l.bbox;
        const h = y1 - y0;
        const annot = page.createAnnotation('Redact');
        annot.setRect([x0 + 0.2, y0 + h * 0.12, x1 - 0.2, y1 - h * 0.12]);
        redacted++;
      }
      if (redacted) page.applyRedactions(false, m.PDFPage.REDACT_IMAGE_NONE, m.PDFPage.REDACT_LINE_ART_NONE, m.PDFPage.REDACT_TEXT_REMOVE);

      // 2) yeni metni yaz
      let stream = '';
      const used = new Set();
      for (const e of edits) {
        const l = e.line;
        const size = e.size || l.size;
        const bold = e.bold != null ? e.bold : l.bold;
        const italic = e.italic != null ? e.italic : l.italic;
        let res = e.family
          ? { family: e.family, file: fonts.fileFor(e.family, bold, italic) || fonts.fileFor(e.family, false, false) }
          : fonts.resolve(l.font, { bold, italic, mono: l.mono, serif: l.serif });
        let entry = this._fontRef(res.file);
        let text = e.text.replace(/\r?\n/g, ' ');
        let meas = this._measure(entry, text, size);
        if (meas.missing) {
          for (const alt of ['Arial', 'Segoe UI', 'Times New Roman']) {
            const f = fonts.fileFor(alt, bold, italic) || fonts.fileFor(alt, false, false);
            if (!f) continue;
            const en = this._fontRef(f);
            const mm = this._measure(en, text, size);
            if (!mm.missing) { entry = en; meas = mm; break; }
          }
        }
        if (!used.has(entry.name)) { this._ensureResourceFont(page, entry); used.add(entry.name); }

        // sigmayan metin diger PDF programlari gibi alt satira gecer (sayfadaki yazi alaninin sagina kadar)
        const origW = l.width;
        const align = e.align || 'left';
        let rightLim = l.bbox[2];
        let nextL = Infinity;
        for (const o of this.getLines(i)) {
          if (!o.horizontal || o === l) continue;
          if (o.bbox[2] > rightLim) rightLim = o.bbox[2];
          const ov = Math.min(o.bbox[3], l.bbox[3]) - Math.max(o.bbox[1], l.bbox[1]);
          if (ov > 0.5 * (l.bbox[3] - l.bbox[1]) && o.bbox[0] >= l.bbox[2] - 0.5 && o.bbox[0] < nextL) nextL = o.bbox[0]; // ayni satirdaki sonraki hucre
        }
        if (nextL < Infinity) rightLim = Math.max(l.bbox[2], nextL - 3);
        const boxW = e.fit === false ? origW : Math.max(origW, rightLim - l.bbox[0]);
        const wrapped = [];
        for (const para of text.split('\n')) {
          const words = para.split(' ');
          let curL = '';
          for (const wd of words) {
            const cand = curL ? curL + ' ' + wd : wd;
            if (curL && this._measure(entry, cand, size).width > boxW * 1.001) { wrapped.push(curL); curL = wd; }
            else curL = cand;
          }
          wrapped.push(curL);
        }
        if (wrapped.length > 1) meas = null;

        let sty = null;
        if (l.ocr) sty = this._sampleStyle(i, l.bbox);
        const colorHex = e.color || (sty ? sty.fg : l.color);
        const [r, g, bl] = hexToRgb(colorHex);

        if (l.ocr || e.cover) {
          const [cr, cg, cb] = hexToRgb(e.cover || (sty ? sty.bg : '#ffffff'));
          const [bx0, by0, bx1, by1] = l.bbox;
          const pad = size * 0.12;
          const corners = [apply(Ti, bx0 - 1.5, by0 - 1 - pad), apply(Ti, bx1 + 1.5, by1 + 1 + pad)];
          const rx = Math.min(corners[0][0], corners[1][0]);
          const ry = Math.min(corners[0][1], corners[1][1]);
          const rw = Math.abs(corners[1][0] - corners[0][0]);
          const rh = Math.abs(corners[1][1] - corners[0][1]);
          stream += `${num(cr)} ${num(cg)} ${num(cb)} rg ${num(rx)} ${num(ry)} ${num(rw)} ${num(rh)} re f\n`;
        }
        const a2 = Ti[0], b2 = Ti[1], c2 = Ti[2], d2 = Ti[3];
        const ux = apply([a2, b2, c2, d2, 0, 0], 1, 0);
        const uy = apply([a2, b2, c2, d2, 0, 0], 0, -1);
        wrapped.forEach((ln, k) => {
          if (!ln) return;
          let mk = this._measure(entry, ln, size);
          let tz = 100;
          if (mk.width > boxW * 1.001 && boxW > 0) tz = Math.max(60, (boxW / mk.width) * 100); // tek sozcuk sigmazsa
          const w = mk.width * (tz / 100);
          let x = l.bbox[0];
          if (align === 'center') x = l.bbox[0] + (origW - w) / 2;
          else if (align === 'right') x = l.bbox[2] - w;
          const y = l.baseline + k * size * 1.2;
          const [px, py] = apply(Ti, x, y);
          const hex = mk.gids.map((g) => g.toString(16).padStart(4, '0')).join('');
          stream += `BT /${entry.name} ${num(size)} Tf ${num(r)} ${num(g)} ${num(bl)} rg ${tz.toFixed(1)} Tz ` +
            `${num(ux[0])} ${num(ux[1])} ${num(uy[0])} ${num(uy[1])} ${num(px)} ${num(py)} Tm <${hex}> Tj ET\n`;
          if (e.underline) {
            const [x2, y2] = apply(Ti, x + w, y + size * 0.12);
            const [x1_, y1_] = apply(Ti, x, y + size * 0.12);
            stream += `${num(r)} ${num(g)} ${num(bl)} RG ${num(Math.max(0.4, size / 18))} w ${num(x1_)} ${num(y1_)} m ${num(x2)} ${num(y2)} l S\n`;
          }
        });
      }
      this._appendContent(page, stream);
      doc.endOperation();
    } catch (err) {
      try { doc.abandonOperation(); } catch (e2) { /* ignore */ }
      throw err;
    }
    this.invalidate(i);
  }


  getParagraphs(i) {
    if (this.paraCache.has(i)) return this.paraCache.get(i);
    const spans = this.getLines(i).filter((l) => l.horizontal);
    const out = para.detectParagraphs(spans, this.pageSize(i).width, this.getRules(i));
    this.paraCache.set(i, out);
    return out;
  }

  _pickEntry(srcLine, bold, italic, family, text, size) {
    const res = family
      ? { file: fonts.fileFor(family, bold, italic) || fonts.fileFor(family, false, false) }
      : fonts.resolve(srcLine.font, { bold, italic, mono: srcLine.mono, serif: srcLine.serif });
    let entry = this._fontRef(res.file);
    let meas = this._measure(entry, text, size);
    if (meas.missing) {
      for (const alt of ['Arial', 'Segoe UI', 'Times New Roman']) {
        const f = fonts.fileFor(alt, bold, italic) || fonts.fileFor(alt, false, false);
        if (!f) continue;
        const en = this._fontRef(f);
        const mm = this._measure(en, text, size);
        if (!mm.missing) { entry = en; meas = mm; break; }
      }
    }
    return { entry, meas };
  }

  /**
   * Paragrafi yeniden yaz. runs = [{text, src, bold, italic, underline, size, color, family}]
   * Metin paragraf genisligine gore otomatik satirlara bolunur.
   */
  applyParagraph(i, paraId, runs, alignOverride) {
    const doc = this.doc;
    const page = this.page(i);
    const m = mupdf;
    const P = this.getParagraphs(i)[paraId];
    if (!P) throw new Error('Paragraf bulunamadı (sayfa yenilenmiş olabilir)');
    const allLines = this.getLines(i);
    const spanLines = P.spanIds.map((id) => allLines[id]);
    const Ti = invert(page.getTransform());
    const align = alignOverride || P.align;
    const lin = [Ti[0], Ti[1], Ti[2], Ti[3], 0, 0];
    let grew = 0;
    doc.beginOperation('Paragraf düzenle');
    try {
      let redacted = 0;
      for (const l of spanLines) {
        if (l.ocr) continue;
        const [x0, y0, x1, y1] = l.bbox;
        const h = y1 - y0;
        const annot = page.createAnnotation('Redact');
        annot.setRect([x0 + 0.2, y0 + h * 0.12, x1 - 0.2, y1 - h * 0.12]);
        redacted++;
      }
      if (redacted) page.applyRedactions(false, m.PDFPage.REDACT_IMAGE_NONE, m.PDFPage.REDACT_LINE_ART_NONE, m.PDFPage.REDACT_TEXT_REMOVE);

      let stream = '';
      let sty = null;
      if (P.ocr) {
        for (const v of P.vlines) {
          const bb = [v.x0, v.baseline - v.size * 0.95, v.x1, v.baseline + v.size * 0.3];
          const st = this._sampleStyle(i, bb);
          if (!sty) sty = st;
          const [cr, cg, cb] = hexToRgb(st.bg);
          const pad = v.size * 0.12;
          const c1 = apply(Ti, bb[0] - 1.5, bb[1] - 1 - pad);
          const c2 = apply(Ti, bb[2] + 1.5, bb[3] + 1 + pad);
          stream += `${num(cr)} ${num(cg)} ${num(cb)} rg ${num(Math.min(c1[0], c2[0]))} ${num(Math.min(c1[1], c2[1]))} ${num(Math.abs(c2[0] - c1[0]))} ${num(Math.abs(c2[1] - c1[1]))} re f\n`;
        }
      }

      const tokens = [];
      for (const r of runs) {
        const src = allLines[r.src] || spanLines[0];
        const size = r.size || src.size;
        const bold = r.bold != null ? r.bold : src.bold;
        const italic = r.italic != null ? r.italic : src.italic;
        const color = r.color || (P.ocr && sty ? sty.fg : src.color);
        const parts = String(r.text).match(/\n|[ \t ]+|[^\s ]+/g) || [];
        for (const t of parts) {
          const isNL = t === '\n';
          const isSpace = !isNL && /^[ \t ]+$/.test(t);
          const { entry, meas } = this._pickEntry(src, bold, italic, r.family || null, isNL ? ' ' : t.replace(/[\t ]/g, ' '), size);
          tokens.push({
            text: t, entry, gids: meas.gids, width: isNL ? 0 : meas.width, size, color, underline: !!r.underline, isSpace, isNL,
            key: `${entry.name}|${size}|${color}|${r.underline ? 1 : 0}`,
          });
        }
      }

      const { lines, availOf } = para.layout(tokens, P, align);
      const vl = P.vlines;
      const lead = P.leading || (vl[0].size * 1.2);
      const baseOf = (k) => (k < vl.length ? vl[k].baseline : vl[vl.length - 1].baseline + (k - vl.length + 1) * lead);
      const lastIdx = lines.length - 1;
      const used = new Set();
      lines.forEach((ln, k) => {
        const avail = availOf(k);
        const baseX = k === 0 ? P.left1 : P.leftN;
        let x = baseX;
        let extra = 0;
        if (align === 'center') x = baseX + (avail - ln.width) / 2;
        else if (align === 'right') x = P.right - ln.width;
        else if (align === 'justify' && k !== lastIdx && !ln.forced) {
          const gaps = ln.items.filter((q) => q.type === 'space').length;
          if (gaps > 0 && avail > ln.width) extra = Math.min((avail - ln.width) / gaps, vl[0].size * 1.2);
        }
        const y = baseOf(k);
        const groups = [];
        let px = x;
        const add = (tok, space) => {
          const g = groups[groups.length - 1];
          if (g && g.key === tok.key && !(extra && g.endsWithSpace)) {
            g.gids = g.gids.concat(tok.gids); g.width += tok.width; g.endsWithSpace = space;
          } else groups.push({ key: tok.key, tok, x: px, gids: [...tok.gids], width: tok.width, endsWithSpace: space });
        };
        for (const q of ln.items) {
          if (q.type === 'space') { add(q.tok, true); px += q.width + extra; }
          else for (const t of q.parts) { add(t, false); px += t.width; }
        }
        for (const g of groups) {
          const t = g.tok;
          if (!used.has(t.entry.name)) { this._ensureResourceFont(page, t.entry); used.add(t.entry.name); }
          const [r, gg, b] = hexToRgb(t.color);
          const [qx, qy] = apply(Ti, g.x, y);
          const ux = apply(lin, 1, 0);
          const uy = apply(lin, 0, -1);
          const hex = g.gids.map((q) => q.toString(16).padStart(4, '0')).join('');
          stream += `BT /${t.entry.name} ${num(t.size)} Tf ${num(r)} ${num(gg)} ${num(b)} rg 100 Tz ${num(ux[0])} ${num(ux[1])} ${num(uy[0])} ${num(uy[1])} ${num(qx)} ${num(qy)} Tm <${hex}> Tj ET\n`;
          if (t.underline) {
            const a1 = apply(Ti, g.x, y + t.size * 0.12);
            const a2 = apply(Ti, g.x + g.width, y + t.size * 0.12);
            stream += `${num(r)} ${num(gg)} ${num(b)} RG ${num(Math.max(0.4, t.size / 18))} w ${num(a1[0])} ${num(a1[1])} m ${num(a2[0])} ${num(a2[1])} l S\n`;
          }
        }
      });
      grew = Math.max(0, lines.length - vl.length);
      this._appendContent(page, stream);
      doc.endOperation();
    } catch (err) {
      try { doc.abandonOperation(); } catch (e2) { /* ignore */ }
      throw err;
    }
    this.invalidate(i);
    return { grew };
  }

  // Taranmis sayfalar icin gorunmez (aranabilir) metin katmani
  addOcrLayer(i, words) {
    // words: [{text, bbox:[x0,y0,x1,y1] (fitz uzayi), size}]
    const doc = this.doc;
    const page = this.page(i);
    const T = page.getTransform();
    const Ti = invert(T);
    const file = fonts.fileFor('Arial', false, false);
    doc.beginOperation('OCR');
    const entry = this._fontRef(file);
    this._ensureResourceFont(page, entry);
    let s = '';
    for (const w of words) {
      const meas = this._measure(entry, w.text, w.size);
      if (!meas.width) continue;
      const [x0, , x1, y1] = w.bbox;
      const tz = Math.max(20, Math.min(400, ((x1 - x0) / meas.width) * 100));
      const [px, py] = apply(Ti, x0, y1 - w.size * 0.2);
      const ux = apply([Ti[0], Ti[1], Ti[2], Ti[3], 0, 0], 1, 0);
      const uy = apply([Ti[0], Ti[1], Ti[2], Ti[3], 0, 0], 0, -1);
      const hex = meas.gids.map((g) => g.toString(16).padStart(4, '0')).join('');
      s += `BT /${entry.name} ${num(w.size)} Tf 3 Tr ${tz.toFixed(1)} Tz ${num(ux[0])} ${num(ux[1])} ${num(uy[0])} ${num(uy[1])} ${num(px)} ${num(py)} Tm <${hex}> Tj ET\n`;
    }
    this._appendContent(page, s);
    page.getObject().put(OCR_FONT, true);
    doc.endOperation();
    this.invalidate(i);
    this.ocrPages.add(i);
  }

  // ---- sayfa islemleri --------------------------------------------------

  undo() { if (this.doc.canUndo()) { this.doc.undo(); this.fontCache.clear(); this.invalidateAll(); return true; } return false; }
  redo() { if (this.doc.canRedo()) { this.doc.redo(); this.fontCache.clear(); this.invalidateAll(); return true; } return false; }
  canUndo() { return this.doc.canUndo(); }
  canRedo() { return this.doc.canRedo(); }

  deletePage(i) { this.doc.deletePage(i); this.invalidateAll(); }
  rotatePage(i, deg) {
    const p = this.page(i).getObject();
    const cur = p.getInheritable('Rotate');
    const v = (((cur && !cur.isNull() ? cur.asNumber() : 0) + deg) % 360 + 360) % 360;
    p.put('Rotate', v);
    this.invalidate(i);
  }
  movePage(from, to) {
    const n = this.doc.countPages();
    const order = [...Array(n).keys()];
    order.splice(to, 0, order.splice(from, 1)[0]);
    this.doc.rearrangePages(order);
    this.invalidateAll();
  }
  insertPdf(srcBuf, at) {
    const src = mupdf.Document.openDocument(srcBuf, 'application/pdf');
    const n = src.countPages();
    let pos = at == null ? this.doc.countPages() : at;
    for (let k = 0; k < n; k++) this.doc.graftPage(pos + k, src, k);
    this.invalidateAll();
    return n;
  }

  save(filePath) {
    const buf = this.doc.saveToBuffer('garbage=compact,compress=yes');
    fs.writeFileSync(filePath, Buffer.from(buf.asUint8Array ? buf.asUint8Array() : buf));
    this.path = filePath;
  }
  toBuffer() {
    const buf = this.doc.saveToBuffer('garbage=compact,compress=yes');
    return Buffer.from(buf.asUint8Array ? buf.asUint8Array() : buf);
  }
}

Object.assign(Engine.prototype, require('./annots'), require('./textsearch'), require('./rules'));

module.exports = { Engine, OCR_FONT, hexToRgb };
