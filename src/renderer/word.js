// Yazı (Word benzeri) editörü: sekme çubuğunda "W" sekmeleri olarak çalışır, PDF sekmelerinden bağımsızdır.
// Sıfırdan yazma + .docx açıp düzenleme; .docx veya PDF olarak kaydeder. Uygulamanın geri kalanına yalnız
// sekme çubuğu ve üst bar düğmeleriyle dokunur (hepsi bu dosyadan eklenir).
(() => {
  const ps = window.__ps;
  const wapi = window.api && window.api.word;
  if (!ps || !wapi) return;
  const { S, $, api } = ps;

  const FONT0 = 'Calibri';
  const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
  const HEAD_PT = [20, 16, 13];
  const W = { tabs: [], active: null, seq: 0, zoom: 1, sel: null, pendingSize: null };

  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
    return el;
  };
  const toast = (m, err) => ps.toast(m, err);
  const baseName = (p) => String(p || '').split(/[\\/]/).pop();
  const samePath = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

  // ---- temizleyici: yapıştırılan / açılan HTML'den yalnız güvenli ve sade öğeler kalır ------------------
  const TAG_MAP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', SUB: 'sub', SUP: 'sup', P: 'p',
    H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', TABLE: 'table', TR: 'tr',
    TD: 'td', TH: 'td', BR: 'br', A: 'a', IMG: 'img', SPAN: 'span' };
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'CANVAS', 'AUDIO', 'VIDEO', 'LINK', 'META', 'HEAD',
    'TITLE', 'NOSCRIPT', 'TEMPLATE', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'MATH']);
  const BLOCKISH = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE']);
  const DECO = /^(underline|line-through|none|underline line-through|line-through underline)$/;
  const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|[a-z]+)$/i;
  const CSS_OK = {
    'text-align': /^(left|right|center|justify)$/,
    'font-weight': /^(bold|normal|[1-9]00)$/,
    'font-style': /^(italic|normal)$/,
    'text-decoration-line': DECO,
    'color': COLOR,
    'background-color': COLOR,
    'font-size': /^[\d.]+(pt|px)$/,
    'font-family': /^[\w\s,"'\-]+$/,
    'vertical-align': /^(sub|super)$/,
  };
  const tmpStyle = document.createElement('span');
  function cleanStyle(text, extra) {
    tmpStyle.style.cssText = text || '';
    const out = [];
    for (const [p, re] of Object.entries(CSS_OK)) {
      const v = tmpStyle.style.getPropertyValue(p).trim();
      if (v && re.test(v) && !(p === 'background-color' && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(v))) out.push(p + ':' + v);
    }
    if (extra) out.push(...extra);
    return out.join(';');
  }
  const SAFE_IMG = /^data:image\/(png|jpe?g|gif|bmp|webp|svg\+xml);base64,/i;
  function cleanInto(node, out) {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { out.append(document.createTextNode(ch.nodeValue)); continue; }
      if (ch.nodeType !== 1 || DROP.has(ch.tagName)) continue;
      const tag = ch.tagName;
      if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT' || tag === 'COLGROUP' || tag === 'CAPTION') { if (tag !== 'COLGROUP') cleanInto(ch, out); continue; }
      if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'PRE' || tag === 'BLOCKQUOTE') {
        const hasBlock = [...ch.children].some((c) => BLOCKISH.has(c.tagName));
        if (hasBlock) cleanInto(ch, out);
        else { const p = document.createElement('p'); const st = cleanStyle(ch.getAttribute('style')); if (st) p.setAttribute('style', st); cleanInto(ch, p); out.append(p); }
        continue;
      }
      if (tag === 'FONT') {
        const sp = document.createElement('span');
        const ex = [];
        if (ch.getAttribute('face')) ex.push('font-family:' + ch.getAttribute('face').replace(/[^\w\s,\-]/g, ''));
        if (/^#?[0-9a-f]{6}$/i.test(ch.getAttribute('color') || '')) ex.push('color:#' + ch.getAttribute('color').replace('#', ''));
        const st = cleanStyle(ch.getAttribute('style'), ex);
        if (st) sp.setAttribute('style', st);
        cleanInto(ch, sp); out.append(sp);
        continue;
      }
      const nt = TAG_MAP[tag];
      if (!nt) { cleanInto(ch, out); continue; } // bilinmeyen öğe: içeriği kalsın
      const el = document.createElement(nt);
      const st = cleanStyle(ch.getAttribute('style'));
      if (st) el.setAttribute('style', st);
      if (nt === 'a') {
        const hr = ch.getAttribute('href') || '';
        if (/^(https?:|mailto:)/i.test(hr)) el.setAttribute('href', hr);
      } else if (nt === 'img') {
        const src = ch.getAttribute('src') || '';
        if (!SAFE_IMG.test(src)) continue;
        el.setAttribute('src', src);
        const w = parseFloat(ch.getAttribute('width') || (ch.style && ch.style.width) || '');
        if (w > 0 && w < 3000) el.setAttribute('width', Math.round(w));
      } else if (nt === 'td') {
        const cs = parseInt(ch.getAttribute('colspan'), 10), rs = parseInt(ch.getAttribute('rowspan'), 10);
        if (cs > 1 && cs < 50) el.setAttribute('colspan', cs);
        if (rs > 1 && rs < 50) el.setAttribute('rowspan', rs);
      }
      if (nt !== 'br' && nt !== 'img') cleanInto(ch, el);
      out.append(el);
    }
  }
  function sanitize(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const box = document.createElement('div');
    cleanInto(doc.body, box);
    // çıplak metin / satır içi öğeler üst düzeyde kalmasın
    return box.innerHTML;
  }

  // ---- belge modeli (editör DOM'u -> .docx için sade veri) ------------------------------------------------
  const rgbHex = (s) => {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(s || '');
    if (!m || (m[4] != null && parseFloat(m[4]) === 0)) return null;
    return [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  function fmtOf(el, blockEl, base) {
    const cs = getComputedStyle(el);
    let u = false, st = false, hl = null, sup = false, sub = false, link = null;
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e);
      const tl = c.textDecorationLine || '';
      if (tl.includes('underline')) u = true;
      if (tl.includes('line-through')) st = true;
      if (!hl) hl = rgbHex(c.backgroundColor);
      if (e.tagName === 'SUP' || c.verticalAlign === 'super') sup = true;
      if (e.tagName === 'SUB' || c.verticalAlign === 'sub') sub = true;
      if (!link && e.tagName === 'A' && e.getAttribute('href')) link = e.getAttribute('href');
      if (e === blockEl) break;
    }
    if (hl === 'FFFFFF') hl = null; // sayfa zemini vurgu sayılmaz
    const f = {};
    const bold = parseInt(cs.fontWeight, 10) >= 600 || cs.fontWeight === 'bold';
    if (bold !== base.bold) f.b = bold;
    if (cs.fontStyle === 'italic') f.i = true;
    if (u) f.u = true;
    if (st) f.s = true;
    const col = rgbHex(cs.color);
    if (col && col !== '000000') f.color = col;
    if (hl) f.hl = hl;
    const pt = Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2;
    if (pt && pt !== base.size) f.size = pt;
    const fam = (cs.fontFamily.split(',')[0] || '').replace(/["']/g, '').trim();
    if (fam && fam.toLowerCase() !== FONT0.toLowerCase()) f.font = fam;
    if (sup) f.sup = true;
    if (sub) f.sub = true;
    if (link) f.link = link;
    return f;
  }
  function imgRun(img) {
    const src = img.getAttribute('src') || '';
    const i = src.indexOf(',');
    const m = /^data:image\/([a-z0-9+]+);base64$/i.exec(src.slice(0, i));
    if (!m) return null;
    let type = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    let data = src.slice(i + 1);
    const r = img.getBoundingClientRect();
    const w = r.width || img.naturalWidth || 100, hg = r.height || img.naturalHeight || 100;
    if (!['png', 'jpg', 'gif', 'bmp'].includes(type)) {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || Math.round(w); c.height = img.naturalHeight || Math.round(hg);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      data = c.toDataURL('image/png').split(',')[1]; type = 'png';
    }
    return { img: { data, w, h: hg, type } };
  }
  const alignOf = (el) => {
    const a = getComputedStyle(el).textAlign;
    return a === 'center' ? 'center' : (a === 'right' || a === 'end') ? 'right' : (a === 'justify' || a === 'justify-all') ? 'justify' : 'left';
  };
  const headLevel = (tag) => (/^H[1-6]$/.test(tag) ? Math.min(3, +tag[1]) : 0);
  function isTrailingBr(n, blockEl) {
    for (let e = n; e && e !== blockEl; e = e.parentNode) if (e.nextSibling) return false;
    return true;
  }
  function makePara(nodes, blockEl, extra) {
    const hh = (extra && extra.h) || 0;
    const base = { size: hh ? HEAD_PT[hh - 1] : 11, bold: !!hh };
    const runs = [];
    const push = (r) => {
      const last = runs[runs.length - 1];
      if (last && last.x != null && r.x != null) {
        const a = { ...last }, b = { ...r }; delete a.x; delete b.x;
        if (JSON.stringify(a) === JSON.stringify(b)) { last.x += r.x; return; }
      }
      runs.push(r);
    };
    const walk = (n) => {
      if (n.nodeType === 3) {
        const x = n.nodeValue.replace(/[\r\n]+/g, ' ');
        if (x && n.parentElement) push({ x, ...fmtOf(n.parentElement, blockEl, base) });
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { if (!isTrailingBr(n, blockEl)) runs.push({ br: true }); return; }
      if (n.tagName === 'IMG') { const r = imgRun(n); if (r) runs.push(r); return; }
      n.childNodes.forEach(walk);
    };
    nodes.forEach(walk);
    const p = { t: 'p', align: alignOf(blockEl), runs };
    if (hh) p.h = hh;
    if (extra && extra.list) p.list = extra.list;
    return p;
  }
  function listBlocks(list, ctx, level, parentOl) {
    const kind = list.tagName === 'OL' ? 'ol' : 'ul';
    const id = kind === 'ol' ? (parentOl != null ? parentOl : ++ctx.ol) : null;
    const info = () => ({ kind, level, id });
    const out = [];
    for (const li of list.children) {
      if (li.tagName === 'UL' || li.tagName === 'OL') { out.push(...listBlocks(li, ctx, level + 1, kind === 'ol' ? id : null)); continue; }
      if (li.tagName !== 'LI') continue;
      let inl = [], emitted = 0;
      const flush = () => {
        if (inl.some((n) => n.nodeType !== 3 || /\S/.test(n.nodeValue))) { out.push(makePara(inl, li, { list: info() })); emitted++; }
        inl = [];
      };
      for (const n of li.childNodes) {
        if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) { flush(); out.push(...listBlocks(n, ctx, level + 1, kind === 'ol' ? id : null)); emitted++; }
        else if (n.nodeType === 1 && n.tagName === 'TABLE') { flush(); out.push(tableModel(n, ctx)); emitted++; }
        else if (n.nodeType === 1 && n.tagName === 'P') { flush(); out.push(makePara([...n.childNodes], n, { list: info() })); emitted++; }
        else inl.push(n);
      }
      flush();
      if (!emitted) out.push(makePara([], li, { list: info() }));
    }
    return out;
  }
  function tableModel(table, ctx) {
    const rows = [...table.rows];
    const grid = [];
    rows.forEach((tr, r) => {
      let c = 0;
      for (const cell of tr.cells) {
        while (grid[r] && grid[r][c]) c++;
        for (let rr = 0; rr < cell.rowSpan; rr++) for (let cc = 0; cc < cell.colSpan; cc++) (grid[r + rr] = grid[r + rr] || [])[c + cc] = 1;
        c += cell.colSpan;
      }
    });
    const cols = Math.max(1, ...grid.map((g) => (g ? g.length : 0)));
    let widths = Array(cols).fill(1 / cols);
    const simple = rows.find((tr) => tr.cells.length === cols && [...tr.cells].every((c) => c.colSpan === 1));
    if (simple) {
      const ws = [...simple.cells].map((c) => c.getBoundingClientRect().width || 1);
      const sum = ws.reduce((a, b) => a + b, 0);
      widths = ws.map((w) => w / sum);
    }
    return {
      t: 'table', widths,
      rows: rows.map((tr) => [...tr.cells].map((cell) => ({ cs: cell.colSpan, rs: cell.rowSpan, blocks: blocksOf(cell, ctx) }))),
    };
  }
  function blocksOf(root, ctx) {
    const out = [];
    let inl = [];
    const flush = () => {
      if (inl.some((n) => n.nodeType !== 3 || /\S/.test(n.nodeValue))) {
        const p = makePara(inl, root, {});
        if (p.runs.length) out.push(p);
      }
      inl = [];
    };
    for (const n of root.childNodes) {
      if (n.nodeType === 3) { inl.push(n); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if ((t === 'P' || /^H[1-6]$/.test(t)) && [...n.children].some((c) => /^(UL|OL|TABLE|P|DIV|BLOCKQUOTE|H[1-6])$/.test(c.tagName))) {
        flush(); out.push(...blocksOf(n, ctx)); // tarayici bazen liste/tabloyu paragrafin icine koyar
      } else if (t === 'P' || /^H[1-6]$/.test(t)) { flush(); out.push(makePara([...n.childNodes], n, { h: headLevel(t) })); }
      else if (t === 'UL' || t === 'OL') { flush(); out.push(...listBlocks(n, ctx, 0, null)); }
      else if (t === 'TABLE') { flush(); out.push(tableModel(n, ctx)); }
      else if (t === 'DIV' || t === 'BLOCKQUOTE') {
        flush();
        if ([...n.children].some((c) => BLOCKISH.has(c.tagName))) out.push(...blocksOf(n, ctx));
        else out.push(makePara([...n.childNodes], n, {}));
      } else inl.push(n);
    }
    flush();
    return out;
  }
  function toModel(t) {
    const sheets = $('#wsheets');
    const z = sheets.style.zoom;
    sheets.style.zoom = '1'; // ölçüler yakınlaştırmadan etkilenmesin
    try { return { blocks: blocksOf(t.ed, { ol: 0 }) }; } finally { sheets.style.zoom = z; }
  }

  // ---- geri al / ileri al (sekme başına kendi geçmişi) -------------------------------------------------------
  const imgId = (t, d) => {
    let id = t.imgIds.get(d);
    if (!id) { id = t.imgs.size + 1; t.imgs.set(id, d); t.imgIds.set(d, id); }
    return id;
  };
  const pack = (t) => t.ed.innerHTML.replace(/src="(data:[^"]+)"/g, (m, d) => 'src="wimg:' + imgId(t, d) + '"');
  const unpack = (t, html) => html.replace(/src="wimg:(\d+)"/g, (m, i) => 'src="' + t.imgs.get(+i) + '"');
  function offsetOf(root, node, off) {
    const r = document.createRange();
    r.selectNodeContents(root);
    r.setEnd(node, off);
    return r.toString().length;
  }
  function selOffsets(ed) {
    const s = getSelection();
    if (!s.rangeCount || !ed.contains(s.anchorNode)) return null;
    const r = s.getRangeAt(0);
    return [offsetOf(ed, r.startContainer, r.startOffset), offsetOf(ed, r.endContainer, r.endOffset)];
  }
  function setOffsets(ed, a, b) {
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    let n, pos = 0, sN = null, sO = 0, eN = null, eO = 0;
    while ((n = w.nextNode())) {
      const len = n.nodeValue.length;
      if (!sN && a <= pos + len) { sN = n; sO = a - pos; }
      if (!eN && b <= pos + len) { eN = n; eO = b - pos; break; }
      pos += len;
    }
    const r = document.createRange();
    if (sN && eN) { r.setStart(sN, sO); r.setEnd(eN, eO); } else { r.selectNodeContents(ed); r.collapse(false); }
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }
  function snap(t) {
    clearTimeout(t.snapTimer); t.snapTimer = null;
    const html = pack(t);
    if (html === t.hist[t.hi].html) { syncDirty(t); return; }
    t.hist.length = t.hi + 1;
    t.hist.push({ html, sel: selOffsets(t.ed) });
    if (t.hist.length > 100) t.hist.shift();
    t.hi = t.hist.length - 1;
    syncDirty(t);
  }
  const flushSnap = (t) => { if (t.snapTimer) snap(t); };
  function gotoHist(t, i) {
    if (i < 0 || i >= t.hist.length) return;
    t.hi = i;
    const e = t.hist[i];
    t.ed.innerHTML = unpack(t, e.html);
    t.ed.focus();
    if (e.sel) setOffsets(t.ed, e.sel[0], e.sel[1]);
    syncDirty(t); updateToolbar(); updateCounts();
  }
  const undo = () => { const t = W.active; if (!t) return; flushSnap(t); gotoHist(t, t.hi - 1); };
  const redo = () => { const t = W.active; if (!t) return; flushSnap(t); gotoHist(t, t.hi + 1); };

  // ---- sekmeler ------------------------------------------------------------------------------------------------
  const bar = $('#tabbar');
  const view = h('div', { id: 'wview', hidden: true });
  document.body.append(view);
  let sheets, scroll, status, count, hint;
  const ctl = {};

  function syncDirty(t) {
    const d = pack(t) !== t.savedPacked;
    if (d !== t.dirty) { t.dirty = d; renderWordTabs(); }
    wapi.setDirty(W.tabs.filter((x) => x.dirty).length).catch(() => {});
  }
  const mo = new MutationObserver(() => { if (!bar.querySelector('.wnew')) renderWordTabs(); });
  function renderWordTabs() {
    mo.disconnect();
    bar.querySelectorAll('.wtab, .wnew').forEach((e) => e.remove());
    const plus = bar.querySelector('.tplus');
    for (const t of W.tabs) {
      const el = h('div', { class: 'tabitem wtab' + (t === W.active && !view.hidden ? ' active' : ''), title: t.source || t.savePath || t.name },
        h('span', { class: 'ticon doc' }, 'W'),
        h('span', { class: 'tdot', hidden: !t.dirty }, '●'),
        h('span', { class: 'tname' }, t.name),
        h('button', { class: 'tclose', title: 'Sekmeyi kapat (Ctrl+W)', onclick: (ev) => { ev.stopPropagation(); closeWordTab(t); } }, '✕'));
      el.addEventListener('click', () => showView(t));
      el.addEventListener('auxclick', (ev) => { if (ev.button === 1) { ev.preventDefault(); closeWordTab(t); } });
      if (plus) bar.insertBefore(el, plus); else bar.append(el);
    }
    const nb = h('button', { class: 'tplus wnew', title: 'Yazı belgesi (Word): yeni belge veya .docx aç', onclick: newMenu });
    nb.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/><path d="M6 8.5h4M6 11h4"/></svg>';
    if (plus) plus.after(nb); else bar.append(nb);
    const act = bar.querySelector('.wtab.active');
    if (act) act.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    mo.observe(bar, { childList: true });
  }
  function closeMenu() { const m = $('#wmenu'); if (m) m.remove(); }
  function newMenu(ev) {
    ev.stopPropagation();
    closeMenu();
    const r = ev.currentTarget.getBoundingClientRect();
    const m = h('div', { class: 'tabmenu', id: 'wmenu' },
      h('button', { onclick: () => { closeMenu(); newDoc(); } }, 'Yeni boş belge'),
      h('button', { onclick: () => { closeMenu(); openDocx(null); } }, 'Word dosyası (.docx) aç...'));
    document.body.append(m);
    m.style.left = Math.max(4, Math.min(r.left, innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = r.bottom + 4 + 'px';
  }
  document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('#wmenu, #wtblpop')) { closeMenu(); closeTblPop(); } });
  window.addEventListener('blur', () => { closeMenu(); closeTblPop(); });

  function addTab(o) {
    const t = {
      id: ++W.seq, name: o.name, source: o.source || null, savePath: o.savePath || null, suggestDir: o.suggestDir || null,
      dirty: false, imgs: new Map(), imgIds: new Map(), hist: [], hi: 0, snapTimer: null,
      ed: h('div', { class: 'wdoc wpage', contenteditable: 'true', spellcheck: 'true', hidden: true }),
    };
    t.ed.innerHTML = sanitize(o.html || '') || '<p><br></p>';
    normalize(t);
    t.savedPacked = pack(t);
    t.hist = [{ html: t.savedPacked, sel: null }];
    wire(t);
    W.tabs.push(t);
    ensureView();
    sheets.append(t.ed);
    showView(t);
    return t;
  }
  function showView(t) {
    ensureView();
    W.active = t;
    for (const x of W.tabs) x.ed.hidden = x !== t;
    view.hidden = false;
    bar.classList.add('w-on');
    renderWordTabs();
    applyZoom();
    fillFonts();
    t.ed.focus();
    updateToolbar(); updateCounts();
  }
  function hideView() {
    if (view.hidden) return;
    view.hidden = true;
    bar.classList.remove('w-on');
    renderWordTabs();
  }
  function closeWordTab(t) {
    if (t.dirty && !confirm('"' + t.name + '" kaydedilmemiş değişiklikler içeriyor. Yine de kapatılsın mı?')) return;
    const i = W.tabs.indexOf(t);
    const was = W.active === t;
    W.tabs.splice(i, 1);
    t.ed.remove();
    wapi.setDirty(W.tabs.filter((x) => x.dirty).length).catch(() => {});
    if (was) {
      const n = W.tabs[Math.min(i, W.tabs.length - 1)];
      if (n) showView(n); else { W.active = null; hideView(); }
    } else renderWordTabs();
  }
  // PDF sekmelerine geçilince editör kapanır (PDF sekmesi / dosya açma / sürükle-bırak)
  ps.on('tabSwitched', () => { updateEditBtn(); hideView(); });
  bar.addEventListener('click', (ev) => {
    if (view.hidden) return;
    const pdfTab = ev.target.closest('.tabitem:not(.wtab)');
    const plus = ev.target.closest('.tplus:not(.wnew)');
    if ((pdfTab && !ev.target.closest('.tclose')) || plus) hideView();
  }, true);
  api.onOpenPath(() => hideView());
  const pdfOpen = (p) => [S.doc, ...S.tabs.map((x) => x.doc)].some((d) => d && samePath(d.path, p));

  // ---- belge işlemleri -------------------------------------------------------------------------------------
  function newDoc() {
    let n = 1;
    while (W.tabs.some((t) => t.name === 'Belge ' + n + '.docx')) n++;
    addTab({ name: 'Belge ' + n + '.docx', html: '' });
  }
  async function openDocx(path) {
    if (path) {
      const ex = W.tabs.find((t) => samePath(t.source, path));
      if (ex) { showView(ex); return; }
    }
    const r = await ps.guarded(() => wapi.open(path), 'Word belgesi açılıyor...');
    if (!r) return;
    const ex = W.tabs.find((t) => samePath(t.source, r.path));
    if (ex) { showView(ex); return; }
    const t = addTab({ name: r.name, html: r.html, source: r.path });
    setHint('Word dosyası sadeleştirilerek açıldı (bazı biçimler, üstbilgi ve sayfa düzeni korunmayabilir). Kaydedince orijinal dosya değişmez, yeni dosya oluşur.');
    return t;
  }
  function suggestName(t, ext) {
    const stem = t.name.replace(/\.[^.]+$/, '');
    const dir = t.savePath ? t.savePath.replace(/[\\/][^\\/]*$/, '') : (t.source ? t.source.replace(/[\\/][^\\/]*$/, '') : null);
    const nm = (t.source && !t.savePath && ext === '.docx') ? stem + ' (düzenlendi)' + ext : stem + ext;
    return dir ? dir + '\\' + nm : nm;
  }
  async function saveDoc(t, as) {
    if (!t) return;
    flushSnap(t);
    const model = toModel(t);
    const r = await ps.guarded(() => wapi.save(model, { path: as ? null : t.savePath, suggest: suggestName(t, '.docx') }), 'Kaydediliyor...');
    if (!r) return;
    t.savePath = r.path;
    t.name = r.name;
    t.savedPacked = pack(t);
    t.dirty = false;
    renderWordTabs();
    wapi.setDirty(W.tabs.filter((x) => x.dirty).length).catch(() => {});
    setHint('');
    toast('Kaydedildi: ' + r.name);
  }
  async function exportPdf(t) {
    if (!t) return;
    flushSnap(t);
    const r = await ps.guarded(() => wapi.pdf(t.ed.innerHTML, { title: t.name.replace(/\.[^.]+$/, ''), suggest: suggestName(t, '.pdf') }), 'PDF hazırlanıyor...');
    if (!r) return;
    if (pdfOpen(r.path)) { toast('PDF kaydedildi: ' + baseName(r.path) + ' (bu dosya zaten açık, eski görüntü kalmış olabilir)'); return; }
    toast('PDF kaydedildi: ' + baseName(r.path));
    ps.openPath(r.path); // PDF görüntüleyicide aç
  }

  // ---- editör olayları -------------------------------------------------------------------------------------
  function normalize(t) {
    const ed = t.ed;
    ed.querySelectorAll('font[size="7"], span[style*="xxx-large"]').forEach((el) => {
      const sz = W.pendingSize || 11;
      if (el.tagName === 'FONT') {
        const sp = document.createElement('span');
        sp.style.fontSize = sz + 'pt';
        while (el.firstChild) sp.append(el.firstChild);
        el.replaceWith(sp);
      } else el.style.fontSize = sz + 'pt';
    });
    // Enter ile oluşan <div> satırları paragraf olsun (kaydedilen belgeyle aynı boşluk)
    for (const d of [...ed.querySelectorAll('div')]) {
      if ([...d.children].some((c) => /^(UL|OL|TABLE|BLOCKQUOTE|P|DIV|H[1-6])$/.test(c.tagName))) continue;
      const p = document.createElement('p');
      if (d.getAttribute('style')) p.setAttribute('style', d.getAttribute('style'));
      const sel = getSelection();
      const anchorIn = sel.rangeCount && d.contains(sel.anchorNode) ? [sel.anchorNode, sel.anchorOffset] : null;
      while (d.firstChild) p.append(d.firstChild);
      d.replaceWith(p);
      if (anchorIn && p.contains(anchorIn[0])) sel.collapse(anchorIn[0], anchorIn[1]);
    }
    // tarayıcı bazen liste/tabloyu <p> içine koyar (geçersiz); paragrafı açıp içindekileri yukarı al
    for (const bad of [...ed.querySelectorAll('p')]) {
      if ([...bad.children].some((c) => /^(UL|OL|TABLE|BLOCKQUOTE|P|H[1-6])$/.test(c.tagName))) {
        const kids = [...bad.childNodes].filter((n) => !(n.nodeType === 1 && n.tagName === 'BR' && bad.children.length > 1));
        bad.replaceWith(...kids);
      }
    }
    if (!ed.firstChild) ed.innerHTML = '<p><br></p>';
    if (ed.lastElementChild && ed.lastElementChild.tagName === 'TABLE') ed.append(h('p', {}, h('br')));
    if (ed.firstElementChild && ed.firstElementChild.tagName === 'TABLE') ed.prepend(h('p', {}, h('br')));
  }
  function afterEdit(t) { normalize(t); snap(t); updateToolbar(); updateCounts(); }
  function wire(t) {
    const ed = t.ed;
    ed.addEventListener('focus', () => {
      try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, true); } catch (e) { /* yoksay */ }
    });
    ed.addEventListener('input', () => {
      normalize(t);
      clearTimeout(t.snapTimer);
      t.snapTimer = setTimeout(() => snap(t), 400);
      if (!t.dirty) { t.dirty = true; renderWordTabs(); wapi.setDirty(W.tabs.filter((x) => x.dirty).length).catch(() => {}); }
      updateCounts();
    });
    ed.addEventListener('beforeinput', (ev) => {
      if (ev.inputType === 'insertParagraph') { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* yoksay */ } }
      if (ev.inputType === 'historyUndo') { ev.preventDefault(); undo(); }
      else if (ev.inputType === 'historyRedo') { ev.preventDefault(); redo(); }
    });
    ed.addEventListener('paste', (ev) => {
      const cd = ev.clipboardData;
      if (!cd) return;
      ev.preventDefault();
      const files = [...cd.files].filter((f) => /^image\//.test(f.type));
      if (files.length) { files.forEach((f) => insertImageFile(f)); return; }
      const html = cd.getData('text/html');
      flushSnap(t);
      if (html) document.execCommand('insertHTML', false, sanitize(html));
      else { const tx = cd.getData('text/plain'); if (tx) document.execCommand('insertText', false, tx); }
      afterEdit(t);
    });
    ed.addEventListener('click', (ev) => { if (ev.target.closest('a')) ev.preventDefault(); });
    // Editör içinde sürükle-bırak: resmi tutup başka yere çekince taşınır (tarayıcının kendi taşıması çalışsın);
    // dışarıdan resim dosyası bırakılırsa belgeye eklenir. Pencere düzeyindeki "dosya aç" işleyicisi araya girmesin.
    ed.addEventListener('dragover', (ev) => { ev.stopPropagation(); });
    ed.addEventListener('drop', (ev) => {
      ev.stopPropagation();
      const files = ev.dataTransfer ? [...ev.dataTransfer.files].filter((f) => /^image\//.test(f.type)) : [];
      if (files.length) {
        ev.preventDefault();
        // resmin üstüne bırakılırsa o resim seçilir ve yenisi tam onun ölçüsünde yerine geçer
        const r = ev.target && ev.target.tagName === 'IMG' && ed.contains(ev.target)
          ? (() => { const x = document.createRange(); x.selectNode(ev.target); return x; })()
          : (document.caretRangeFromPoint ? document.caretRangeFromPoint(ev.clientX, ev.clientY) : null);
        if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); W.sel = r.cloneRange(); }
        files.forEach((f) => insertImageFile(f));
      } else { setTimeout(() => afterEdit(t), 0); }
    });
  }
  document.addEventListener('selectionchange', () => {
    const t = W.active;
    if (!t || view.hidden) return;
    const s = getSelection();
    if (s.rangeCount && t.ed.contains(s.anchorNode)) {
      W.sel = s.getRangeAt(0).cloneRange();
      clearTimeout(W.selTimer);
      W.selTimer = setTimeout(updateToolbar, 60);
    }
  });
  function restoreSel(t) {
    t.ed.focus();
    if (W.sel && t.ed.contains(W.sel.startContainer)) {
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(W.sel);
    }
  }
  // komutu çalıştır: önce bekleyen değişikliği kaydet, sonra uygula, sonra yeni adım olarak kaydet
  function run(fn) {
    const t = W.active;
    if (!t) return;
    flushSnap(t);
    restoreSel(t);
    try { document.execCommand('styleWithCSS', false, true); fn(t); } catch (e) { toast(e.message || String(e), true); }
    afterEdit(t);
  }
  const cmd = (name, val) => run(() => document.execCommand(name, false, val));
  function applySize(pt) {
    if (!(pt > 0)) return;
    W.pendingSize = pt;
    run((t) => { document.execCommand('fontSize', false, '7'); normalize(t); });
  }

  // ---- tablo -----------------------------------------------------------------------------------------------------
  const cellOf = () => {
    const s = getSelection();
    const n = s.rangeCount ? s.anchorNode : null;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    return el && W.active && W.active.ed.contains(el) ? el.closest('td') : null;
  };
  function insertTable(rows, cols) {
    rows = Math.max(1, Math.min(30, rows | 0)); cols = Math.max(1, Math.min(10, cols | 0));
    const tr = '<tr>' + '<td><br></td>'.repeat(cols) + '</tr>';
    run((t) => {
      document.execCommand('insertHTML', false, '<table data-new="1"><tbody>' + tr.repeat(rows) + '</tbody></table><p><br></p>');
      const tb = t.ed.querySelector('table[data-new]');
      if (!tb) return;
      tb.removeAttribute('data-new');
      const r = document.createRange(); // imleç ilk hücreye
      r.selectNodeContents(tb.rows[0].cells[0]); r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
  }
  function tableOp(op) {
    const cell = cellOf();
    if (!cell) return;
    const row = cell.parentElement, table = cell.closest('table');
    const idx = cell.cellIndex;
    run(() => {
      if (op === 'rowAdd') {
        const nr = row.cloneNode(false);
        for (let i = 0; i < row.cells.length; i++) nr.append(h('td', {}, h('br')));
        row.after(nr);
      } else if (op === 'colAdd') {
        for (const r of table.rows) { const c = r.cells[Math.min(idx, r.cells.length - 1)]; if (c) c.after(h('td', {}, h('br'))); }
      } else if (op === 'rowDel') {
        if (table.rows.length <= 1) table.remove(); else row.remove();
      } else if (op === 'colDel') {
        if (row.cells.length <= 1) table.remove(); else for (const r of table.rows) { const c = r.cells[Math.min(idx, r.cells.length - 1)]; if (c) c.remove(); }
      } else if (op === 'tblDel') table.remove();
    });
  }
  function moveCell(cell, dir) {
    const all = [...cell.closest('table').querySelectorAll('td')];
    let i = all.indexOf(cell) + dir;
    if (i >= all.length) { tableOp('rowAdd'); const t2 = cell.closest('table'); const last = [...t2.querySelectorAll('td')]; i = all.length; if (!last[i]) return; }
    const target = [...cell.closest('table').querySelectorAll('td')][Math.max(0, i)];
    if (!target) return;
    const r = document.createRange();
    r.selectNodeContents(target); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function closeTblPop() { const p = $('#wtblpop'); if (p) p.remove(); }
  function tblPop(ev) {
    ev.stopPropagation();
    if ($('#wtblpop')) { closeTblPop(); return; }
    const r = ev.currentTarget.getBoundingClientRect();
    const rows = h('input', { type: 'number', min: 1, max: 30, value: 3 });
    const cols = h('input', { type: 'number', min: 1, max: 10, value: 3 });
    const go = () => { closeTblPop(); insertTable(+rows.value, +cols.value); };
    const pop = h('div', { class: 'tabmenu', id: 'wtblpop' },
      h('label', {}, 'Satır ', rows), h('label', {}, 'Sütun ', cols),
      h('button', { class: 'btn primary', onclick: go }, 'Tablo ekle'));
    document.body.append(pop);
    pop.style.left = Math.max(4, Math.min(r.left, innerWidth - pop.offsetWidth - 6)) + 'px';
    pop.style.top = r.bottom + 4 + 'px';
    rows.focus(); rows.select();
    pop.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); else if (e.key === 'Escape') closeTblPop(); });
  }

  // ---- resim -----------------------------------------------------------------------------------------------------
  function shrink(url) {
    return new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        if (im.naturalWidth <= 1600) { res(url); return; }
        const c = document.createElement('canvas');
        c.width = 1600; c.height = Math.round(im.naturalHeight * 1600 / im.naturalWidth);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        res(/^data:image\/png/.test(url) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9));
      };
      im.onerror = () => res(null);
      im.src = url;
    });
  }
  // seçili (tıklanmış) resim varsa döndürür
  function selectedImg(t) {
    const s = getSelection();
    const r = s.rangeCount && t.ed.contains(s.anchorNode) ? s.getRangeAt(0) : W.sel;
    if (!r || r.startContainer !== r.endContainer || r.endOffset - r.startOffset !== 1) return null;
    const n = r.startContainer.childNodes[r.startOffset];
    return n && n.tagName === 'IMG' && t.ed.contains(n) ? n : null;
  }
  function insertImageFile(file) {
    // seçili resim varsa yenisi tam onun ölçüsünde yerine geçer
    const old = W.active ? selectedImg(W.active) : null;
    const ob = old ? old.getBoundingClientRect() : null;
    const fr = new FileReader();
    fr.onload = async () => {
      const url = await shrink(String(fr.result));
      if (!url || !SAFE_IMG.test(url)) { toast('Bu resim eklenemedi.', true); return; }
      if (old && old.isConnected && ob && ob.width > 0) {
        run(() => {
          const im = document.createElement('img');
          im.src = url;
          im.setAttribute('width', Math.round(ob.width));
          im.style.width = Math.round(ob.width) + 'px'; im.style.height = Math.round(ob.height) + 'px';
          old.replaceWith(im);
        });
        return;
      }
      run(() => document.execCommand('insertImage', false, url));
    };
    fr.readAsDataURL(file);
  }

  // ---- araç çubuğu -----------------------------------------------------------------------------------------------
  function ensureView() {
    if (view.firstChild) return;
    const b = (label, title, fn, cls) => h('button', { class: 'btn ' + (cls || ''), title, onclick: fn }, label);
    const ib = (label, title, fn) => b(label, title, fn, 'icon');
    ctl.save = b('Kaydet', 'Kaydet (Ctrl+S)', () => saveDoc(W.active, false), 'primary');
    ctl.undo = ib('↶', 'Geri al (Ctrl+Z)', undo);
    ctl.redo = ib('↷', 'İleri al (Ctrl+Y)', redo);
    ctl.zoomLabel = b('100%', 'Yakınlaştırmayı sıfırla', () => setZoom(1), 'zoomlabel');
    ctl.tblTools = h('div', { class: 'group', hidden: true },
      b('+ Satır', 'Altına satır ekle', () => tableOp('rowAdd')), b('+ Sütun', 'Sağına sütun ekle', () => tableOp('colAdd')),
      b('− Satır', 'Satırı sil', () => tableOp('rowDel')), b('− Sütun', 'Sütunu sil', () => tableOp('colDel')),
      b('Tabloyu sil', 'Tabloyu tamamen sil', () => tableOp('tblDel')));
    const row1 = h('div', { class: 'wbar' },
      h('div', { class: 'group' },
        b('Yeni', 'Yeni boş belge (Ctrl+N)', newDoc), b('Aç', 'Word dosyası (.docx) aç (Ctrl+O)', () => openDocx(null)), ctl.save,
        b('Farklı kaydet', 'Farklı kaydet (Ctrl+Shift+S)', () => saveDoc(W.active, true)),
        b('PDF\'e aktar', 'Belgeyi PDF olarak kaydet ve aç', () => exportPdf(W.active))),
      h('div', { class: 'group' }, ctl.undo, ctl.redo),
      h('div', { class: 'group' }, b('Tablo ▾', 'Tablo ekle', tblPop), b('Resim', 'Resim ekle', () => ctl.file.click())),
      ctl.tblTools,
      h('div', { class: 'spacer' }),
      h('div', { class: 'group' },
        ib('−', 'Uzaklaş (Ctrl+-)', () => setZoom(W.zoom / 1.1)), ctl.zoomLabel, ib('+', 'Yakınlaş (Ctrl++)', () => setZoom(W.zoom * 1.1)),
        ib('☼', 'Tema', () => $('#btnTheme').click())));
    ctl.file = h('input', { type: 'file', accept: 'image/*', hidden: true, multiple: true });
    ctl.file.addEventListener('change', () => { [...ctl.file.files].forEach(insertImageFile); ctl.file.value = ''; });

    ctl.style = h('select', { title: 'Paragraf stili' },
      h('option', { value: 'p' }, 'Normal'), h('option', { value: 'h1' }, 'Başlık 1'), h('option', { value: 'h2' }, 'Başlık 2'), h('option', { value: 'h3' }, 'Başlık 3'));
    ctl.style.addEventListener('change', () => cmd('formatBlock', '<' + ctl.style.value + '>'));
    ctl.font = h('select', { title: 'Yazı tipi', class: 'wfont' });
    ctl.font.addEventListener('change', () => { if (ctl.font.value) cmd('fontName', ctl.font.value); });
    ctl.size = h('input', { type: 'text', class: 'wsize', list: 'wsizes', title: 'Yazı boyutu (pt)', value: '11', inputmode: 'decimal' });
    ctl.size.addEventListener('change', () => applySize(parseFloat(ctl.size.value.replace(',', '.'))));
    const sizes = h('datalist', { id: 'wsizes' }, SIZES.map((s) => h('option', { value: s })));
    const tg = (label, title, c, st) => { const x = b(label, title, () => cmd(c), 'icon'); x.dataset.state = st || c; return x; };
    ctl.fmt = [tg(h('b', {}, 'K'), 'Kalın (Ctrl+B)', 'bold'), tg(h('i', {}, 'İ'), 'İtalik (Ctrl+I)', 'italic'),
      tg(h('u', {}, 'A'), 'Altı çizili (Ctrl+U)', 'underline'), tg(h('s', {}, 'S'), 'Üstü çizili', 'strikeThrough')];
    ctl.color = h('input', { type: 'color', value: '#000000', title: 'Yazı rengi' });
    ctl.color.addEventListener('change', () => { cmd('foreColor', ctl.color.value); });
    ctl.hl = h('input', { type: 'color', value: '#ffff00', title: 'Vurgu rengi' });
    ctl.hl.addEventListener('change', () => { cmd('hiliteColor', ctl.hl.value); });
    ctl.align = [['justifyLeft', '⇤', 'Sola yasla'], ['justifyCenter', '↔', 'Ortala'], ['justifyRight', '⇥', 'Sağa yasla'], ['justifyFull', '≡', 'İki yana yasla']]
      .map(([c, l, t]) => { const x = b(l, t, () => cmd(c), 'icon'); x.dataset.state = c; return x; });
    ctl.lists = [['insertUnorderedList', '•', 'Madde işaretli liste'], ['insertOrderedList', '1.', 'Numaralı liste']]
      .map(([c, l, t]) => { const x = b(l, t, () => cmd(c), 'icon'); x.dataset.state = c; return x; });
    const row2 = h('div', { class: 'wbar wbar2' },
      ctl.style, ctl.font, ctl.size, sizes,
      h('div', { class: 'group' }, ctl.fmt, h('label', { class: 'wcol' }, 'A', ctl.color), h('label', { class: 'wcol hl' }, '■', ctl.hl),
        b('Tx', 'Biçimi temizle', () => cmd('removeFormat'), 'icon')),
      h('div', { class: 'seg' }, ctl.align), h('div', { class: 'group' }, ctl.lists));
    for (const r of [row1, row2]) r.addEventListener('mousedown', (ev) => { if (!ev.target.closest('select, input, label')) ev.preventDefault(); });
    sheets = h('div', { id: 'wsheets' });
    scroll = h('div', { id: 'wscroll' }, sheets);
    scroll.addEventListener('wheel', (ev) => { if (ev.ctrlKey) { ev.preventDefault(); setZoom(W.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
    count = h('span', {}); hint = h('span', { class: 'hint' });
    status = h('div', { id: 'wstatus' }, count, hint);
    view.append(row1, row2, ctl.file, scroll, status);
    view.addEventListener('keydown', (ev) => onKey(ev));
  }
  let fontsKey = '';
  function fillFonts() {
    const list = (S.fonts || []).slice();
    const key = list.length + ':' + (list[0] || '');
    if (key === fontsKey) return;
    fontsKey = key;
    ctl.font.innerHTML = '';
    ctl.font.append(h('option', { value: '' }, '(yazı tipi)'));
    const common = ['Calibri', 'Arial', 'Times New Roman', 'Cambria', 'Segoe UI', 'Verdana', 'Tahoma', 'Georgia', 'Courier New', 'Consolas'].filter((f) => list.includes(f));
    for (const f of common) ctl.font.append(h('option', { value: f, style: "font-family:'" + f + "'" }, f));
    if (common.length) ctl.font.append(h('option', { disabled: true }, '─────'));
    for (const f of list) ctl.font.append(h('option', { value: f, style: "font-family:'" + f + "'" }, f));
  }
  function updateToolbar() {
    const t = W.active;
    if (!t || view.hidden) return;
    const s = getSelection();
    const inside = s.rangeCount && t.ed.contains(s.anchorNode);
    ctl.undo.disabled = t.hi <= 0 && !t.snapTimer;
    ctl.redo.disabled = t.hi >= t.hist.length - 1;
    ctl.tblTools.hidden = !(inside && cellOf());
    if (!inside) return;
    const q = (c) => { try { return document.queryCommandState(c); } catch (e) { return false; } };
    for (const x of [...ctl.fmt, ...ctl.align, ...ctl.lists]) x.classList.toggle('active', q(x.dataset.state));
    let fb = '';
    try { fb = (document.queryCommandValue('formatBlock') || '').toLowerCase(); } catch (e) { /* yoksay */ }
    ctl.style.value = ['h1', 'h2', 'h3'].includes(fb) ? fb : 'p';
    const el = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    if (el) {
      const cs = getComputedStyle(el);
      const fam = (cs.fontFamily.split(',')[0] || '').replace(/["']/g, '').trim();
      const opt = [...ctl.font.options].find((o) => o.value.toLowerCase() === fam.toLowerCase());
      ctl.font.value = opt ? opt.value : '';
      if (document.activeElement !== ctl.size) ctl.size.value = String(Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2);
    }
  }
  function updateCounts() {
    const t = W.active;
    if (!t || !count) return;
    const tx = t.ed.innerText || '';
    const words = (tx.match(/\S+/g) || []).length;
    let s = 'Sözcük: ' + words + '  ·  Karakter: ' + tx.replace(/\n/g, '').length;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount && t.ed.contains(sel.anchorNode) && t.ed.contains(sel.focusNode)) {
      const sw = (sel.toString().match(/\S+/g) || []).length;
      if (sw) s += '  ·  Seçili: ' + sw + ' sözcük';
    }
    count.textContent = s;
  }
  document.addEventListener('selectionchange', () => { if (!view.hidden) updateCounts(); });
  function setHint(m) { if (hint) hint.textContent = m || ''; }
  function setZoom(z) {
    W.zoom = Math.max(0.5, Math.min(2.5, z));
    applyZoom();
  }
  function applyZoom() {
    if (!sheets) return;
    sheets.style.zoom = W.zoom;
    ctl.zoomLabel.textContent = Math.round(W.zoom * 100) + '%';
  }

  // ---- klavye (editör açıkken PDF kısayolları çalışmasın) ---------------------------------------------------------
  function onKey(ev) {
    if (view.hidden) return;
    const t = W.active;
    const ctrl = ev.ctrlKey || ev.metaKey;
    const k = ev.key.toLowerCase();
    let handled = true;
    if (ctrl && k === 's') { ev.preventDefault(); saveDoc(t, ev.shiftKey); }
    else if (ctrl && k === 'o') { ev.preventDefault(); openDocx(null); }
    else if (ctrl && k === 'n') { ev.preventDefault(); newDoc(); }
    else if (ctrl && k === 'w') { ev.preventDefault(); if (t) closeWordTab(t); }
    else if (ctrl && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); }
    else if (ctrl && k === 'y') { ev.preventDefault(); redo(); }
    else if (ctrl && (k === 'b' || k === 'i' || k === 'u')) { ev.preventDefault(); cmd({ b: 'bold', i: 'italic', u: 'underline' }[k]); }
    else if (ctrl && (k === '+' || k === '=')) { ev.preventDefault(); setZoom(W.zoom * 1.1); }
    else if (ctrl && k === '-') { ev.preventDefault(); setZoom(W.zoom / 1.1); }
    else if (ctrl && k === '0') { ev.preventDefault(); setZoom(1); }
    else if (ctrl && k === 'f') { /* PDF arama çubuğu açılmasın */ ev.preventDefault(); }
    else if (ev.key === 'Tab' && !ctrl && t && t.ed.contains(ev.target)) {
      ev.preventDefault();
      const cell = cellOf();
      const s = getSelection();
      const li = s.rangeCount && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('li');
      if (cell) moveCell(cell, ev.shiftKey ? -1 : 1);
      else if (li) cmd(ev.shiftKey ? 'outdent' : 'indent');
      else if (!ev.shiftKey) cmd('insertText', '    ');
    } else handled = false;
    // editörün içindeki her tuş ve işlenen kısayollar PDF kısayollarına (altta duran PDF) ulaşmasın
    if (handled || view.contains(ev.target) || ev.target === document.body) ev.stopPropagation();
  }
  // odak editörün dışındayken (ör. sekme çubuğuna tıklandıktan sonra) kısayollar yine editöre gitsin
  window.addEventListener('keydown', (ev) => { if (!view.hidden && !view.contains(ev.target)) onKey(ev); }, true);

  // ---- PDF görüntüleyicide .docx için "Word'de düzenle" düğmesi -----------------------------------------------------
  const editBtn = h('button', { id: 'btnWordEdit', class: 'btn', hidden: true, title: 'Bu Word belgesini yazı editöründe düzenle', onclick: () => { const d = S.doc; if (d && d.path) openDocx(d.path); } }, 'Word\'de düzenle');
  const saveAs = $('#btnSaveAs');
  if (saveAs) saveAs.after(editBtn);
  // diğer PDF'ler için: metni (başlık, kalın/italik, hizalama dahil) yazı editörüne aktar
  const fromPdfBtn = h('button', { id: 'btnWordFromPdf', class: 'btn', hidden: true, title: 'Bu PDF\'in metnini Word benzeri editöre aktar (.docx olarak kaydedilebilir)', onclick: fromPdf }, 'Word\'e aktar');
  editBtn.after(fromPdfBtn);
  async function fromPdf() {
    const d = S.doc;
    if (!d) return;
    fromPdfBtn.disabled = true;
    try {
      const r = await ps.guarded(() => api.word.fromPdf());
      if (!r || !r.html) { toast('Bu PDF\'te aktarılacak metin yok (taranmışsa önce OCR yapın).', true); return; }
      addTab({ name: (r.name || 'Belge') + '.docx', html: r.html });
      toast('Metin aktarıldı. Resimler ve tablo çizgileri aktarılmaz; Kaydet ile .docx olarak saklayabilirsiniz.');
    } catch (e) { toast(e.message || String(e), true); } finally { fromPdfBtn.disabled = false; }
  }
  function updateEditBtn() {
    const docx = !!(S.doc && /\.docx$/i.test(S.doc.path || ''));
    editBtn.hidden = !docx;
    fromPdfBtn.hidden = !S.doc || docx;
  }
  updateEditBtn();
  renderWordTabs();

  // PDF'ten gelen HTML'i ekrana açmadan .docx olarak yazar (Farklı kaydet > Word)
  async function exportDocx(html, filePath) {
    const el = h('div', { class: 'wdoc wpage', contenteditable: 'true', style: 'position:fixed;left:-99999px;top:0;width:794px' });
    el.innerHTML = sanitize(html || '') || '<p><br></p>';
    document.body.append(el);
    let model;
    try { model = { blocks: blocksOf(el, { ol: 0 }) }; } finally { el.remove(); }
    return wapi.save(model, { path: filePath });
  }

  window.__word = { W, sanitize, toModel, newDoc, openDocx, saveDoc, exportDocx };
})();
