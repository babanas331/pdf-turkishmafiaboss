(() => {
  const P = window.__ps;
  const { S, $, api, hooks } = P;
  const NS = 'http://www.w3.org/2000/svg';

  const ICONS = {
    select: '<path d="M5 3l11 7-5 1.5L8.5 17z" fill="currentColor"/>',
    highlight: '<path d="M4 17h6M12.5 3.5l4 4-7 7H5.5v-4z"/>',
    underline: '<path d="M6 3v7a4 4 0 008 0V3M4 17h12"/>',
    strike: '<path d="M13.5 6.5C13 4.5 11.5 4 10 4S7 5 7 6.5 8.5 9 10 9.5s3.5 1.2 3.5 3S11.8 16 10 16s-3.3-.8-3.8-2.8M3 10h14"/>',
    ink: '<path d="M4 16l1-4 8-8 3 3-8 8z"/>',
    fill: '<path d="M4 11l6-6 6 6-5 5a2 2 0 0 1-2.8 0z"/><path d="M16.5 13c1 1.6 1.5 2.4 1.5 3a1.5 1.5 0 0 1-3 0c0-.6.5-1.4 1.5-3z"/>',
    rect: '<rect x="4" y="5" width="12" height="10" rx="1"/>',
    ellipse: '<ellipse cx="10" cy="10" rx="7" ry="5"/>',
    arrow: '<path d="M4 16L15 5M9 5h6v6"/>',
    line: '<path d="M4 16L16 4"/>',
    erase: '<path d="M3.5 12.5l7-8.5 6 5-5.5 6.5h-4zM9 17h8M6 9.5l6 5"/>',
    note: '<path d="M4 4h12v9l-4 4H4zM12 17v-4h4"/>',
    text: '<path d="M5 5h10M10 5v11M8 16h4"/>',
    sig: '<path d="M3 13c3-8 4-9 4-5s1 5 3 2 2-2 3 0 2 1 4-1M3 17h14"/>',
  };
  const TOOLS = [
    ['select', 'Seç / taşı / sil'], ['highlight', 'Vurgula'], ['underline', 'Alt çizgi'], ['strike', 'Üstü çizili'], '|',
    ['ink', 'Kalem'], ['rect', 'Dikdörtgen'], ['ellipse', 'Elips'], ['arrow', 'Ok'], ['line', 'Çizgi'], ['erase', 'Silgi'], ['fill', 'Boya'], '|',
    ['note', 'Not ekle'], ['text', 'Metin ekle'], ['sig', 'İmza'],
  ];
  const HINTS = {
    select: 'Bir açıklamaya tıkla: sürükleyerek taşı, köşelerden boyutlandır, Delete ile sil',
    highlight: 'Vurgulamak istediğin metni sürükleyerek seç',
    underline: 'Altını çizmek istediğin metni sürükleyerek seç',
    strike: 'Üstünü çizmek istediğin metni sürükleyerek seç',
    ink: 'Sayfaya serbest çiz',
    rect: 'Sürükleyerek dikdörtgen çiz',
    ellipse: 'Sürükleyerek elips çiz',
    arrow: 'Sürükleyerek ok çiz (Shift: açıyı sabitle)',
    line: 'Sürükleyerek çizgi çiz (Shift: açıyı sabitle)',
    erase: 'Silmek istediğin kalem, şekil, çizgi veya vurgunun üstünde sürükle · Kalınlık = silgi boyutu · Fotoğraflar silinmez, silmek için "Resmi de sil" · Ctrl+Z geri alır',
    fill: 'Kapalı bir şeklin (üçgen, kare, daire...) içine tıkla: seçili renkle boyar · Ctrl+Z geri alır',
    note: 'Not bırakmak istediğin yere tıkla',
    text: 'Yazı eklemek istediğin yere tıkla · Ctrl+Enter: uygula · Esc: vazgeç',
    sig: 'İmzayı yerleştirmek için sayfaya tıkla',
  };
  const SWATCHES = ['#ffe45c', '#7ee081', '#ff9ecb', '#6ec1ff', '#ffb347', '#d93025', '#1a56db', '#111111'];
  const WIDTH_TOOLS = new Set(['ink', 'rect', 'ellipse', 'arrow', 'line', 'erase']);
  const MARKUP = { highlight: 'Highlight', underline: 'Underline', strike: 'StrikeOut' };

  const A = {
    tool: 'select',
    colors: { highlight: '#ffe45c', underline: '#d93025', strike: '#d93025', ink: '#1a56db', fill: '#f4b400', rect: '#d93025', ellipse: '#188038', arrow: '#d93025', line: '#d93025', note: '#f5c518', text: '#111111' },
    width: 2.5,
    erasePart: false, // silgi yalniz degdigi yeri silsin
    eraseImg: false, // silgi fotograflari da silsin (beyazla ort)
    textSize: 14,
    sel: null, // {page, idx}
    sig: null,
    ghost: null,
    textEl: null,
  };

  // ---- araç çubuğu ---------------------------------------------------------
  const svgIcon = (n) => `<svg viewBox="0 0 20 20">${ICONS[n]}</svg>`;
  function buildBar() {
    const host = $('#atools');
    for (const t of TOOLS) {
      if (t === '|') { const s = document.createElement('div'); s.className = 'tsep'; host.append(s); continue; }
      const b = document.createElement('button');
      b.className = 'tbtn'; b.dataset.t = t[0]; b.title = t[1]; b.innerHTML = svgIcon(t[0]);
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', (ev) => {
        if (t[0] === 'sig') { openSigMenu(b); ev.stopPropagation(); return; }
        setTool(t[0]);
      });
      host.append(b);
    }
    const sw = $('#swatches');
    for (const c of SWATCHES) {
      const b = document.createElement('button');
      b.className = 'sw'; b.style.background = c; b.dataset.c = c; b.title = c;
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', () => pickColor(c));
      sw.append(b);
    }
    $('#acolor').addEventListener('input', (ev) => pickColor(ev.target.value, true));
    $('#awidth').addEventListener('input', (ev) => { A.width = parseFloat(ev.target.value); });
    $('#atextsize').addEventListener('input', (ev) => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { A.textSize = v; if (A.textEl) A.textEl.style.fontSize = v * S.zoom + 'px'; }
    });
    const ei = document.createElement('button');
    ei.id = 'aEraseImg'; ei.className = 'btn'; ei.hidden = true; ei.textContent = 'Resmi de sil';
    ei.title = 'Açıkken silgi fotoğrafın üstünü de siler (beyaz boya gibi); kapalıyken fotoğraflara dokunmaz';
    ei.addEventListener('mousedown', (ev) => ev.preventDefault());
    ei.addEventListener('click', () => { A.eraseImg = !A.eraseImg; if (A.eraseImg) { A.erasePart = false; const e2 = $('#aErasePart'); if (e2) e2.classList.remove('active'); } ei.classList.toggle('active', A.eraseImg); });
    const ep = document.createElement('button');
    ep.id = 'aErasePart'; ep.className = 'btn'; ep.hidden = true; ep.textContent = 'Parça sil';
    ep.title = 'Açıkken silgi çizgiyi bütün silmez, yalnız değdiği küçük kısmı siler';
    ep.addEventListener('mousedown', (ev) => ev.preventDefault());
    ep.addEventListener('click', () => { A.erasePart = !A.erasePart; if (A.erasePart) { A.eraseImg = false; ei.classList.remove('active'); } ep.classList.toggle('active', A.erasePart); });
    $('#wlabel').after(ei, ep);
    const swapBtn = document.createElement('button');
    swapBtn.id = 'aSwap'; swapBtn.className = 'btn'; swapBtn.textContent = 'Resmi değiştir'; swapBtn.disabled = true;
    swapBtn.title = 'Seçili fotoğrafın yerine başka bir fotoğraf koy: tam aynı yer ve ölçüde gelir';
    const pick = document.createElement('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true;
    swapBtn.addEventListener('click', () => pick.click());
    pick.addEventListener('change', () => { const f = pick.files && pick.files[0]; pick.value = ''; if (f) placeImage(f).catch((e) => P.toast(e.message, true)); });
    $('#aDel').before(swapBtn, pick);
    $('#aDel').onclick = deleteSelected;
    $('#aEdit').onclick = () => { const a = selectedAnnot(); if (a) editNote(A.sel.page, a); };
    document.addEventListener('click', () => { $('#sigmenu').hidden = true; });
  }

  function setTool(t) {
    commitText();
    A.tool = t;
    document.querySelectorAll('#atools .tbtn').forEach((b) => b.classList.toggle('active', b.dataset.t === t));
    syncClass();
    $('#wlabel').hidden = !WIDTH_TOOLS.has(t);
    const eiBtn = $('#aEraseImg'); if (eiBtn) eiBtn.hidden = t !== 'erase';
    const epBtn = $('#aErasePart'); if (epBtn) epBtn.hidden = t !== 'erase';
    $('#tlabel').hidden = t !== 'text';
    $('#ahint').textContent = HINTS[t] || '';
    if (t !== 'select') { A.sel = null; clearAllBoxes(); }
    if (t !== 'sig') removeGhost();
    syncSwatches();
    updateSelUi();
    if (t === 'select') for (let i = 0; i < S.pages.length; i++) drawBoxes(i);
  }
  function syncClass() {
    const h = $('#pages');
    if (!h) return;
    h.className = h.className.replace(/\batool-\S+/g, '').trim();
    if (S.tool === 'annot') h.classList.add('atool-' + A.tool);
  }

  // ---- renk -------------------------------------------------------------------
  function currentColor() {
    if (A.tool === 'select') { const a = selectedAnnot(); return a ? a.color : null; }
    return A.colors[A.tool];
  }
  function syncSwatches() {
    const c = (currentColor() || '').toLowerCase();
    document.querySelectorAll('#swatches .sw').forEach((b) => b.classList.toggle('active', b.dataset.c === c));
    if (/^#[0-9a-f]{6}$/.test(c)) $('#acolor').value = c;
  }
  async function pickColor(c) {
    if (A.tool === 'select') {
      const a = selectedAnnot(); if (!a) return;
      await P.guarded(async () => { const info = await api.annot.color(A.sel.page, a.idx, c); await P.afterMutation(A.sel.page, info); });
      return;
    }
    A.colors[A.tool] = c;
    if (A.textEl && A.tool === 'text') A.textEl.style.color = c;
    syncSwatches();
  }

  // ---- sayfa katmanı -------------------------------------------------------------
  function layer(i) {
    const p = S.pages[i]; if (!p) return null;
    let l = p.el.querySelector(':scope > .alayer');
    if (!l) {
      l = document.createElement('div'); l.className = 'alayer';
      const svg = document.createElementNS(NS, 'svg'); l.append(svg);
      p.el.append(l);
    }
    return l;
  }
  const svgOf = (i) => layer(i).querySelector('svg');
  function clearBoxes(i) { const l = layer(i); if (l) l.querySelectorAll('.abox').forEach((x) => x.remove()); }
  function clearAllBoxes() { for (let i = 0; i < S.pages.length; i++) clearBoxes(i); }
  function ptOf(ev, pe) { const r = pe.getBoundingClientRect(); return [(ev.clientX - r.left) / S.zoom, (ev.clientY - r.top) / S.zoom]; }
  // Noktalar arasi orta noktalardan gecen yumusak egri (kalem ve beyaz silgi icin)
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function smoothPts(pts) {
    if (pts.length < 3) return pts.slice();
    const out = [pts[0]];
    let s0 = pts[0];
    for (let k = 1; k < pts.length; k++) {
      const c = pts[k];
      const e = k === pts.length - 1 ? c : mid(c, pts[k + 1]);
      const n = Math.max(2, Math.min(12, Math.ceil((Math.hypot(c[0] - s0[0], c[1] - s0[1]) + Math.hypot(e[0] - c[0], e[1] - c[1])) / 2)));
      for (let j = 1; j <= n; j++) {
        const t = j / n, u = 1 - t;
        out.push([u * u * s0[0] + 2 * u * t * c[0] + t * t * e[0], u * u * s0[1] + 2 * u * t * c[1] + t * t * e[1]]);
      }
      s0 = e;
    }
    return out;
  }
  // yumusak yolu artimli uretir: d = M p0 L m01 Q p1 m12 ...
  function pathAdd(st, p, k) {
    const n = st.pts.length; // p zaten eklendi
    const f = (a) => `${(a[0] * k).toFixed(1)} ${(a[1] * k).toFixed(1)}`;
    if (n === 1) st.d = 'M' + f(p);
    else if (n === 2) st.d += ' L' + f(mid(st.pts[0], p));
    else st.d += ' Q' + f(st.pts[n - 2]) + ' ' + f(mid(st.pts[n - 2], p));
    return st.d + ' L' + f(p);
  }
  function mk(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
  const z = () => S.zoom;

  // ---- seç / taşı / boyutlandır ------------------------------------------------------
  function selectedAnnot() {
    if (!A.sel) return null;
    const p = S.pages[A.sel.page];
    return p && p.annots ? p.annots.find((a) => a.idx === A.sel.idx) || null : null;
  }
  function updateSelUi() {
    const a = selectedAnnot();
    $('#aDel').disabled = !a;
    const sw = $('#aSwap'); if (sw) sw.disabled = !(a && a.type === 'Stamp');
    $('#aEdit').disabled = !(a && a.type === 'Text');
    document.querySelectorAll('.abox').forEach((d) => {
      const on = A.sel && +d.dataset.page === A.sel.page && +d.dataset.idx === A.sel.idx;
      d.classList.toggle('sel', !!on);
      d.querySelectorAll('.h').forEach((h) => { h.hidden = !on; });
    });
    syncSwatches();
  }

  async function drawBoxes(i) {
    const p = S.pages[i];
    if (!p || !p.rendered || S.tool !== 'annot' || A.tool !== 'select') return;
    const my = (p._ab = (p._ab || 0) + 1);
    let list;
    try { list = await api.annot.list(i); } catch (e) { return; }
    if (my !== p._ab || A.dragging) return; // daha yeni bir çağrı var ya da sürükleme sürüyor
    if (S.tool !== 'annot' || A.tool !== 'select' || !S.pages[i] || !S.pages[i].rendered) return;
    p.annots = list;
    const l = layer(i);
    clearBoxes(i);
    if (A.sel && A.sel.page === i && !list.some((a) => a.idx === A.sel.idx)) A.sel = null;
    const k = z();
    for (const a of list) {
      const d = document.createElement('div');
      d.className = 'abox'; d.dataset.page = i; d.dataset.idx = a.idx;
      d.style.left = a.rect[0] * k + 'px'; d.style.top = a.rect[1] * k + 'px';
      d.style.width = Math.max(8, (a.rect[2] - a.rect[0]) * k) + 'px'; d.style.height = Math.max(8, (a.rect[3] - a.rect[1]) * k) + 'px';
      d.title = a.contents || ({ Text: 'Not', Stamp: 'İmza', Highlight: 'Vurgu', Underline: 'Alt çizgi', StrikeOut: 'Üstü çizili', Ink: 'Kalem', Square: 'Dikdörtgen', Circle: 'Elips', Line: 'Çizgi' }[a.type] || a.type);
      if (a.resizable) for (const c of ['nw', 'ne', 'sw', 'se']) { const h = document.createElement('div'); h.className = 'h ' + c; h.dataset.h = c; h.hidden = true; d.append(h); }
      d.addEventListener('pointerdown', (ev) => boxDown(ev, i, a, d));
      d.addEventListener('dblclick', () => { if (a.type === 'Text') editNote(i, a); });
      l.append(d);
    }
    updateSelUi();
  }

  function boxDown(ev, i, a, d) {
    if (ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    A.sel = { page: i, idx: a.idx };
    updateSelUi();
    const handle = ev.target.dataset && ev.target.dataset.h;
    const sx = ev.clientX, sy = ev.clientY;
    const r0 = [parseFloat(d.style.left), parseFloat(d.style.top), parseFloat(d.style.width), parseFloat(d.style.height)];
    const ratio = r0[2] / r0[3];
    d.setPointerCapture(ev.pointerId);
    A.dragging = true;
    let moved = false;
    let rect = null;
    const move = (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      if (!handle) { d.style.transform = `translate(${dx}px,${dy}px)`; return; }
      let [x, y, w, h] = r0;
      let nx = x, ny = y, nw = w, nh = h;
      if (handle.includes('e')) nw = Math.max(10, w + dx);
      if (handle.includes('s')) nh = Math.max(10, h + dy);
      if (handle.includes('w')) { nw = Math.max(10, w - dx); nx = x + (w - nw); }
      if (handle.includes('n')) { nh = Math.max(10, h - dy); ny = y + (h - nh); }
      if (a.type === 'Stamp' || e.shiftKey) {
        // oran korunur
        nh = nw / ratio;
        if (handle.includes('n')) ny = y + (h - nh);
      }
      d.style.left = nx + 'px'; d.style.top = ny + 'px'; d.style.width = nw + 'px'; d.style.height = nh + 'px';
      rect = [nx, ny, nw, nh];
    };
    const up = async (e) => {
      d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up);
      A.dragging = false;
      if (!moved) return;
      const k = z();
      await P.guarded(async () => {
        let info;
        if (!handle) {
          const sz = S.doc.sizes[i];
          const cl = (v, lo, hi) => Math.max(Math.min(v, hi), lo);
          const dx = cl((e.clientX - sx) / k, -a.rect[0], sz.width - a.rect[2]);
          const dy = cl((e.clientY - sy) / k, -a.rect[1], sz.height - a.rect[3]);
          info = await api.annot.move(i, a.idx, dx, dy);
        } else if (rect) {
          info = await api.annot.resize(i, a.idx, [rect[0] / k, rect[1] / k, (rect[0] + rect[2]) / k, (rect[1] + rect[3]) / k]);
        }
        if (info) await P.afterMutation(i, info);
      });
    };
    d.addEventListener('pointermove', move); d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
  }

  async function deleteSelected() {
    const a = selectedAnnot(); if (!a) return;
    const page = A.sel.page;
    A.sel = null;
    await P.guarded(async () => { const info = await api.annot.remove(page, a.idx); await P.afterMutation(page, info); });
  }

  // ---- not açılır penceresi --------------------------------------------------------------
  function popup(x, y, title, initial, onOk) {
    document.querySelectorAll('.notepop').forEach((n) => n.remove());
    const d = document.createElement('div'); d.className = 'notepop';
    d.style.left = Math.min(x, window.innerWidth - 300) + 'px'; d.style.top = Math.min(y, window.innerHeight - 180) + 'px';
    d.innerHTML = `<div class="muted" style="margin-bottom:6px">${title}</div><textarea spellcheck="false"></textarea><div class="row"><button class="btn c">Vazgeç</button><button class="btn primary ok">Tamam</button></div>`;
    document.body.append(d);
    const ta = d.querySelector('textarea'); ta.value = initial || ''; ta.focus(); ta.select();
    const close = () => d.remove();
    d.querySelector('.c').onclick = close;
    const ok = () => { const t = ta.value; close(); if (t.trim()) onOk(t); };
    d.querySelector('.ok').onclick = ok;
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') close();
      else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); ok(); }
    });
  }
  function editNote(i, a) {
    const el = layer(i).querySelector(`.abox[data-idx="${a.idx}"]`);
    const r = el ? el.getBoundingClientRect() : { left: 200, top: 200, height: 0 };
    popup(r.left, r.top + (r.height || 0) + 6, 'Notu düzenle', a.contents, (t) => P.guarded(async () => {
      const info = await api.annot.contents(i, a.idx, t); await P.afterMutation(i, info);
    }));
  }

  // ---- serbest metin kutusu -------------------------------------------------------------------
  function openText(i, pe, start, edit) {
    commitText();
    const ta = document.createElement('textarea');
    ta.className = 'atext'; ta.spellcheck = false; ta.rows = 1;
    const k = z();
    const tsz = edit ? edit.size : A.textSize;
    ta.style.left = start[0] * k + 'px'; ta.style.top = start[1] * k + 'px';
    ta.style.fontSize = tsz * k + 'px'; ta.style.lineHeight = tsz * 1.2 * k + 'px';
    ta.style.color = edit ? edit.color : A.colors.text; ta.style.width = '140px'; ta.style.height = tsz * 1.2 * k + 'px';
    if (edit) { ta.value = edit.text; ta._edit = edit; ta.style.outline = 'none'; ta.style.background = P.pageBg(i, edit.bbox); ta.style.width = Math.max(100, edit.width * k + 8) + 'px'; ta.style.height = (edit.bbox[3] - edit.bbox[1] + 2) * k + 'px'; ta.style.lineHeight = (edit.bbox[3] - edit.bbox[1] + 2) * k + 'px'; }
    layer(i).append(ta);
    ta.style.pointerEvents = 'auto';
    A.textEl = ta; ta._page = i; ta._start = start;
    const fit = () => {
      const lines = ta.value.split('\n');
      ta.style.height = Math.max(1, lines.length) * A.textSize * 1.2 * z() + 'px';
      const longest = Math.max(...lines.map((s) => s.length), 6);
      ta.style.width = Math.max(100, longest * A.textSize * 0.62 * z() + 16) + 'px';
    };
    ta.addEventListener('input', fit);
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ta.remove(); A.textEl = null; }
      else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); commitText(); }
    });
    ta.addEventListener('blur', () => setTimeout(() => {
      if (A.textEl === ta && !(document.activeElement && document.activeElement.closest('#annobar'))) commitText();
    }, 150));
    ta.focus();
    if (edit) ta.select();
  }
  // Metin ekle aracıyla eklenmiş (veya sayfadaki) bir yazıya çift tıklayınca o yazı düzenlenir
  document.addEventListener('dblclick', (ev) => {
    if (S.tool !== 'annot' || A.tool !== 'text' || !S.doc) return;
    const pe = ev.target.closest && ev.target.closest('.page'); if (!pe) return;
    const i = +pe.dataset.i, p = ptOf(ev, pe);
    if (A.textEl && A.textEl.value.trim()) return;
    api.lines(i).then((ls) => {
      const hit = (ls || []).find((l) => l.horizontal && p[0] >= l.bbox[0] - 1 && p[0] <= l.bbox[2] + 1 && p[1] >= l.bbox[1] - 1 && p[1] <= l.bbox[3] + 1);
      if (!hit) return;
      if (A.textEl) { A.textEl.remove(); A.textEl = null; }
      openText(i, pe, [hit.bbox[0], hit.bbox[1]], hit);
    }).catch((e) => console.error("dblclick edit:", e && e.message));
  });
  async function commitText() {
    const ta = A.textEl; if (!ta) return;
    A.textEl = null;
    const text = ta.value; const i = ta._page; const start = ta._start; const ed = ta._edit;
    ta.remove();
    if (ed) {
      if (text === ed.text) return;
      if (!text.trim() && !confirm('Metin boş bırakıldı; bu yazı silinsin mi?')) return;
      await P.guarded(async () => {
        const info = await api.edit(i, [{ lineId: ed.id, text, bold: ed.bold, italic: ed.italic, size: ed.size, color: ed.color, align: 'left', underline: false }]);
        await P.afterMutation(i, info);
      });
      return;
    }
    if (!text.trim()) return;
    await P.guarded(async () => {
      const info = await api.annot.text(i, { x: start[0], y: start[1], text, size: A.textSize, color: A.colors.text, family: 'Arial' });
      await P.afterMutation(i, info);
    });
  }

  // ---- çizim işleyicileri -----------------------------------------------------------------------
  function onDown(ev) {
    if (S.tool !== 'annot' || ev.button !== 0) return;
    if (ev.target.closest('.notepop, .atext')) return;
    const pe = ev.target.closest('.page'); if (!pe) return;
    if (A.tool === 'select') {
      if (!ev.target.closest('.abox')) { A.sel = null; updateSelUi(); }
      return;
    }
    const i = +pe.dataset.i;
    const start = ptOf(ev, pe);
    ev.preventDefault();
    const tool = A.tool;
    if (tool === 'note') {
      popup(ev.clientX + 8, ev.clientY + 8, 'Not metni', '', (t) => P.guarded(async () => {
        const info = await api.annot.note(i, start[0], start[1], t, A.colors.note); await P.afterMutation(i, info);
      }));
      return;
    }
    if (tool === 'text') { openText(i, pe, start); return; }
    if (tool === 'sig') { placeSig(i, start); return; }
    if (tool === 'fill') { fillAt(i, pe, ev).catch((e) => P.toast(e.message, true)); return; }
    if (tool === 'erase') { if (A.eraseImg) startWipe(ev, pe, i, start); else if (A.erasePart) startPart(ev, pe, i, start); else startErase(ev, pe, i, start); return; }

    pe.setPointerCapture(ev.pointerId);
    const color = A.colors[tool];
    const svg = svgOf(i);
    svg.replaceChildren();
    const st = { start, last: start, pts: [start], quads: [], pending: false, again: false, d: '' };
    if (tool === 'ink') pathAdd(st, start, z());
    let shape = null;
    if (tool === 'ink') { shape = mk('path', { fill: 'none', stroke: color, 'stroke-width': A.width * z(), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: `M${(start[0] * z()).toFixed(1)} ${(start[1] * z()).toFixed(1)} l0.01 0` }); }
    else if (tool === 'rect') shape = mk('rect', { fill: 'none', stroke: color, 'stroke-width': A.width * z() });
    else if (tool === 'ellipse') shape = mk('ellipse', { fill: 'none', stroke: color, 'stroke-width': A.width * z() });
    else if (tool === 'arrow' || tool === 'line') shape = mk('line', { stroke: color, 'stroke-width': A.width * z(), 'stroke-linecap': 'round' });
    if (shape) svg.append(shape);
    const k = z();

    const requestQuads = async () => {
      if (st.pending) { st.again = true; return; }
      st.pending = true;
      try {
        do {
          st.again = false;
          st.quads = await api.annot.quads(i, st.start, st.last);
          drawQuads(svg, st.quads, tool, color);
        } while (st.again);
      } catch (e) { /* yoksay */ }
      st.pending = false;
    };
    const lineEnd = (e) => {
      let q = ptOf(e, pe);
      if (e.shiftKey) {
        const dx = q[0] - st.start[0], dy = q[1] - st.start[1];
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        q = [st.start[0] + len * Math.cos(ang), st.start[1] + len * Math.sin(ang)];
      }
      return q;
    };
    const move = (e) => {
      const q = ptOf(e, pe);
      st.last = q;
      if (MARKUP[tool]) requestQuads();
      else if (tool === 'ink') {
        const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
        let dd = null;
        for (const ce of (evs.length ? evs : [e])) {
          const c = ptOf(ce, pe);
          const l = st.pts[st.pts.length - 1];
          if (Math.hypot(c[0] - l[0], c[1] - l[1]) > 0.5) { st.pts.push(c); dd = pathAdd(st, c, k); }
        }
        if (dd) shape.setAttribute('d', dd);
      } else if (tool === 'rect') {
        const x = Math.min(st.start[0], q[0]) * k, y = Math.min(st.start[1], q[1]) * k;
        shape.setAttribute('x', x); shape.setAttribute('y', y);
        shape.setAttribute('width', Math.abs(q[0] - st.start[0]) * k); shape.setAttribute('height', Math.abs(q[1] - st.start[1]) * k);
      } else if (tool === 'ellipse') {
        shape.setAttribute('cx', ((st.start[0] + q[0]) / 2) * k); shape.setAttribute('cy', ((st.start[1] + q[1]) / 2) * k);
        shape.setAttribute('rx', (Math.abs(q[0] - st.start[0]) / 2) * k); shape.setAttribute('ry', (Math.abs(q[1] - st.start[1]) / 2) * k);
      } else {
        const e2 = lineEnd(e);
        st.last = e2;
        shape.setAttribute('x1', st.start[0] * k); shape.setAttribute('y1', st.start[1] * k);
        shape.setAttribute('x2', e2[0] * k); shape.setAttribute('y2', e2[1] * k);
      }
    };
    const cleanup = () => {
      pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel);
      svg.replaceChildren();
    };
    const cancel = () => cleanup();
    const up = async (e) => {
      const q = ['arrow', 'line'].includes(tool) ? lineEnd(e) : ptOf(e, pe);
      st.last = q;
      pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel);
      try {
        let info = null;
        if (MARKUP[tool]) {
          const quads = await api.annot.quads(i, st.start, q);
          if (quads.length) info = await api.annot.markup(i, MARKUP[tool], quads, color, null);
        } else if (tool === 'ink') {
          if (st.pts.length > 1) info = await api.annot.ink(i, [smoothPts(st.pts)], color, A.width);
          else info = await api.annot.ink(i, [[st.start, [st.start[0] + 0.1, st.start[1]]]], color, A.width);
        } else if (tool === 'rect' || tool === 'ellipse') {
          const w = Math.abs(q[0] - st.start[0]), h = Math.abs(q[1] - st.start[1]);
          if (w >= 3 && h >= 3) info = await api.annot.shape(i, { type: tool === 'rect' ? 'Square' : 'Circle', rect: [Math.min(st.start[0], q[0]), Math.min(st.start[1], q[1]), Math.max(st.start[0], q[0]), Math.max(st.start[1], q[1])], color, width: A.width });
        } else if (Math.hypot(q[0] - st.start[0], q[1] - st.start[1]) >= 4) {
          info = await api.annot.shape(i, { type: 'Line', a: st.start, b: q, color, width: A.width, arrow: tool === 'arrow' });
        }
        svg.replaceChildren();
        if (info) await P.afterMutation(i, info.docInfo || info);
      } catch (err) { P.toast(err.message, true); svg.replaceChildren(); }
    };
    pe.addEventListener('pointermove', move); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', cancel);
  }

  // ---- boya kovası: tıklanan kapalı bölgeyi seçili renkle doldurur (sayfanın göründüğü haline bakar) ------------------
  async function fillAt(i, pe, ev) {
    const img = S.pages[i] && S.pages[i].img;
    if (!img || !img.naturalWidth) return;
    const W = img.naturalWidth, H = img.naturalHeight;
    const rc = pe.getBoundingClientRect();
    const px = Math.floor((ev.clientX - rc.left) / rc.width * W), py = Math.floor((ev.clientY - rc.top) / rc.height * H);
    if (px < 0 || py < 0 || px >= W || py >= H) return;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    const o0 = (py * W + px) * 4;
    const c0 = [d[o0], d[o0 + 1], d[o0 + 2]];
    const near = (o) => Math.abs(d[o] - c0[0]) + Math.abs(d[o + 1] - c0[1]) + Math.abs(d[o + 2] - c0[2]) <= 70;
    const mask = new Uint8Array(W * H);
    const stack = [px, py];
    let x0 = px, x1 = px, y0 = py, y1 = py;
    while (stack.length) {
      const y = stack.pop(), x = stack.pop();
      if (mask[y * W + x] || !near((y * W + x) * 4)) continue;
      let l = x, r = x;
      while (l > 0 && !mask[y * W + l - 1] && near((y * W + l - 1) * 4)) l--;
      while (r < W - 1 && !mask[y * W + r + 1] && near((y * W + r + 1) * 4)) r++;
      for (let xx = l; xx <= r; xx++) {
        mask[y * W + xx] = 1;
        if (y > 0 && !mask[(y - 1) * W + xx] && near(((y - 1) * W + xx) * 4)) stack.push(xx, y - 1);
        if (y < H - 1 && !mask[(y + 1) * W + xx] && near(((y + 1) * W + xx) * 4)) stack.push(xx, y + 1);
      }
      if (l < x0) x0 = l; if (r > x1) x1 = r; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // çizgi kenarındaki yumuşatma payı: bölgeyi 1 piksel genişlet
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const col = A.colors.fill || '#f4b400';
    const rgb = [parseInt(col.slice(1, 3), 16), parseInt(col.slice(3, 5), 16), parseInt(col.slice(5, 7), 16)];
    const out = new ImageData(bw, bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const gx = x + x0, gy = y + y0, k = gy * W + gx;
      if (mask[k] || (gx > 0 && mask[k - 1]) || (gx < W - 1 && mask[k + 1]) || (gy > 0 && mask[k - W]) || (gy < H - 1 && mask[k + W])) {
        const o = (y * bw + x) * 4; out.data[o] = rgb[0]; out.data[o + 1] = rgb[1]; out.data[o + 2] = rgb[2]; out.data[o + 3] = 255;
      }
    }
    const oc = document.createElement('canvas'); oc.width = bw; oc.height = bh;
    oc.getContext('2d').putImageData(out, 0, 0);
    const blob = await new Promise((res) => oc.toBlob(res, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const sz = S.doc.sizes[i];
    const sx = sz.width / W, sy = sz.height / H;
    await P.guarded(async () => {
      const info = await api.annot.stamp(i, [x0 * sx, y0 * sy, (x1 + 1) * sx, (y1 + 1) * sy], bytes);
      await P.afterMutation(i, info);
    });
  }

  // ---- resim silgisi: sürüklenen yola sayfa rengi (beyaz) boya çeker; fotoğrafın üstünü de örter ---------------
  function startWipe(ev, pe, i, start) {
    pe.setPointerCapture(ev.pointerId);
    const k = z();
    const r = Math.max(4, A.width * 2.5);
    const svg = svgOf(i);
    svg.replaceChildren();
    const st = { pts: [start], d: '' };
    const path = mk('path', { fill: 'none', stroke: '#fff', 'stroke-width': r * 2 * k, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: `M${(start[0] * k).toFixed(1)} ${(start[1] * k).toFixed(1)} l0.01 0` });
    const ring = mk('circle', { r: r * k, fill: 'none', stroke: '#7d86ff', 'stroke-width': 1.5, cx: start[0] * k, cy: start[1] * k });
    svg.append(path, ring);
    pathAdd(st, start, k);
    const move = (e) => {
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      let dd = null;
      for (const ce of (evs.length ? evs : [e])) {
        const c = ptOf(ce, pe);
        const l = st.pts[st.pts.length - 1];
        if (Math.hypot(c[0] - l[0], c[1] - l[1]) > 0.5) { st.pts.push(c); dd = pathAdd(st, c, k); }
      }
      const q = ptOf(e, pe); ring.setAttribute('cx', q[0] * k); ring.setAttribute('cy', q[1] * k);
      if (dd) path.setAttribute('d', dd);
    };
    const off = () => { pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel); };
    const cancel = () => { off(); svg.replaceChildren(); };
    const up = async () => {
      off();
      try {
        const pts = st.pts.length > 1 ? smoothPts(st.pts) : [start, [start[0] + 0.1, start[1]]];
        await P.guarded(async () => { const info = await api.annot.ink(i, [pts], '#ffffff', r * 2); if (info) await P.afterMutation(i, info); });
      } catch (err) { P.toast(err.message, true); }
      svg.replaceChildren();
    };
    pe.addEventListener('pointermove', move); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', cancel);
  }

  // ---- parça silgi: sürüklenen yoldaki çizgi/şekil kısımlarını keser ---------------------------------------------
  function startPart(ev, pe, i, start) {
    pe.setPointerCapture(ev.pointerId);
    const k = z();
    const r = Math.max(2, A.width * 1.5);
    const svg = svgOf(i);
    svg.replaceChildren();
    const pts = [start];
    const trail = mk('polyline', { fill: 'none', stroke: 'rgba(125,134,255,.35)', 'stroke-width': r * 2 * k, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', points: `${start[0] * k},${start[1] * k}` });
    const ring = mk('circle', { r: r * k, fill: 'none', stroke: '#7d86ff', 'stroke-width': 1.5, cx: start[0] * k, cy: start[1] * k });
    svg.append(trail, ring);
    const move = (e) => {
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      for (const ce of (evs.length ? evs : [e])) {
        const c = ptOf(ce, pe), l = pts[pts.length - 1];
        if (Math.hypot(c[0] - l[0], c[1] - l[1]) > Math.max(0.8, r / 4)) { pts.push(c); trail.setAttribute('points', trail.getAttribute('points') + ` ${c[0] * k},${c[1] * k}`); }
      }
      const q = ptOf(e, pe); ring.setAttribute('cx', q[0] * k); ring.setAttribute('cy', q[1] * k);
    };
    const off = () => { pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel); };
    const cancel = () => { off(); svg.replaceChildren(); };
    const up = async (e) => {
      off();
      const q = ptOf(e, pe);
      if (Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1]) > 0.3) pts.push(q);
      try { await P.guarded(async () => { const info = await api.annot.erasePart(i, pts, r); if (info) await P.afterMutation(i, info); }); } catch (err) { P.toast(err.message, true); }
      svg.replaceChildren();
    };
    pe.addEventListener('pointermove', move); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', cancel);
  }

  // ---- silgi: sürüklerken değdiği çizim/şekil/vurgular işaretlenir, bırakınca tek işlemle silinir -------------
  function startErase(ev, pe, i, start) {
    pe.setPointerCapture(ev.pointerId);
    const k = z();
    const r = Math.max(4, A.width * 2.5); // sayfa birimi (pt)
    const svg = svgOf(i);
    svg.replaceChildren();
    const ring = mk('circle', { r: r * k, fill: 'rgba(125,134,255,.15)', stroke: '#7d86ff', 'stroke-width': 1.5, cx: start[0] * k, cy: start[1] * k });
    const marks = mk('g', {});
    svg.append(marks, ring);
    const pts = [start];
    const seen = new Set();
    let sent = 0, pending = false, again = false;
    const mark = (h) => {
      if (seen.has(h.idx)) return;
      seen.add(h.idx);
      marks.append(mk('rect', { x: h.rect[0] * k - 2, y: h.rect[1] * k - 2, width: (h.rect[2] - h.rect[0]) * k + 4, height: (h.rect[3] - h.rect[1]) * k + 4, fill: 'rgba(217,48,37,.18)', stroke: '#d93025', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
    };
    const preview = async () => {
      if (pending) { again = true; return; }
      pending = true;
      try {
        do {
          again = false;
          const from = Math.max(0, sent - 1), upto = pts.length;
          sent = upto;
          const hits = await api.annot.eraseHits(i, pts.slice(from, upto), r);
          hits.forEach(mark);
        } while (again);
      } catch (e) { /* yoksay */ }
      pending = false;
    };
    const move = (e) => {
      const q = ptOf(e, pe);
      ring.setAttribute('cx', q[0] * k); ring.setAttribute('cy', q[1] * k);
      const l = pts[pts.length - 1];
      if (Math.hypot(q[0] - l[0], q[1] - l[1]) > Math.max(1.5, r / 3)) { pts.push(q); preview(); }
    };
    const up = async (e) => {
      pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel);
      const q = ptOf(e, pe);
      if (Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1]) > 0.5) pts.push(q);
      try {
        await P.guarded(async () => {
          const info = await api.annot.erase(i, pts, r);
          if (info) await P.afterMutation(i, info);
        });
      } catch (err) { P.toast(err.message, true); }
      svg.replaceChildren();
    };
    const cancel = () => { pe.removeEventListener('pointermove', move); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', cancel); svg.replaceChildren(); };
    pe.addEventListener('pointermove', move); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', cancel);
    preview();
  }

  function drawQuads(svg, quads, tool, color) {
    svg.replaceChildren();
    const k = z();
    for (const q of quads) {
      const poly = mk('polygon', { points: `${q[0] * k},${q[1] * k} ${q[2] * k},${q[3] * k} ${q[6] * k},${q[7] * k} ${q[4] * k},${q[5] * k}`, fill: tool === 'highlight' ? color : '#7d86ff', opacity: tool === 'highlight' ? 0.4 : 0.25 });
      svg.append(poly);
    }
  }

  // ---- panodan resim yapıştır: sayfanın ortasına, taşınabilir resim olarak (silgi dokunmaz) ----------------------
  async function pasteImage(ev) {
    if (!S.doc || !S.doc.sizes) return;
    const t = ev.target;
    if (t && t.closest && t.closest('input, textarea, [contenteditable="true"], .atext')) return;
    const item = [...(ev.clipboardData ? ev.clipboardData.items : [])].find((it) => it.kind === 'file' && /^image\//.test(it.type));
    if (!item) return;
    ev.preventDefault();
    const blob = item.getAsFile(); if (!blob) return;
    await placeImage(blob);
  }
  // Dosya yöneticisinden bir resmi sayfaya sürükleyip bırakmak: bir fotoğrafın üstüne bırakılırsa tam o konum ve ölçüde yerine geçer,
  // başka yere bırakılırsa orada taşınabilir resim olarak durur (resim yeni sekmede açılmaz).
  document.addEventListener('drop', async (ev) => {
    const pe = ev.target && ev.target.closest ? ev.target.closest('.page') : null;
    if (!pe || !S.doc || !S.doc.sizes) return;
    const f = ev.dataTransfer && [...ev.dataTransfer.files].find((x) => /^image\//.test(x.type));
    if (!f) return;
    ev.preventDefault(); ev.stopPropagation();
    document.body.classList.remove('dragging');
    const i = +pe.dataset.i, p = ptOf(ev, pe);
    try {
      const list = await api.annot.list(i);
      const st = [...list].reverse().find((a) => a.type === 'Stamp' && p[0] >= a.rect[0] && p[0] <= a.rect[2] && p[1] >= a.rect[1] && p[1] <= a.rect[3]);
      let tgt;
      if (st) tgt = { page: i, rect: st.rect.slice(), swapIdx: st.idx };
      else {
        const r = await api.annot.imageAt(i, p[0], p[1]);
        tgt = r ? { page: i, rect: r } : { page: i, at: p };
      }
      await placeImage(f, tgt);
    } catch (e) { P.toast(e.message, true); }
  }, true);
  // Resmi sayfaya koyar. Seçili bir fotoğraf varsa onun yerine, tam onun konumu ve ölçüsüyle geçer;
  // yoksa sayfanın ortasına, taşınabilir resim olarak gelir.
  async function placeImage(blob, tgt) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bmp = await createImageBitmap(blob);
    const old = tgt ? null : selectedAnnot();
    const swap = tgt ? (tgt.swapIdx != null ? { page: tgt.page, idx: tgt.swapIdx, rect: tgt.rect } : null)
      : (old && old.type === 'Stamp' ? { page: A.sel.page, idx: old.idx, rect: old.rect } : null);
    const i = tgt ? tgt.page : (swap ? swap.page : Math.max(0, Math.min(S.cur || 0, S.doc.sizes.length - 1)));
    const sz = S.doc.sizes[i];
    let rect;
    if (swap) rect = swap.rect.slice();
    else if (tgt && tgt.rect) rect = tgt.rect.slice(); // sayfadaki resmin üstüne: tam o ölçü
    else {
      const k = Math.min(1, (sz.width * 0.6) / (bmp.width * 0.75), (sz.height * 0.6) / (bmp.height * 0.75));
      const w = bmp.width * 0.75 * k, h = bmp.height * 0.75 * k;
      const cx = tgt && tgt.at ? tgt.at[0] : sz.width / 2, cy = tgt && tgt.at ? tgt.at[1] : sz.height / 2;
      const x0 = Math.max(0, Math.min(sz.width - w, cx - w / 2)), y0 = Math.max(0, Math.min(sz.height - h, cy - h / 2));
      rect = [x0, y0, x0 + w, y0 + h];
    }
    bmp.close();
    if (S.tool !== 'annot') { const ab = document.querySelector('#tools [data-tool=annot]'); if (ab) ab.click(); }
    await P.guarded(async () => {
      let info = await api.annot.stamp(i, rect, bytes);
      if (swap) info = await api.annot.remove(i, swap.idx);
      await P.afterMutation(i, info);
      const list = await api.annot.list(i);
      const last = [...list].reverse().find((a) => a.type === 'Stamp');
      setTool('select');
      if (last) A.sel = { page: i, idx: last.idx };
      await drawBoxes(i);
      updateSelUi();
    });
  }
  document.addEventListener('paste', (ev) => { pasteImage(ev).catch((e) => P.toast(e.message, true)); });

  // ---- imza yerleştirme -----------------------------------------------------------------------------
  const SIG_W = 150;
  function sigSize(sig) { const w = Math.min(SIG_W, sig.w / 3); const ww = SIG_W; return [ww, ww * sig.h / sig.w]; }
  function removeGhost() { if (A.ghost) { A.ghost.remove(); A.ghost = null; } }
  function onMoveGhost(ev) {
    if (S.tool !== 'annot' || A.tool !== 'sig' || !A.sig) return;
    const pe = ev.target.closest && ev.target.closest('.page');
    if (!pe) { removeGhost(); return; }
    const i = +pe.dataset.i;
    if (!A.ghost) { A.ghost = document.createElement('img'); A.ghost.className = 'ghost'; A.ghost.src = A.sig.dataUrl; }
    const l = layer(i);
    if (A.ghost.parentNode !== l) l.append(A.ghost);
    const [w, h] = sigSize(A.sig); const k = z();
    const p = ptOf(ev, pe);
    A.ghost.style.width = w * k + 'px'; A.ghost.style.height = h * k + 'px';
    A.ghost.style.left = (p[0] - w / 2) * k + 'px'; A.ghost.style.top = (p[1] - h / 2) * k + 'px';
  }
  async function placeSig(i, p) {
    if (!A.sig) { P.toast('Önce bir imza seç ya da oluştur', true); return; }
    const [w, h] = sigSize(A.sig);
    const sz = S.doc.sizes[i];
    let x0 = Math.max(0, Math.min(sz.width - w, p[0] - w / 2));
    let y0 = Math.max(0, Math.min(sz.height - h, p[1] - h / 2));
    const bin = atob(A.sig.dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let q = 0; q < bin.length; q++) bytes[q] = bin.charCodeAt(q);
    removeGhost();
    await P.guarded(async () => {
      const info = await api.annot.stamp(i, [x0, y0, x0 + w, y0 + h], bytes);
      await P.afterMutation(i, info);
      const list = await api.annot.list(i);
      const last = [...list].reverse().find((a) => a.type === 'Stamp');
      setTool('select');
      if (last) { A.sel = { page: i, idx: last.idx }; }
      await drawBoxes(i);
      updateSelUi();
    });
  }

  // ---- imza menüsü ve pencere ------------------------------------------------------------------------
  async function openSigMenu(anchor) {
    const m = $('#sigmenu');
    let list = [];
    try { list = await api.sigs.list(); } catch (e) { /* yoksay */ }
    m.innerHTML = '';
    for (const s of list) {
      const row = document.createElement('div'); row.className = 'sigitem';
      row.innerHTML = `<img src="${s.dataUrl}"><button class="x" title="Sil">✕</button>`;
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('.x')) return;
        A.sig = s; m.hidden = true; setTool('sig');
      });
      row.querySelector('.x').addEventListener('click', async (ev) => {
        ev.stopPropagation();
        await api.sigs.remove(s.id);
        if (A.sig && A.sig.id === s.id) A.sig = null;
        openSigMenu(anchor);
      });
      m.append(row);
    }
    if (list.length) m.append(document.createElement('hr'));
    const nb = document.createElement('button'); nb.textContent = '+ Yeni imza oluştur...';
    nb.addEventListener('click', () => { m.hidden = true; openSigDialog(); });
    m.append(nb);
    const r = anchor.getBoundingClientRect();
    m.style.left = r.left + 'px'; m.style.top = r.bottom + 4 + 'px'; m.hidden = false;
  }

  const SIG = { tab: 'draw', color: '#111111', font: 'Segoe Script', imgCanvas: null, inked: false };
  const SIG_FONTS = ['Segoe Script', 'Ink Free', 'Lucida Handwriting', 'Segoe Print', 'Brush Script MT', 'Mistral'];
  function sigCtx(c) { return $(c).getContext('2d'); }
  function openSigDialog() {
    SIG.tab = 'draw'; SIG.inked = false; SIG.imgCanvas = null;
    const c = $('#sigcanvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height);
    $('#sigtext').value = ''; sigCtx('#sigprev').clearRect(0, 0, 1120, 280); sigCtx('#sigimgprev').clearRect(0, 0, 1120, 320);
    showSigTab('draw');
    $('#sigdlg').showModal();
  }
  function showSigTab(t) {
    SIG.tab = t;
    document.querySelectorAll('#sigtabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('#sigdlg .tabbody').forEach((b) => { b.hidden = b.dataset.body !== t; });
  }
  function drawTyped() {
    const c = $('#sigprev'); const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const t = $('#sigtext').value;
    if (!t) return;
    let size = 150;
    g.font = `${size}px "${SIG.font}"`;
    const w = g.measureText(t).width;
    if (w > c.width - 60) { size = Math.floor(size * (c.width - 60) / w); g.font = `${size}px "${SIG.font}"`; }
    g.fillStyle = SIG.color; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText(t, c.width / 2, c.height / 2);
  }
  function drawImgPreview() {
    const src = SIG.imgSrc; if (!src) return;
    const c = $('#sigimgprev'); const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const sc = Math.min(c.width / src.width, c.height / src.height);
    const w = src.width * sc, h = src.height * sc;
    g.drawImage(src, (c.width - w) / 2, (c.height - h) / 2, w, h);
    if ($('#sigwhite').checked) {
      const d = g.getImageData(0, 0, c.width, c.height); const px = d.data;
      for (let q = 0; q < px.length; q += 4) {
        const l = (px[q] + px[q + 1] + px[q + 2]) / 3;
        if (l > 215) px[q + 3] = 0; else if (l > 150) px[q + 3] = Math.min(px[q + 3], ((215 - l) / 65) * 255);
      }
      g.putImageData(d, 0, 0);
    }
  }
  function cropCanvas(c) {
    const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const pad = 8;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
    const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function initSigDialog() {
    document.querySelectorAll('#sigtabs .tab').forEach((b) => b.addEventListener('click', () => showSigTab(b.dataset.tab)));
    // renkler
    const sc = $('#sigcolors');
    for (const c of ['#111111', '#1a3fa8', '#b3261e']) {
      const b = document.createElement('button'); b.className = 'sw' + (c === SIG.color ? ' active' : ''); b.style.background = c; b.dataset.c = c;
      b.addEventListener('click', () => { SIG.color = c; sc.querySelectorAll('.sw').forEach((x) => x.classList.toggle('active', x === b)); drawTyped(); });
      sc.append(b);
    }
    // cizim
    const cv = $('#sigcanvas'); const g = cv.getContext('2d');
    let drawing = false; let last = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); g.fillStyle = SIG.color; g.beginPath(); g.arc(last[0], last[1], 3.2, 0, 7); g.fill(); SIG.inked = true; });
    cv.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = pos(e);
      g.strokeStyle = SIG.color; g.lineWidth = 6.4; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p;
    });
    cv.addEventListener('pointerup', () => { drawing = false; });
    $('#sigclear').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); SIG.inked = false; };
    // yazi
    const fb = $('#sigfonts');
    for (const f of SIG_FONTS) {
      const b = document.createElement('button'); b.textContent = 'Ad Soyad'; b.style.fontFamily = `"${f}"`; b.title = f; if (f === SIG.font) b.classList.add('active');
      b.addEventListener('click', () => { SIG.font = f; fb.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); drawTyped(); });
      fb.append(b);
    }
    $('#sigtext').addEventListener('input', drawTyped);
    // resim
    $('#sigpick').onclick = async () => {
      const url = await P.guarded(() => api.sigs.pickImage());
      if (!url) return;
      const im = new Image();
      im.onload = () => { SIG.imgSrc = im; drawImgPreview(); };
      im.src = url;
    };
    $('#sigwhite').addEventListener('change', drawImgPreview);
    // kaydet
    $('#sigcancel').onclick = () => $('#sigdlg').close();
    $('#sigsave').onclick = async () => {
      const src = SIG.tab === 'draw' ? $('#sigcanvas') : SIG.tab === 'type' ? $('#sigprev') : $('#sigimgprev');
      const out = cropCanvas(src);
      if (!out) { P.toast('İmza boş görünüyor', true); return; }
      const dataUrl = out.toDataURL('image/png');
      const list = await P.guarded(() => api.sigs.add(dataUrl, out.width, out.height));
      if (!list) return;
      A.sig = list[list.length - 1];
      $('#sigdlg').close();
      setTool('sig');
      P.toast('İmza kaydedildi. Yerleştirmek için sayfaya tıkla.');
    };
  }

  // ---- klavye ve kancalar ---------------------------------------------------------------------------------
  function init() {
    buildBar();
    initSigDialog();
    const pages = $('#pages');
    pages.addEventListener('pointerdown', onDown);
    pages.addEventListener('pointermove', onMoveGhost);
    pages.addEventListener('pointerleave', removeGhost);
    document.addEventListener('keydown', (ev) => {
      if (S.tool !== 'annot') return;
      const typing = ev.target && /^(INPUT|TEXTAREA)$/.test(ev.target.tagName);
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && !typing && A.sel) { ev.preventDefault(); deleteSelected(); }
      else if (ev.key === 'Escape' && !typing) { A.sel = null; removeGhost(); if (A.tool !== 'select') setTool('select'); else updateSelUi(); }
    });

    hooks.rendered = (i) => { syncClass(); if (S.tool === 'annot' && A.tool === 'select') drawBoxes(i); };
    hooks.release = (i) => { const l = S.pages[i] && S.pages[i].el.querySelector(':scope > .alayer'); if (l) { l.querySelectorAll('.abox').forEach((x) => x.remove()); } };
    hooks.zoom = () => { clearAllBoxes(); removeGhost(); };
    hooks.tool = () => {
      if (S.tool === 'annot') setTool(A.tool);
      else { A.sel = null; clearAllBoxes(); removeGhost(); commitText(); }
    };
    hooks.undone = () => { A.sel = null; updateSelUi(); };
    hooks.docLoaded = () => { A.sel = null; };
    setTool('select');
  }

  init();
})();
