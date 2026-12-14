// Metin arama: buyuk/kucuk harf, Turkce i/I/ı/İ ve aksanlardan bagimsiz (ya da tam eslesme). Engine.prototype'a eklenir.

const MAX_HITS = 5000;

function foldChar(ch, exact) {
  if (/\s/.test(ch)) return ' ';
  if (ch === '­') return ''; // yumusak tire
  if (exact) return ch;
  if (ch === 'İ' || ch === 'I' || ch === 'ı') return 'i';
  return ch.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

// Metni katla; her katlanmis karakter icin kaynak karakter indeksini tut
function fold(chars, exact) {
  let s = '';
  const map = [];
  let lastSpace = true;
  for (let k = 0; k < chars.length; k++) {
    const f = foldChar(chars[k].c, exact);
    for (const c of f) {
      if (c === ' ') { if (lastSpace) continue; lastSpace = true; } else lastSpace = false;
      s += c; map.push(k);
    }
  }
  return { s, map };
}

function foldNeedle(needle, exact) {
  const { s } = fold([...needle].map((c) => ({ c })), exact);
  return s.replace(/^ +| +$/g, '');
}

module.exports = {
  _textIndex(i) {
    if (!this.textCache) this.textCache = new Map();
    let idx = this.textCache.get(i);
    if (idx) return idx;
    const st = this.page(i).toStructuredText('');
    const chars = [];
    let line = -1;
    try {
      st.walk({
        beginLine() { line++; },
        onChar(c, origin, font, size, quad) { chars.push({ c, q: quad, line }); },
      });
    } finally { st.destroy && st.destroy(); }
    idx = { chars, loose: null, exact: null };
    this.textCache.set(i, idx);
    return idx;
  },

  // [{page, rects:[[x0,y0,x1,y1], ...]}]  (satir basina bir dikdortgen)
  search(needle, exact) {
    const n = foldNeedle(String(needle || ''), !!exact);
    if (!n) return { hits: [], truncated: false };
    const hits = [];
    const pages = this.doc.countPages();
    for (let i = 0; i < pages && hits.length < MAX_HITS; i++) {
      const idx = this._textIndex(i);
      const key = exact ? 'exact' : 'loose';
      if (!idx[key]) idx[key] = fold(idx.chars, !!exact);
      const { s, map } = idx[key];
      let pos = 0;
      while ((pos = s.indexOf(n, pos)) !== -1) {
        const a = map[pos];
        const b = map[pos + n.length - 1];
        const rects = [];
        let cur = null;
        for (let k = a; k <= b; k++) {
          const ch = idx.chars[k];
          const q = ch.q;
          const x0 = Math.min(q[0], q[4]), x1 = Math.max(q[2], q[6]);
          const y0 = Math.min(q[1], q[3]), y1 = Math.max(q[5], q[7]);
          if (cur && cur.line === ch.line) {
            cur.r[0] = Math.min(cur.r[0], x0); cur.r[1] = Math.min(cur.r[1], y0);
            cur.r[2] = Math.max(cur.r[2], x1); cur.r[3] = Math.max(cur.r[3], y1);
          } else {
            cur = { line: ch.line, r: [x0, y0, x1, y1] };
            rects.push(cur);
          }
        }
        hits.push({ page: i, rects: rects.map((x) => x.r) });
        pos += Math.max(1, n.length);
        if (hits.length >= MAX_HITS) break;
      }
    }
    return { hits, truncated: hits.length >= MAX_HITS };
  },
};
