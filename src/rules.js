// Sayfadaki tablo cizgileri (yatay/dikey): paragraf tespitinde hucre sinirlari olarak kullanilir.
// Engine.prototype'a eklenir. Koordinatlar yazi (stext) ile ayni uzayda: sol ustten, y asagi.

const MAX_RULES = 6000;
const tx = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

module.exports = {
  getRules(i) {
    if (!this.ruleCache) this.ruleCache = new Map();
    if (this.ruleCache.has(i)) return this.ruleCache.get(i);
    const out = { h: [], v: [] };
    const add = (a, b) => {
      if (out.h.length + out.v.length >= MAX_RULES) return;
      const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
      if (dy <= 0.6 && dx >= 4) out.h.push({ y: (a[1] + b[1]) / 2, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) });
      else if (dx <= 0.6 && dy >= 4) out.v.push({ x: (a[0] + b[0]) / 2, y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
    };
    // Cizilen yol: ardisik duz parcalar
    const stroked = (path, ctm) => {
      let start = null, last = null;
      path.walk({
        moveTo(x, y) { start = last = tx(ctm, x, y); },
        lineTo(x, y) { const p = tx(ctm, x, y); if (last) add(last, p); last = p; },
        curveTo(x1, y1, x2, y2, x3, y3) { last = tx(ctm, x3, y3); },
        closePath() { if (last && start) add(last, start); last = start; },
      });
    };
    // Dolu ince dikdortgenler de cizgi olarak cizilir (Word/Chrome PDF'leri)
    const filled = (path, ctm) => {
      const pts = [];
      let curved = false;
      path.walk({
        moveTo(x, y) { pts.push(tx(ctm, x, y)); },
        lineTo(x, y) { pts.push(tx(ctm, x, y)); },
        curveTo() { curved = true; },
        closePath() {},
      });
      if (curved || pts.length < 4 || pts.length > 5) return;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      // dikdortgen mi: her nokta bir kosede
      if (!pts.every((p) => (Math.abs(p[0] - x0) < 0.3 || Math.abs(p[0] - x1) < 0.3) && (Math.abs(p[1] - y0) < 0.3 || Math.abs(p[1] - y1) < 0.3))) return;
      const w = x1 - x0, h = y1 - y0;
      if (h <= 2.5 && w >= 4 && w > h * 3) add([x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]);
      else if (w <= 2.5 && h >= 4 && h > w * 3) add([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]);
    };
    try {
      const dev = new this.m.Device({
        strokePath(path, stroke, ctm) { stroked(path, ctm); },
        fillPath(path, evenOdd, ctm) { filled(path, ctm); },
      });
      this.page(i).runPageContents(dev, this.m.Matrix.identity);
      dev.close && dev.close();
    } catch (e) { /* cizgi okunamazsa kurallarsiz devam */ }
    this.ruleCache.set(i, out);
    return out;
  },
};
