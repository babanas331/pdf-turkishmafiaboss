// Ek aciklama (vurgu, not, kalem, sekil, imza damgasi) ve serbest metin ekleme. Engine.prototype'a eklenir.
const fonts = require('./fonts');

const SKIP = new Set(['Link', 'Popup', 'Widget', 'Redact']);
const num = (n) => (Math.round(n * 1000) / 1000).toString();

function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const v = m ? parseInt(m[1], 16) : 0;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
function toHex(c) {
  if (!c || !c.length) return null;
  const h = (n) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
  if (c.length === 1) return '#' + h(c[0]).repeat(3);
  if (c.length === 3) return '#' + h(c[0]) + h(c[1]) + h(c[2]);
  if (c.length === 4) return '#' + h((1 - c[0]) * (1 - c[3])) + h((1 - c[1]) * (1 - c[3])) + h((1 - c[2]) * (1 - c[3]));
  return null;
}
function invert(m) {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

module.exports = {
  // Surukleme ile metin secimi -> satir basina dortgenler (sayfa koordinatlari)
  selectQuads(i, p, q) {
    const st = this.page(i).toStructuredText('preserve-whitespace');
    let quads = [];
    try { quads = st.highlight(p, q, 400) || []; } finally { st.destroy && st.destroy(); }
    return quads.map((x) => [...x]);
  },

  _annotOp(i, label, fn) {
    const doc = this.doc;
    const page = this.page(i);
    doc.beginOperation(label);
    try {
      const a = fn(page, this.m);
      if (a && a.update) a.update();
      doc.endOperation();
    } catch (err) {
      try { doc.abandonOperation(); } catch (e) { /* yoksay */ }
      throw err;
    }
    this.invalidate(i);
  },

  addMarkup(i, type, quads, hex, opacity) {
    if (!quads || !quads.length) return;
    this._annotOp(i, 'Vurgula', (page) => {
      const a = page.createAnnotation(type);
      a.setColor(rgb(hex));
      a.setQuadPoints(quads);
      if (opacity != null) a.setOpacity(opacity);
      return a;
    });
  },

  addInk(i, strokes, hex, width) {
    const list = strokes.filter((s) => s.length > 1);
    if (!list.length) return;
    this._annotOp(i, 'Kalem', (page) => {
      const a = page.createAnnotation('Ink');
      a.setColor(rgb(hex));
      a.setBorderWidth(width || 2);
      a.setInkList(list);
      return a;
    });
  },

  addShape(i, o) {
    this._annotOp(i, 'Şekil', (page, m) => {
      const a = page.createAnnotation(o.type);
      a.setColor(rgb(o.color));
      a.setBorderWidth(o.width || 2);
      if (o.type === 'Line') {
        a.setLine(o.a, o.b);
        a.setLineEndingStyles('None', o.arrow ? 'ClosedArrow' : 'None');
      } else {
        a.setRect(o.rect);
        if (o.fill) a.setInteriorColor(rgb(o.fill));
      }
      return a;
    });
  },

  addNote(i, x, y, text, hex) {
    this._annotOp(i, 'Not', (page) => {
      const a = page.createAnnotation('Text');
      a.setRect([x, y, x + 22, y + 22]);
      a.setIcon('Note');
      a.setColor(rgb(hex || '#f5c518'));
      a.setContents(text);
      return a;
    });
  },

  addStamp(i, rect, bytes) {
    this._annotOp(i, 'İmza', (page, m) => {
      const a = page.createAnnotation('Stamp');
      a.setStampImage(new m.Image(Buffer.from(bytes)));
      a.setRect(rect);
      return a;
    });
  },

  // Serbest metin: sayfa icerigine yazilir (Turkce karakter destekli)
  addText(i, o) {
    const doc = this.doc;
    const page = this.page(i);
    const Ti = invert(page.getTransform());
    const lin = [Ti[0], Ti[1], Ti[2], Ti[3], 0, 0];
    const size = o.size || 12;
    const lines = String(o.text).split(/\r?\n/);
    const src = { font: o.family || 'Arial', mono: false, serif: false };
    doc.beginOperation('Metin ekle');
    try {
      let stream = '';
      const used = new Set();
      lines.forEach((ln, k) => {
        if (!ln.trim()) return;
        const { entry, meas } = this._pickEntry(src, !!o.bold, !!o.italic, o.family || 'Arial', ln, size);
        if (!used.has(entry.name)) { this._ensureResourceFont(page, entry); used.add(entry.name); }
        const baseline = o.y + size * 0.92 + k * size * 1.2;
        const [px, py] = apply(Ti, o.x, baseline);
        const ux = apply(lin, 1, 0);
        const uy = apply(lin, 0, -1);
        const [r, g, b] = rgb(o.color);
        const hex = meas.gids.map((q) => q.toString(16).padStart(4, '0')).join('');
        stream += `BT /${entry.name} ${num(size)} Tf ${num(r)} ${num(g)} ${num(b)} rg 100 Tz ${num(ux[0])} ${num(ux[1])} ${num(uy[0])} ${num(uy[1])} ${num(px)} ${num(py)} Tm <${hex}> Tj ET\n`;
        if (o.underline) {
          const a1 = apply(Ti, o.x, baseline + size * 0.12);
          const a2 = apply(Ti, o.x + meas.width, baseline + size * 0.12);
          stream += `${num(r)} ${num(g)} ${num(b)} RG ${num(Math.max(0.4, size / 18))} w ${num(a1[0])} ${num(a1[1])} m ${num(a2[0])} ${num(a2[1])} l S\n`;
        }
      });
      if (stream) this._appendContent(page, stream);
      doc.endOperation();
    } catch (err) {
      try { doc.abandonOperation(); } catch (e) { /* yoksay */ }
      throw err;
    }
    this.invalidate(i);
  },

  listAnnots(i) {
    const page = this.page(i);
    const out = [];
    page.getAnnotations().forEach((a, idx) => {
      const type = a.getType();
      if (SKIP.has(type)) return;
      let color = null;
      try { color = toHex(a.getColor()); } catch (e) { /* yoksay */ }
      const b = a.getBounds();
      out.push({
        idx, type, rect: [b[0], b[1], b[2], b[3]],
        contents: (() => { try { return a.getContents() || ''; } catch (e) { return ''; } })(),
        color,
        resizable: type === 'Stamp' || type === 'Square' || type === 'Circle',
      });
    });
    return out;
  },

  _annot(i, idx) {
    const a = this.page(i).getAnnotations()[idx];
    if (!a) throw new Error('Açıklama bulunamadı');
    return a;
  },

  moveAnnot(i, idx, dx, dy) {
    this._annotOp(i, 'Taşı', () => {
      const a = this._annot(i, idx);
      const t = a.getType();
      if (t === 'Line') {
        const [p, q] = a.getLine();
        a.setLine([p[0] + dx, p[1] + dy], [q[0] + dx, q[1] + dy]);
      } else if (a.hasInkList()) {
        a.setInkList(a.getInkList().map((s) => s.map((pt) => [pt[0] + dx, pt[1] + dy])));
      } else if (a.hasQuadPoints()) {
        a.setQuadPoints(a.getQuadPoints().map((qd) => qd.map((v, k) => v + (k % 2 === 0 ? dx : dy))));
      } else {
        const r = a.getRect();
        a.setRect([r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy]);
      }
      return a;
    });
  },

  resizeAnnot(i, idx, rect) {
    this._annotOp(i, 'Boyutlandır', () => {
      const a = this._annot(i, idx);
      a.setRect(rect);
      return a;
    });
  },

  setAnnotColor(i, idx, hex) {
    this._annotOp(i, 'Renk', () => {
      const a = this._annot(i, idx);
      a.setColor(rgb(hex));
      return a;
    });
  },

  setAnnotContents(i, idx, text) {
    this._annotOp(i, 'Not düzenle', () => {
      const a = this._annot(i, idx);
      a.setContents(text);
      return a;
    });
  },

  // Silgi: pts (sayfa koordinati) boyunca r yaricapli silginin degdigi kalem/sekil/cizgi/vurgulari bulur.
  // Bir noktada cizim (kalem, sekil, cizgi) varsa yalniz o silinir; yoksa vurgu/alt cizgi/ustu cizili. dry degilse hepsini tek islemle siler.
  eraseAnnots(i, pts, r, dry) {
    const page = this.page(i);
    const list = page.getAnnotations();
    const segD = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    const drawn = [], marks = [];
    list.forEach((a, idx) => {
      const type = a.getType();
      let bw = 1;
      try { bw = a.getBorderWidth() || 1; } catch (e) { /* yoksay */ }
      const b = a.getBounds();
      const info = { idx, type, rect: [b[0], b[1], b[2], b[3]], bw };
      try {
        if (type === 'Ink') { info.strokes = a.getInkList(); drawn.push(info); }
        else if (type === 'Line') { info.line = a.getLine(); drawn.push(info); }
        else if (type === 'Square' || type === 'Circle') {
          info.box = a.getRect();
          try { const ic = a.getInteriorColor(); info.filled = !!(ic && ic.length); } catch (e) { info.filled = false; }
          drawn.push(info);
        } else if (type === 'Highlight' || type === 'Underline' || type === 'StrikeOut') {
          info.quads = a.getQuadPoints().map((q) => { const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
          marks.push(info);
        }
      } catch (e) { /* geometri okunamazsa atla */ }
    });
    const hitDrawn = (n, x, y) => {
      const reach = r + n.bw / 2;
      if (n.strokes) {
        for (const s of n.strokes) {
          if (s.length === 1 && Math.hypot(x - s[0][0], y - s[0][1]) <= reach) return true;
          for (let k = 1; k < s.length; k++) if (segD(x, y, s[k - 1][0], s[k - 1][1], s[k][0], s[k][1]) <= reach) return true;
        }
        return false;
      }
      if (n.line) return segD(x, y, n.line[0][0], n.line[0][1], n.line[1][0], n.line[1][1]) <= reach;
      const [x0, y0, x1, y1] = n.box;
      if (n.filled && x >= x0 && x <= x1 && y >= y0 && y <= y1) return true;
      if (n.type === 'Square') {
        const inOuter = x >= x0 - reach && x <= x1 + reach && y >= y0 - reach && y <= y1 + reach;
        const inInner = x > x0 + reach && x < x1 - reach && y > y0 + reach && y < y1 - reach;
        return inOuter && !inInner;
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(1, (x1 - x0) / 2), ry = Math.max(1, (y1 - y0) / 2);
      const d = Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
      return d <= reach;
    };
    const hitMark = (n, x, y) => n.quads.some((q) => x >= q[0] - r && x <= q[2] + r && y >= q[1] - r && y <= q[3] + r);
    const found = new Map();
    for (const [x, y] of pts) {
      const d = drawn.filter((n) => hitDrawn(n, x, y));
      for (const n of (d.length ? d : marks.filter((m) => hitMark(m, x, y)))) found.set(n.idx, { idx: n.idx, type: n.type, rect: n.rect });
    }
    const hits = [...found.values()];
    if (dry || !hits.length) return hits;
    this._annotOp(i, 'Sil', (pg) => {
      const cur = pg.getAnnotations();
      for (const h of hits.slice().sort((a, b) => b.idx - a.idx)) pg.deleteAnnotation(cur[h.idx]);
      return null;
    });
    return hits;
  },

  // Parça silgi: yalnız silginin değdiği kısmı siler; kalem, çizgi ve şekil çizgileri değen yerden kesilir, kalan parçalar korunur.
  // (Çizgi ve şekiller kalem çizgisine dönüşür; dolu şekiller, vurgular ve resimler bu kipte dokunulmaz.)
  erasePart(i, pts, r) {
    const page = this.page(i);
    const list = page.getAnnotations();
    const segD = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    const step = Math.max(0.5, Math.min(1.5, r / 3));
    const dense = (poly) => {
      const out = [poly[0]];
      for (let k = 1; k < poly.length; k++) {
        const a = poly[k - 1], b = poly[k];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
        for (let j = 1; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
      }
      return out;
    };
    const touched = (x, y, reach) => {
      if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach;
      for (let k = 1; k < pts.length; k++) if (segD(x, y, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]) <= reach) return true;
      return false;
    };
    const jobs = [];
    list.forEach((a, idx) => {
      const type = a.getType();
      let strokes = null;
      try {
        if (type === 'Ink') strokes = a.getInkList();
        else if (type === 'Line') strokes = [a.getLine()];
        else if (type === 'Square' || type === 'Circle') {
          let filled = false;
          try { const ic = a.getInteriorColor(); filled = !!(ic && ic.length); } catch (e) { /* yoksay */ }
          if (filled) return;
          const [x0, y0, x1, y1] = a.getRect();
          if (type === 'Square') strokes = [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
          else {
            const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, pl = [];
            for (let k = 0; k <= 120; k++) { const t = k / 120 * Math.PI * 2; pl.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
            strokes = [pl];
          }
        }
      } catch (e) { strokes = null; }
      if (!strokes) return;
      let bw = 1; try { bw = a.getBorderWidth() || 1; } catch (e) { /* yoksay */ }
      const reach = r + bw / 2;
      let any = false;
      const pieces = [];
      for (const s of strokes) {
        const d = s.length > 1 ? dense(s) : s;
        let cur = [];
        for (const p of d) {
          if (touched(p[0], p[1], reach)) { any = true; if (cur.length > 1) pieces.push(cur); cur = []; } else cur.push(p);
        }
        if (cur.length > 1) pieces.push(cur);
      }
      if (!any) return;
      let color = null, opacity = null;
      try { color = a.getColor(); } catch (e) { /* yoksay */ }
      try { opacity = a.getOpacity(); } catch (e) { /* yoksay */ }
      jobs.push({ idx, bw, color, opacity, pieces });
    });
    if (!jobs.length) return [];
    this._annotOp(i, 'Parça sil', (pg) => {
      const cur = pg.getAnnotations();
      for (const j of jobs.slice().sort((a, b) => b.idx - a.idx)) pg.deleteAnnotation(cur[j.idx]);
      for (const j of jobs) {
        if (!j.pieces.length) continue;
        const n = pg.createAnnotation('Ink');
        if (j.color && j.color.length) n.setColor(j.color);
        n.setBorderWidth(j.bw);
        if (j.opacity != null && j.opacity < 1) n.setOpacity(j.opacity);
        n.setInkList(j.pieces);
      }
      return null;
    });
    return jobs.map((j) => j.idx);
  },

  // Verilen noktadaki (sayfa birimi) sayfa içi resmin sınırları; yoksa null. En küçük (en içteki) resim seçilir.
  imageAt(i, x, y) {
    const st = this.page(i).toStructuredText('preserve-images');
    let best = null;
    try {
      st.walk({
        onImageBlock(bbox) {
          if (x < bbox[0] || x > bbox[2] || y < bbox[1] || y > bbox[3]) return;
          const area = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
          if (!best || area < best.area) best = { area, rect: [bbox[0], bbox[1], bbox[2], bbox[3]] };
        },
      });
    } finally { st.destroy && st.destroy(); }
    return best ? best.rect : null;
  },

  deleteAnnot(i, idx) {
    this._annotOp(i, 'Sil', (page) => {
      page.deleteAnnotation(page.getAnnotations()[idx]);
      return null;
    });
  },
};
