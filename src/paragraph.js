// Paragraf tespiti ve sarmali yazim. Engine sinifina mixin olarak eklenir.
const fonts = require('./fonts');

const num = (n) => (Math.round(n * 1000) / 1000).toString();

const BULLET_RE = /^\s*([•·▪●○■□\-–—*]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)])\s/;

function spread(a) { return Math.max(...a) - Math.min(...a); }

// Word gibi uretecler kelimeleri ayri parcalar olarak yazar ve aralarina bosluk karakteri koymaz;
// aralik sadece konumdadir. Iki parca arasinda bosluk kadar bosluk varsa bosluk eklenir.
function spaceBetween(a, b) {
  return b.bbox[0] - a.bbox[2] > 0.12 * b.size && !/\s$/.test(a.text) && !/^\s/.test(b.text);
}
function joinSpans(spans) {
  let t = '';
  spans.forEach((sp, k) => { if (k > 0 && spaceBetween(spans[k - 1], sp)) t += ' '; t += sp.text; });
  return t;
}

// Satir (span) listesinden gorsel satirlar ve paragraflar uretir
function detectParagraphs(spans, pageW, rules) {
  const R = rules || { h: [], v: [] };
  // Satirin orta yuksekliginde, xa..xb arasinda dikey tablo cizgisi var mi?
  const vBlock = (xa, xb, base, size) => {
    const mid = base - 0.3 * size;
    for (const r of R.v) if (r.x >= xa - 0.6 && r.x <= xb + 0.6 && r.y0 - 1 <= mid && r.y1 + 1 >= mid) return true;
    return false;
  };
  // Iki satir arasinda (altcizgi degil) yatay tablo cizgisi var mi?
  const hBlock = (A, B) => {
    const lo = A.baseline + 0.28 * A.size, hi = B.baseline - 0.65 * B.size;
    if (hi <= lo) return false;
    const ix0 = Math.max(A.x0, B.x0), ix1 = Math.min(A.x1, B.x1);
    for (const r of R.h) {
      if (r.y <= lo || r.y >= hi) continue;
      if (Math.min(r.x1, ix1) - Math.max(r.x0, ix0) >= 0.5 * (ix1 - ix0)) return true;
    }
    return false;
  };
  // Yazinin icinde bulundugu hucrenin sol/sag siniri (dikey cizgilerden)
  const cellBounds = (x0, x1, top, bot) => {
    const mid = (top + bot) / 2;
    let l = -Infinity, r = Infinity;
    for (const c of R.v) {
      if (c.y0 - 1 > mid || c.y1 + 1 < mid) continue;
      if (c.x <= x0 + 0.6) l = Math.max(l, c.x);
      else if (c.x >= x1 - 0.6) r = Math.min(r, c.x);
    }
    return { l, r };
  };

  const sorted = [...spans].sort((a, b) => a.baseline - b.baseline || a.bbox[0] - b.bbox[0]);
  const vls = [];
  // Satirin bulundugu sutunun/hucrenin sag kenari: hucre cizgisi varsa o, yoksa ayni boyuttaki komsu satirlarin en sagi
  const colRight = (V) => {
    if (V._R != null) return V._R;
    let r = V.x1;
    const cb = cellBounds(V.x0, V.x1, V.baseline - V.size, V.baseline);
    if (cb.r < Infinity) r = Math.max(r, cb.r - 3);
    else for (const o of vls) if (Math.abs(o.size - V.size) <= Math.max(0.6, 0.15 * V.size) && Math.abs(o.x0 - V.x0) <= 3 * V.size && o.x1 > r) r = o.x1;
    return (V._R = r);
  };
  for (const sp of sorted) {
    let v = null;
    for (let k = vls.length - 1; k >= 0 && k >= vls.length - 60; k--) {
      const c = vls[k];
      if (Math.abs(c.baseline - sp.baseline) > 0.35 * Math.max(c.size, sp.size)) continue;
      const gap = sp.bbox[0] - c.x1;
      // 1.25 em: madde isareti + metin birlesir, tablo sutunlari (>=1.6 em) birlesmez
      if (gap <= 1.25 * sp.size && gap >= -2 && !vBlock(c.x1, sp.bbox[0], sp.baseline, sp.size)) { v = c; break; }
    }
    if (!v) { v = { spans: [], x0: sp.bbox[0], x1: sp.bbox[2], baseline: sp.baseline, size: sp.size, best: 0 }; vls.push(v); }
    v.spans.push(sp);
    v.x1 = Math.max(v.x1, sp.bbox[2]);
    v.x0 = Math.min(v.x0, sp.bbox[0]);
    if (sp.text.length > v.best) { v.best = sp.text.length; v.size = sp.size; v.baseline = sp.baseline; }
  }
  for (const v of vls) { v.spans.sort((a, b) => a.bbox[0] - b.bbox[0]); v.text = joinSpans(v.spans); }
  vls.sort((a, b) => a.baseline - b.baseline || a.x0 - b.x0);

  const paras = [];
  for (const L of vls) {
    let target = null;
    if (!BULLET_RE.test(L.text)) {
      for (let k = paras.length - 1; k >= 0 && k >= paras.length - 40; k--) {
        const P = paras[k];
        const Pl = P.lines[P.lines.length - 1];
        const dy = L.baseline - Pl.baseline;
        if (dy < 0.5 || dy > 2.6 * Pl.size) continue;
        if (Math.abs(L.size - Pl.size) > (L.spans[0].ocr ? 2.2 : Math.max(0.6, 0.12 * Pl.size))) continue; // Word'de ayni paragrafta 11/12 pt karisabilir
        if (!(L.x0 < Pl.x1 && L.x1 > Pl.x0)) continue;
        if (hBlock(Pl, L)) continue;
        if (P.lines.length >= 2 && dy > P.leading * 1.35 + 0.5) continue;
        const cL = (L.x0 + L.x1) / 2;
        const cP = (Pl.x0 + Pl.x1) / 2;
        const centered = Math.abs(cL - cP) <= 2 && Math.abs(L.x0 - Pl.x0) > 4;
        if (centered || (P.center && Math.abs(cL - cP) <= 2)) {
          if (P.lines.length >= 2 && !P.center) continue;
          P.center = true; target = P; break;
        }
        if (P.center) continue;
        if (P.lines.length === 1) {
          if (Math.abs(L.x0 - Pl.x0) > 4 * Pl.size) continue;
        } else if (Math.abs(L.x0 - P.lines[1].x0) > 0.8 * Pl.size) continue;
        // sonraki satirin ilk kelimesi onceki satira sigardiysa satir sonu bilerek konmustur
        const fw = (L.text.trim().split(/\s+/)[0] || '').length;
        const limit = Math.max(P.maxX1, L.x1, colRight(Pl));
        // kelime genisligi: satirin kendi ortalama harf genisligi (buyuk harfler daha genis)
        const perChar = Math.max(0.575 * L.size, (1.15 * (L.x1 - L.x0)) / Math.max(1, L.text.trim().length));
        if (Pl.x1 + perChar * fw <= limit) continue;
        target = P; break;
      }
    }
    if (target) {
      const Pl = target.lines[target.lines.length - 1];
      if (target.lines.length === 1) target.leading = L.baseline - Pl.baseline;
      target.lines.push(L);
      target.maxX1 = Math.max(target.maxX1, L.x1);
    } else {
      paras.push({ lines: [L], maxX1: L.x1, leading: 0, center: false });
    }
  }

  return paras.map((P, idx) => {
    const ls = P.lines;
    const n = ls.length;
    const minX0 = Math.min(...ls.map((l) => l.x0));
    const maxX1 = Math.max(...ls.map((l) => l.x1));
    const first = ls[0];
    const centers = ls.map((l) => (l.x0 + l.x1) / 2);
    const x1s = ls.map((l) => l.x1);
    let align = 'left';
    if (n === 1) {
      // ortaya denk gelen ama sol kenari baska satirlarla ayni olan satir ortali degil, sola dayalidir
      if (Math.abs(centers[0] - pageW / 2) < 4 && first.x0 > pageW * 0.12 && !vls.some((o) => o !== first && Math.abs(o.x0 - first.x0) < 1.5)) align = 'center';
    } else if (spread(centers) <= 2.0 && spread(ls.map((l) => l.x0)) > 4) align = 'center';
    else if (n >= 3 && spread(x1s.slice(0, -1)) <= 1.5 && x1s[n - 1] <= x1s[0] + 0.5 && spread(ls.slice(1).map((l) => l.x0)) <= 1.5) align = 'justify';
    else if (n >= 2 && spread(x1s) <= 1.5 && spread(ls.map((l) => l.x0)) > 4) align = 'right';

    let left1 = first.x0;
    let leftN = n > 1 ? ls[1].x0 : first.x0;
    let right = maxX1;
    if (align === 'justify') right = x1s.slice(0, -1).sort((a, b) => a - b)[Math.floor((n - 1) / 2)];
    const cb = cellBounds(minX0, maxX1, Math.min(...ls.map((l) => l.baseline - l.size)), Math.max(...ls.map((l) => l.baseline)));
    if (n === 1 && align === 'left') {
      let r = Math.max(first.x1, pageW - first.x0);
      for (const o of vls) {
        if (o === first) continue;
        if (Math.abs(o.baseline - first.baseline) < first.size && o.x0 >= first.x1 + 1) r = Math.min(r, o.x0 - first.size * 0.5);
      }
      if (cb.r < Infinity) r = Math.min(r, cb.r - 5);
      right = Math.max(first.x1, r);
    }
    if (n >= 2 && align === 'left') {
      // sutunun gercek sag kenari: ayni boyuttaki komsu satirlarin en saga uzanani
      const top = Math.min(...ls.map((l) => l.baseline - l.size));
      const bot = Math.max(...ls.map((l) => l.baseline));
      let r = maxX1;
      let cap = Infinity;
      for (const o of vls) {
        if (Math.abs(o.size - first.size) <= 0.6 && o.x1 > r && o.x0 <= maxX1 && o.x1 >= minX0 && o.x0 >= minX0 - 2 * first.size) r = o.x1;
        if (o.x0 > maxX1 + first.size && o.baseline > top && o.baseline - o.size < bot) cap = Math.min(cap, o.x0 - first.size * 0.5);
      }
      if (cb.r < Infinity) { cap = Math.min(cap, cb.r - 5); r = Math.max(r, cb.r - 5); } // hucre ic boslugu ~5 pt
      right = Math.max(maxX1, Math.min(r, cap));
    }
    if (align === 'center') {
      const cx = centers.reduce((a, b) => a + b, 0) / n;
      let w = maxX1 - minX0;
      const lo = cb.l > -Infinity ? cb.l + 3 : 36;
      const hi = cb.r < Infinity ? cb.r - 3 : pageW - 36;
      if (n === 1) w = Math.max(w, 2 * Math.min(cx - lo, hi - cx));
      left1 = cx - w / 2; leftN = left1; right = cx + w / 2;
    } else if (align === 'right') { left1 = minX0; leftN = minX0; }

    const runs = [];
    const pushRun = (sp, text) => {
      const prev = runs[runs.length - 1];
      const base = sp.font.replace(/^[A-Z]{6}\+/, '');
      if (prev && prev.size === sp.size && prev.color === sp.color && prev.bold === sp.bold && prev.italic === sp.italic && prev.fontBase === base) { prev.text += text; return; }
      runs.push({ text, src: sp.id, fontBase: base, bold: sp.bold, italic: sp.italic, size: sp.size, color: sp.color });
    };
    ls.forEach((l, li) => {
      l.spans.forEach((sp, k) => {
        if (k > 0 && spaceBetween(l.spans[k - 1], sp) && runs.length) runs[runs.length - 1].text += ' ';
        pushRun(sp, sp.text);
      });
      if (li < n - 1) {
        const last = runs[runs.length - 1];
        const nextT = ls[li + 1].text;
        // satir ".tr", ",", ")" gibi noktalamayla basliyorsa ya da onceki satir yarim e-posta ("a@isi") ile bitiyorsa bosluk girmez
        const incompleteMail = /@[^.\s]*$/.test(last.text.split(/\s+/).pop()) && !/@/.test(nextT.trim().split(/\s+/)[0]);
        if (!incompleteMail && !/\s$/.test(last.text) && !/^\s/.test(nextT) && !/[A-Za-zÀ-ɏ]-$/.test(last.text) && !/^[.,;:!?)\]\/@_]/.test(nextT)) last.text += ' ';
      }
    });
    if (runs.length) {
      runs[0].text = runs[0].text.replace(/^\s+/, '');
      runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '');
    }
    const isOcr = !!first.spans[0].ocr;
    if (isOcr) {
      // taranmis sayfa: satir boyutlari dalgalanir; paragrafi tek boyut ve tek run'a indir
      const sizes = ls.map((l) => l.size).sort((a, b) => a - b);
      const med = Math.round(sizes[Math.floor(sizes.length / 2)] * 10) / 10;
      const merged = { ...runs[0], size: med, text: runs.map((r) => r.text).join('') };
      runs.length = 0; runs.push(merged);
    }
    const allSpans = ls.flatMap((l) => l.spans);
    return {
      id: idx,
      bbox: [minX0, Math.min(...allSpans.map((s) => s.bbox[1])), maxX1, Math.max(...allSpans.map((s) => s.bbox[3]))],
      spanIds: allSpans.map((s) => s.id),
      align, left1, leftN, right,
      vlines: ls.map((l) => ({ x0: l.x0, x1: l.x1, baseline: l.baseline, size: l.size })),
      leading: n > 1 ? ls[1].baseline - ls[0].baseline : first.size * 1.2,
      runs,
      ocr: isOcr,
      text: runs.map((r) => r.text).join(''),
    };
  });
}

// Runs -> satirlara sarilmis yerlesim
function layout(tokens, para, align) {
  const items = [];
  for (const t of tokens) {
    if (t.isNL) items.push({ type: 'nl' });
    else if (t.isSpace) items.push({ type: 'space', tok: t, width: t.width });
    else {
      const last = items[items.length - 1];
      if (last && last.type === 'word') { last.parts.push(t); last.width += t.width; }
      else items.push({ type: 'word', parts: [t], width: t.width });
    }
  }
  const lines = [];
  let cur = { items: [], width: 0, forced: false };
  const availOf = (k) => para.right - (k === 0 ? para.left1 : para.leftN);
  const trim = (ln) => { while (ln.items.length && ln.items[ln.items.length - 1].type === 'space') ln.width -= ln.items.pop().width; };
  for (const it of items) {
    if (it.type === 'nl') { trim(cur); cur.forced = true; lines.push(cur); cur = { items: [], width: 0, forced: false }; continue; }
    if (it.type === 'space') { if (cur.items.length) { cur.items.push(it); cur.width += it.width; } continue; }
    if (cur.items.length && cur.width + it.width > availOf(lines.length) + 0.01) {
      trim(cur); lines.push(cur); cur = { items: [], width: 0, forced: false };
    }
    cur.items.push(it); cur.width += it.width;
  }
  trim(cur);
  cur.forced = true;
  if (cur.items.length || !lines.length) lines.push(cur);
  return { lines, availOf };
}

module.exports = { detectParagraphs, layout, num };
