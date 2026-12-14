(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.api;

  const S = {
    doc: null, // {name, pageCount, sizes}
    zoom: 1,
    tool: 'para',
    pages: [], // {el, img, overlay, rendered, token, lines, blobUrl, zoomRendered}
    cur: 0,
    editing: null,
    dirty: false,
    fonts: [],
    tabs: [], // {id, doc, zoom, cur, scrollTop, dirty, canUndo, canRedo}
    active: null,
  };

  const hooks = {};
  const listeners = {};
  const on = (name, fn) => { (listeners[name] = listeners[name] || []).push(fn); };
  const emit = (name, ...a) => {
    if (hooks[name]) hooks[name](...a);
    (listeners[name] || []).forEach((f) => f(...a));
  };

  // ---- yardimcilar ----------------------------------------------------
  let toastTimer;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg; t.className = err ? 'err' : ''; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, err ? 6000 : 2600);
  }
  function busy(text) { $('#busyText').textContent = text || 'İşleniyor...'; $('#busy').hidden = false; }
  function unbusy() { $('#busy').hidden = true; }
  async function guarded(fn, text) {
    if (text) busy(text);
    try { return await fn(); }
    catch (e) { toast(e.message || String(e), true); }
    finally { if (text) unbusy(); }
  }
  function setDirty(d) {
    S.dirty = d;
    $('#dirty').hidden = !d;
    if (S.active) { S.active.dirty = d; renderTabs(); }
    if (d) emit('docChanged');
  }
  function updateUi(info) {
    if (info) {
      if (info.canUndo != null) $('#btnUndo').disabled = !info.canUndo;
      if (info.canRedo != null) $('#btnRedo').disabled = !info.canRedo;
    }
  }
  const toBlobUrl = (r) => URL.createObjectURL(new Blob([r.data], { type: 'image/png' }));

  // ---- belge acma ---------------------------------------------------------
  const OPENABLE_RE = /\.(pdf|pptx?|ppsx?|odp|docx?|rtf|odt|xlsx?|ods|png|jpe?g|bmp|gif|udf)$/i;
  const samePath = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();
  const tabDoc = (t) => (t === S.active ? S.doc : t.doc);
  const tabDirty = (t) => (t === S.active ? S.dirty : t.dirty);

  // ayni anda gelen acma istekleri (birden cok dosya) sirayla islenir
  let openChain = Promise.resolve();
  const openPath = (p) => (openChain = openChain.then(() => openPathNow(p), () => openPathNow(p)));
  async function openPathNow(p) {
    if (!p) return;
    const ex = S.tabs.find((t) => samePath(tabDoc(t).path, p));
    if (ex) { switchTab(ex); return; }
    const t = await guarded(async () => {
      const prevId = S.active ? S.active.id : null;
      let info = await api.openNew(p);
      if (info.needsPassword) {
        api.setTab(info.id);
        for (;;) {
          const pw = await askPassword();
          if (pw == null) { await api.closeTab(info.id); api.setTab(prevId); return; }
          const r = await api.password(pw);
          if (r.ok) { info = r; break; }
          toast('Şifre yanlış', true);
        }
      }
      const maxW = Math.max(...info.sizes.map((s) => s.width));
      const zoom = Math.max(0.3, Math.min(1.6, ($('#scroller').clientWidth - 70) / maxW));
      return { id: info.id, doc: info, zoom, cur: 0, scrollTop: 0, dirty: false, canUndo: false, canRedo: false };
    }, /\.pdf$/i.test(p) ? 'Açılıyor...' : "Belge PDF'e çevriliyor (birkaç saniye sürer)...");
    if (!t) return;
    S.tabs.push(t);
    switchTab(t);
  }
  // yeni bos belge (cizgili/kareli/noktali/paint) yeni sekmede acilir
  async function openBlank(o, make) {
    const t = await guarded(async () => {
      const info = await (make || api.newBlank)(o);
      const maxW = Math.max(...info.sizes.map((sz) => sz.width));
      const zoom = Math.max(0.3, Math.min(1.6, ($('#scroller').clientWidth - 70) / maxW));
      return { id: info.id, doc: info, zoom, cur: 0, scrollTop: 0, dirty: false, canUndo: false, canRedo: false };
    }, 'Hazırlanıyor...');
    if (!t) return false;
    S.tabs.push(t);
    switchTab(t);
    return true;
  }
  // gecerli sayfadan sonra bos sayfa ekler
  function addBlankPage(o) { return pageOp(() => api.addBlank(S.cur + 1, o)); }
  function askPassword() {
    return new Promise((resolve) => {
      const dlg = $('#pwdlg'); const inp = $('#pwinput'); inp.value = '';
      dlg.onclose = () => resolve(dlg.returnValue === 'ok' ? inp.value : null);
      dlg.showModal(); inp.focus();
    });
  }

  function saveTabState() {
    const t = S.active; if (!t) return;
    t.doc = S.doc; t.zoom = S.zoom; t.cur = S.cur; t.dirty = S.dirty;
    t.scrollTop = $('#scroller').scrollTop;
    t.canUndo = !$('#btnUndo').disabled; t.canRedo = !$('#btnRedo').disabled;
  }

  function switchTab(t) {
    if (S.active === t) return;
    if (!$('#busy').hidden) return; // islem surerken sekme degistirme
    commitEditSync();
    saveTabState();
    S.active = t;
    api.setTab(t.id);
    S.doc = t.doc; S.zoom = t.zoom; S.cur = t.cur; S.editing = null;
    S.dirty = t.dirty; $('#dirty').hidden = !t.dirty;
    emit('docLoaded');
    $('#docname').textContent = t.doc.name;
    document.title = t.doc.name + ' — PDF-TURKİSHMAFİABOSS';
    $('#empty').hidden = true;
    $('#banner').hidden = true;
    for (const id of ['#btnSave', '#btnSaveAs', '#btnOcr']) $(id).disabled = false;
    $('#btnUndo').disabled = !t.canUndo; $('#btnRedo').disabled = !t.canRedo;
    $('#zoomLabel').textContent = Math.round(S.zoom * 100) + '%';
    buildPages();
    buildThumbs();
    $('#scroller').scrollTop = t.scrollTop;
    renderTabs();
    emit('tabSwitched');
  }

  function showEmpty() {
    S.doc = null; S.active = null; S.pages = []; S.cur = 0; S.editing = null;
    api.setTab(null);
    if (observer) observer.disconnect();
    $('#pages').innerHTML = ''; $('#thumbs').innerHTML = '';
    $('#empty').hidden = false; $('#banner').hidden = true;
    for (const id of ['#btnSave', '#btnSaveAs', '#btnOcr', '#btnUndo', '#btnRedo']) $(id).disabled = true;
    $('#docname').textContent = 'PDF-TURKİSHMAFİABOSS';
    document.title = 'PDF-TURKİSHMAFİABOSS';
    S.dirty = false; $('#dirty').hidden = true;
    renderTabs();
    emit('tabSwitched');
  }

  async function closeTab(t) {
    if (!$('#busy').hidden) return false;
    if (tabDirty(t) && !confirm('"' + tabDoc(t).name + '" kaydedilmemiş değişiklikler içeriyor. Yine de kapatılsın mı?')) return false;
    const idx = S.tabs.indexOf(t);
    const wasActive = S.active === t;
    S.tabs.splice(idx, 1);
    try { await api.closeTab(t.id); } catch (e) { /* yoksay */ }
    if (!wasActive) { renderTabs(); return true; }
    S.active = null; // kapanan sekmenin durumu kaydedilmesin
    if (S.tabs.length) switchTab(S.tabs[Math.min(idx, S.tabs.length - 1)]);
    else showEmpty();
    return true;
  }
  // birden fazla sekmeyi kapat; kirli bir sekmede vazgecilirse durur. keep: acik kalacak sekme
  async function closeMany(list, keep) {
    if (keep && list.includes(S.active)) switchTab(keep);
    for (const t of list) if (!(await closeTab(t))) break;
  }

  // dosya turune gore sekme simgesi: PDF kirmizi, Word mavi, PowerPoint turuncu, Excel yesil
  function tabKind(d) {
    const e = (((d.path || d.name || '').match(/\.([^.\\/]+)$/) || [])[1] || 'pdf').toLowerCase();
    if (/^(docx?|rtf|odt)$/.test(e)) return ['W', 'doc'];
    if (/^(pptx?|ppsx?|odp)$/.test(e)) return ['P', 'ppt'];
    if (/^(xlsx?|ods)$/.test(e)) return ['X', 'xls'];
    return ['PDF', 'pdf'];
  }

  function closeTabMenu() { const m = $('#tabmenu'); if (m) m.remove(); }
  function tabMenu(ev, t) {
    ev.preventDefault();
    closeTabMenu();
    const i = S.tabs.indexOf(t);
    const path = tabDoc(t).path;
    const items = [
      ['Kapat', () => closeTab(t)],
      ['Diğerlerini kapat', () => closeMany(S.tabs.filter((x) => x !== t), t), S.tabs.length < 2],
      ['Sağdakileri kapat', () => closeMany(S.tabs.slice(i + 1), t), i >= S.tabs.length - 1],
      ['Tümünü kapat', () => closeMany(S.tabs.slice())],
      ['Klasörde göster', () => api.reveal(path).catch(() => {}), !path],
    ];
    const m = document.createElement('div'); m.className = 'tabmenu'; m.id = 'tabmenu';
    for (const [label, fn, off] of items) {
      const b = document.createElement('button'); b.textContent = label; b.disabled = !!off;
      b.addEventListener('click', () => { closeTabMenu(); fn(); });
      m.append(b);
    }
    document.body.append(m);
    m.style.left = Math.max(4, Math.min(ev.clientX, innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(4, Math.min(ev.clientY, innerHeight - m.offsetHeight - 6)) + 'px';
  }

  function renderTabs() {
    const bar = $('#tabbar');
    bar.innerHTML = '';
    for (const t of S.tabs) {
      const d = tabDoc(t);
      const el = document.createElement('div');
      el.className = 'tabitem' + (t === S.active ? ' active' : '');
      el.title = d.path || d.name;
      el.draggable = true;
      const [letter, kind] = tabKind(d);
      const icon = document.createElement('span'); icon.className = 'ticon ' + kind; icon.textContent = letter;
      const dot = document.createElement('span'); dot.className = 'tdot'; dot.hidden = !tabDirty(t); dot.textContent = '●';
      const name = document.createElement('span'); name.className = 'tname'; name.textContent = d.name;
      const x = document.createElement('button'); x.className = 'tclose'; x.textContent = '✕'; x.title = 'Sekmeyi kapat (Ctrl+W)';
      x.addEventListener('click', (ev) => { ev.stopPropagation(); closeTab(t); });
      el.append(icon, dot, name, x);
      el.addEventListener('click', () => switchTab(t));
      el.addEventListener('auxclick', (ev) => { if (ev.button === 1) { ev.preventDefault(); closeTab(t); } });
      el.addEventListener('contextmenu', (ev) => tabMenu(ev, t));
      // surukleyerek siralama
      el.addEventListener('dragstart', (ev) => { S.dragTab = t; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', d.name); });
      el.addEventListener('dragend', () => { S.dragTab = null; renderTabs(); });
      el.addEventListener('dragover', (ev) => {
        if (!S.dragTab || S.dragTab === t) return;
        ev.preventDefault(); ev.dataTransfer.dropEffect = 'move';
        const r = el.getBoundingClientRect(); const after = ev.clientX > r.left + r.width / 2;
        el.classList.toggle('drop-after', after); el.classList.toggle('drop-before', !after);
      });
      el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after'));
      el.addEventListener('drop', (ev) => {
        const src = S.dragTab; if (!src || src === t) return;
        ev.preventDefault(); ev.stopPropagation();
        const after = el.classList.contains('drop-after');
        S.tabs.splice(S.tabs.indexOf(src), 1);
        S.tabs.splice(S.tabs.indexOf(t) + (after ? 1 : 0), 0, src);
      });
      bar.append(el);
    }
    const plus = document.createElement('button');
    plus.className = 'tplus'; plus.textContent = '+'; plus.title = 'Yeni sekmede aç (Ctrl+O)';
    plus.addEventListener('click', pickAndOpen);
    bar.append(plus);
    const act = bar.querySelector('.tabitem.active');
    if (act) act.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  function refreshDoc(info) {
    // sayfa sayisi/boyutlari degisebilir (silme, tasima, ekleme)
    S.doc = { ...S.doc, ...info };
    updateUi(info);
    buildPages();
    buildThumbs();
  }

  // ---- sayfalar ----------------------------------------------------------------
  // Sayfa boyutu tam cihaz pikseline yuvarlanir; goruntu de ayni piksel boyutunda uretilir.
  // Boylece tarayici resmi yeniden orneklemez (yazi ve tablo cizgileri bulaniklasmaz).
  function devSize(i) {
    const sz = S.doc.sizes[i];
    const dpr = window.devicePixelRatio || 1;
    const wd = Math.max(1, Math.round(sz.width * S.zoom * dpr));
    const hd = Math.max(1, Math.round(sz.height * S.zoom * dpr));
    return { wd, hd, cssW: wd / dpr, cssH: hd / dpr };
  }
  let observer;
  function buildPages() {
    if (observer) observer.disconnect();
    for (const p of S.pages) { p.token++; if (p.blobUrl) URL.revokeObjectURL(p.blobUrl); }
    const host = $('#pages');
    host.innerHTML = '';
    S.pages = [];
    host.className = 'tool-' + S.tool;
    observer = new IntersectionObserver(onIntersect, { root: $('#scroller'), rootMargin: '900px 0px' });
    S.doc.sizes.forEach((sz, i) => {
      const el = document.createElement('div');
      el.className = 'page';
      el.dataset.i = i;
      const ds = devSize(i);
      el.style.width = ds.cssW + 'px';
      el.style.height = ds.cssH + 'px';
      const img = document.createElement('img');
      img.draggable = false;
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      const num = document.createElement('div');
      num.className = 'pgnum'; num.textContent = i + 1;
      el.append(img, overlay, num);
      host.append(el);
      S.pages.push({ el, img, overlay, rendered: false, token: 0, lines: null, paras: null, blobUrl: null, zoomRendered: 0 });
      observer.observe(el);
    });
    emit('pagesBuilt');
  }

  function onIntersect(entries) {
    for (const en of entries) {
      const i = +en.target.dataset.i;
      const p = S.pages[i];
      if (!p) continue;
      if (en.isIntersecting) { if (!p.rendered) renderPage(i); }
      else if (p.rendered) releasePage(i);
    }
  }

  function releasePage(i) {
    const p = S.pages[i];
    if (!p) return;
    p.token++;
    p.rendered = false; p.lines = null; p.paras = null;
    p.img.removeAttribute('src');
    if (p.blobUrl) { URL.revokeObjectURL(p.blobUrl); p.blobUrl = null; }
    p.overlay.innerHTML = '';
    emit('release', i);
  }

  async function renderPage(i, keepEditor) {
    const p = S.pages[i];
    if (!p) return;
    const token = ++p.token;
    p.rendered = true;
    const sz = S.doc.sizes[i];
    const { wd, hd } = devSize(i);
    let sx = wd / sz.width, sy = hd / sz.height;
    if (wd > 4200) { sx *= 4200 / wd; sy *= 4200 / wd; }
    try {
      const r = await api.render(i, [sx, sy], 'png');
      if (token !== p.token) return;
      const url = toBlobUrl(r);
      const old = p.blobUrl;
      p.img.onload = () => { if (old) URL.revokeObjectURL(old); };
      p.img.src = url; p.blobUrl = url; p.zoomRendered = S.zoom;
      if (S.tool === 'edit' || true) loadLines(i, token);
      updateThumb(i);
      emit('rendered', i);
    } catch (e) { toast(e.message, true); }
  }

  async function loadLines(i, token) {
    const p = S.pages[i];
    try {
      const [lines, paras] = await Promise.all([api.lines(i), S.tool === 'para' ? api.paragraphs(i) : Promise.resolve(null)]);
      if (token !== p.token) return;
      p.lines = lines; p.paras = paras;
      drawOverlay(i);
      if (i === S.cur) checkScanned(i);
    } catch (e) { /* metin yok */ }
  }

  function drawOverlay(i) {
    const p = S.pages[i];
    p.overlay.innerHTML = '';
    if (!p.lines) return;
    const z = S.zoom;
    if (S.tool === 'para') {
      for (const pa of p.paras || []) {
        const d = document.createElement('div');
        d.className = 'lb para' + (pa.ocr ? ' ocr' : '');
        const pad = 2;
        d.style.left = (pa.bbox[0] - pad) * z + 'px';
        d.style.top = (pa.bbox[1] - pad) * z + 'px';
        d.style.width = (pa.bbox[2] - pa.bbox[0] + 2 * pad) * z + 'px';
        d.style.height = (pa.bbox[3] - pa.bbox[1] + 2 * pad) * z + 'px';
        d.addEventListener('mousedown', (ev) => { ev.preventDefault(); ev.stopPropagation(); startParaEdit(i, pa, d); });
        p.overlay.append(d);
      }
      return;
    }
    if (S.tool !== 'line') return;
    for (const l of p.lines) {
      if (!l.horizontal) continue;
      const d = document.createElement('div');
      d.className = 'lb' + (l.ocr ? ' ocr' : '');
      d.style.left = l.bbox[0] * z + 'px';
      d.style.top = l.bbox[1] * z + 'px';
      d.style.width = (l.bbox[2] - l.bbox[0]) * z + 'px';
      d.style.height = (l.bbox[3] - l.bbox[1]) * z + 'px';
      d.addEventListener('mousedown', (ev) => { ev.preventDefault(); ev.stopPropagation(); startEdit(i, l, d); });
      p.overlay.append(d);
    }
  }

  function checkScanned(i) {
    const p = S.pages[i];
    const b = $('#banner');
    if (p.lines && p.lines.length === 0) {
      b.hidden = false;
      b.innerHTML = 'Bu sayfada düzenlenebilir metin yok (taranmış olabilir). ';
      const btn = document.createElement('button');
      btn.className = 'btn primary'; btn.textContent = 'OCR ile yazıyı tan';
      btn.onclick = () => runOcr('page');
      b.append(btn);
    } else b.hidden = true;
  }

  // ---- metin duzenleme ----------------------------------------------------------
  function cssFamily(f) { return `"${f}", "Segoe UI", Arial, sans-serif`; }

  // duzenleme kutusunun zemini sayfanin kendi rengi olsun (beyaz serit gorunmesin): kutu cevresindeki pikselin ortanca rengi
  function pageBg(i, bbox) {
    try {
      const img = S.pages[i] && S.pages[i].img;
      if (!img || !img.naturalWidth) return '#fff';
      const k = img.naturalWidth / S.doc.sizes[i].width;
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const pts = [];
      const x0 = Math.floor(bbox[0] * k) - 3, x1 = Math.ceil(bbox[2] * k) + 3, y0 = Math.floor(bbox[1] * k) - 3, y1 = Math.ceil(bbox[3] * k) + 3;
      for (let x = x0; x <= x1; x += 3) { pts.push([x, y0], [x, y1]); }
      for (let y = y0; y <= y1; y += 3) { pts.push([x0, y], [x1, y]); }
      const ch = [[], [], []];
      for (const [x, y] of pts) { if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue; const d = g.getImageData(x, y, 1, 1).data; ch[0].push(d[0]); ch[1].push(d[1]); ch[2].push(d[2]); }
      if (!ch[0].length) return '#fff';
      const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
      return `rgb(${med(ch[0])},${med(ch[1])},${med(ch[2])})`;
    } catch (e) { return '#fff'; }
  }

  function startEdit(i, line, boxEl) {
    if (S.tool !== 'line') return;
    commitEdit();
    const p = S.pages[i];
    const z = S.zoom;
    const ed = document.createElement('input');
    ed.type = 'text'; ed.className = 'editor'; ed.spellcheck = false; ed.style.background = pageBg(i, line.bbox);
    ed.value = line.text;
    const st = { family: '', bold: line.bold, italic: line.italic, size: line.size, color: line.color, align: 'left', underline: false, changedFamily: false };
    S.editing = { kind: 'line', page: i, line, el: ed, st, orig: line.text, boxEl, done: false };
    positionEditor();
    boxEl.style.visibility = 'hidden';
    p.overlay.append(ed);
    syncFormat();
    ed.focus(); ed.select();
    ed.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); commitEdit(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); cancelEdit(); }
      else if ((ev.ctrlKey || ev.metaKey) && /^[bBiIuU]$/.test(ev.key)) { ev.preventDefault(); const k = ev.key.toLowerCase(); $(k === 'b' ? '#fBold' : k === 'i' ? '#fItalic' : '#fUnder').click(); }
      else if ((ev.ctrlKey || ev.metaKey) && (ev.key === ']' || ev.key === '[')) { ev.preventDefault(); const v = Math.max(3, Math.round((st.size + (ev.key === ']' ? 1 : -1)) * 2) / 2); st.size = v; $('#fSize').value = v; positionEditor(); }
    });
    ed.addEventListener('blur', () => setTimeout(() => {
      if (S.editing && S.editing.el === ed && !document.activeElement.closest('.fmtbar')) commitEdit();
    }, 120));
    ed.addEventListener('input', () => {
      // metin uzadikca kutu da genisler
      ed.style.width = Math.max(line.width * z, ed.scrollWidth + 4) + 'px';
    });
    $('#fmtbar').classList.remove('disabled');
  }

  function positionEditor() {
    const e = S.editing; if (!e) return;
    const z = S.zoom; const l = e.line; const st = e.st;
    const el = e.el;
    const fam = st.changedFamily ? st.family : guessCssFamily(l);
    el.style.left = l.bbox[0] * z + 'px';
    el.style.top = (l.bbox[1] - 1) * z + 'px';
    el.style.minWidth = l.width * z + 'px';
    el.style.width = Math.max(l.width * z, el.scrollWidth + 4) + 'px';
    el.style.height = (l.bbox[3] - l.bbox[1] + 2) * z + 'px';
    el.style.fontFamily = cssFamily(fam);
    el.style.fontSize = st.size * z + 'px';
    el.style.lineHeight = (l.bbox[3] - l.bbox[1] + 2) * z + 'px';
    el.style.fontWeight = st.bold ? '700' : '400';
    el.style.fontStyle = st.italic ? 'italic' : 'normal';
    el.style.textDecoration = st.underline ? 'underline' : 'none';
    el.style.color = st.color;
    el.style.textAlign = st.align;
  }

  function guessCssFamily(l) {
    const n = l.font.replace(/^[A-Z]{6}\+/, '').toLowerCase();
    if (/times|serif|garamond|palatino|minion|cambria|georgia/.test(n) || (l.serif && !/arial|helvet|calibri/.test(n))) return 'Times New Roman';
    if (/courier|mono|consolas/.test(n) || l.mono) return 'Courier New';
    if (/calibri/.test(n)) return 'Calibri';
    return 'Arial';
  }

  function syncFormat() {
    const e = S.editing; if (!e) return;
    if (e.kind === 'para') { syncParaFormat(); return; }
    const st = e.st; const l = e.line;
    const fam = st.changedFamily ? st.family : guessCssFamily(l);
    $('#fFamily').value = [...$('#fFamily').options].some((o) => o.value === fam) ? fam : '';
    $('#fSize').value = st.size;
    $('#fBold').classList.toggle('active', !!st.bold);
    $('#fItalic').classList.toggle('active', !!st.italic);
    $('#fUnder').classList.toggle('active', !!st.underline);
    $('#fColor').value = /^#[0-9a-f]{6}$/i.test(st.color) ? st.color : '#000000';
    for (const [id, a] of [['#aLeft', 'left'], ['#aCenter', 'center'], ['#aRight', 'right']]) $(id).classList.toggle('active', st.align === a);
    $('#fmtHint').textContent = 'Kaynak yazı tipi: ' + l.font.replace(/^[A-Z]{6}\+/, '') + ' · Enter: uygula · Esc: vazgeç · Ctrl+B/I/U biçim · Ctrl+[ ] boyut · sığmayan yazı alt satıra geçer';
  }

  function endEdit() {
    const e = S.editing; if (!e) return;
    S.editing = null;
    document.removeEventListener('selectionchange', onSelChange);
    savedRange = null;
    e.el.remove();
    if (e.boxEl) e.boxEl.style.visibility = '';
    $('#fmtbar').classList.add('disabled');
    $('#fmtHint').textContent = 'Düzeltmek istediğin yazıya tıkla · Enter: uygula · Esc: vazgeç';
  }
  function cancelEdit() { endEdit(); }

  async function commitEdit() {
    const e = S.editing; if (!e || e.done) return;
    if (e.kind === 'para') return commitPara();
    e.done = true;
    const text = e.el.value;
    const st = e.st; const l = e.line;
    const styleChanged = st.changedFamily || st.bold !== l.bold || st.italic !== l.italic || st.size !== l.size || st.color !== l.color || st.align !== 'left' || st.underline;
    endEdit();
    if (text === e.orig && !styleChanged) return;
    if (!text.trim()) {
      if (!confirm('Metin boş bırakıldı; bu yazı silinsin mi?')) return;
    }
    await guarded(async () => {
      const edit = { lineId: l.id, text, bold: st.bold, italic: st.italic, size: st.size, color: st.color, align: st.align, underline: st.underline };
      if (st.changedFamily) edit.family = st.family;
      const info = await api.edit(e.page, [edit]);
      S.doc = { ...S.doc, ...info };
      updateUi(info);
      setDirty(true);
      await renderPage(e.page);
    });
  }

  // bicim cubugu olaylari
  function bindFormat() {
    const apply = () => { if (S.editing) { positionEditor(); S.editing.el.focus(); } };
    const isPara = () => S.editing && S.editing.kind === 'para';
    $('#fFamily').addEventListener('change', (ev) => { if (isPara()) { styleSelection({ family: ev.target.value || null }); return; } if (!S.editing) return; S.editing.st.family = ev.target.value; S.editing.st.changedFamily = !!ev.target.value; apply(); });
    $('#fSize').addEventListener('change', (ev) => { if (isPara()) { const v = parseFloat(ev.target.value); if (v > 0) styleSelection({ size: v }); return; } });
    $('#fSize').addEventListener('input', (ev) => { if (isPara()) return; if (!S.editing) return; const v = parseFloat(ev.target.value); if (v > 0) { S.editing.st.size = v; positionEditor(); } });
    $('#fBold').onclick = () => { if (isPara()) { styleSelection({ bold: 'toggle' }); return; } if (!S.editing) return; S.editing.st.bold = !S.editing.st.bold; syncFormat(); apply(); };
    $('#fItalic').onclick = () => { if (isPara()) { styleSelection({ italic: 'toggle' }); return; } if (!S.editing) return; S.editing.st.italic = !S.editing.st.italic; syncFormat(); apply(); };
    $('#fUnder').onclick = () => { if (isPara()) { styleSelection({ underline: 'toggle' }); return; } if (!S.editing) return; S.editing.st.underline = !S.editing.st.underline; syncFormat(); apply(); };
    $('#fColor').addEventListener('input', (ev) => { if (isPara()) { styleSelection({ color: ev.target.value }); return; } if (!S.editing) return; S.editing.st.color = ev.target.value; positionEditor(); });
    for (const [id, a] of [['#aLeft', 'left'], ['#aCenter', 'center'], ['#aRight', 'right'], ['#aJust', 'justify']]) {
      $(id).onclick = () => {
        if (!S.editing) return;
        if (isPara()) { S.editing.align = a; S.editing.changed = true; S.editing.el.style.textAlign = a; syncParaFormat(); S.editing.el.focus(); return; }
        S.editing.st.align = a; syncFormat(); apply();
      };
    }
    // bicim dugmeleri editor odagini ve secimi kapmasin
    document.querySelectorAll('#fmtbar button').forEach((b) => b.addEventListener('mousedown', (ev) => ev.preventDefault()));
  }

  // ---- paragraf duzenleyici ----------------------------------------------------
  let savedRange = null;
  function onSelChange() {
    const e = S.editing; if (!e || e.kind !== 'para') return;
    const sel = window.getSelection();
    if (sel.rangeCount && e.el.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
    syncParaFormat();
  }

  function startParaEdit(i, pa, boxEl) {
    if (S.tool !== 'para') return;
    commitEdit();
    const z = S.zoom;
    const p = S.pages[i];
    const ed = document.createElement('div');
    ed.className = 'pedit'; ed.contentEditable = 'true'; ed.spellcheck = true;
    const first = pa.runs[0];
    const minLeft = Math.min(pa.left1, pa.leftN);
    const lineH = pa.leading;
    ed.style.left = minLeft * z + 'px';
    ed.style.width = (pa.right - minLeft) * z + 'px';
    ed.style.paddingLeft = (pa.leftN - minLeft) * z + 'px';
    ed.style.textIndent = (pa.left1 - pa.leftN) * z + 'px';
    ed.style.lineHeight = lineH * z + 'px';
    ed.style.textAlign = pa.align === 'justify' ? 'justify' : pa.align;
    ed.style.fontSize = first.size * z + 'px';
    // ilk satirin taban cizgisi orijinal yerinde dursun
    const asc = 0.9, boxH = 1.11;
    const top = pa.vlines[0].baseline - ((lineH - boxH * first.size) / 2 + asc * first.size);
    ed.style.top = top * z + 'px';
    ed.style.background = pageBg(i, pa.bbox);
    ed.style.minHeight = (pa.bbox[3] - pa.bbox[1]) * z + 'px';
    for (const r of pa.runs) ed.append(makeRunSpan(r, z, pa));
    S.editing = { kind: 'para', page: i, para: pa, el: ed, boxEl, align: pa.align, changed: false, done: false, z };
    boxEl.style.visibility = 'hidden';
    p.overlay.append(ed);
    ed.addEventListener('input', () => { if (S.editing) S.editing.changed = true; });
    ed.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); cancelEdit(); }
      else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (ev.ctrlKey || ev.metaKey) commitPara();
        else { document.execCommand('insertText', false, '\n'); if (S.editing) S.editing.changed = true; }
      }
    });
    ed.addEventListener('paste', (ev) => {
      ev.preventDefault();
      const t = (ev.clipboardData || window.clipboardData).getData('text/plain').replace(/\r?\n/g, ' ');
      document.execCommand('insertText', false, t);
    });
    ed.addEventListener('blur', () => setTimeout(() => {
      if (S.editing && S.editing.el === ed && !document.activeElement.closest('.fmtbar') && document.activeElement !== ed) commitPara();
    }, 150));
    document.addEventListener('selectionchange', onSelChange);
    $('#fmtbar').classList.remove('disabled');
    $('#fmtHint').textContent = 'Paragraf modu \u00b7 Ctrl+Enter ya da d\u0131\u015f\u0131na t\u0131kla: uygula \u00b7 Esc: vazge\u00e7 \u00b7 Enter: sat\u0131r sonu';
    ed.focus();
    const rg = document.createRange(); rg.selectNodeContents(ed); rg.collapse(false);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rg);
    syncParaFormat();
  }

  function makeRunSpan(r, z, pa) {
    const sp = document.createElement('span');
    sp.dataset.src = r.src;
    sp.textContent = r.text;
    const fam = guessCssFamily({ font: r.fontBase || '', serif: /times|serif|garamond|palatino|minion|cambria|georgia/i.test(r.fontBase || ''), mono: /courier|mono|consolas/i.test(r.fontBase || '') });
    sp.style.fontFamily = cssFamily(fam);
    sp.style.fontSize = r.size * z + 'px';
    sp.style.fontWeight = r.bold ? '700' : '400';
    sp.style.fontStyle = r.italic ? 'italic' : 'normal';
    sp.style.color = r.color;
    return sp;
  }

  const rgbToHex = (c) => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
    if (!m) return '#000000';
    return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
  };

  // Duzenleyicideki metin dugumlerini run listesine cevir
  function readRuns() {
    const e = S.editing; const ed = e.el; const z = e.z;
    const runs = [];
    let lastSrc = e.para.runs[0].src;
    const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 1) {
        if (n.tagName === 'BR') runs.push({ text: '\n', src: lastSrc, bold: false, italic: false, size: runs.length ? runs[runs.length - 1].size : e.para.runs[0].size, color: '#000000' });
        continue;
      }
      const txt = n.nodeValue;
      if (!txt) continue;
      const el = n.parentElement;
      let src = lastSrc, fam = null, under = false;
      for (let a = el; a && a !== ed; a = a.parentElement) {
        if (a.dataset && a.dataset.src != null && src === lastSrc) src = +a.dataset.src;
        if (a.dataset && a.dataset.famx && fam == null) fam = a.dataset.famx;
        if ((a.style && /underline/.test(a.style.textDecoration)) || a.tagName === 'U') under = true;
      }
      lastSrc = src;
      const cs = getComputedStyle(el);
      runs.push({
        text: txt.replace(/\u00a0/g, ' '), src,
        bold: parseInt(cs.fontWeight, 10) >= 600,
        italic: cs.fontStyle === 'italic',
        underline: under,
        size: Math.round((parseFloat(cs.fontSize) / z) * 100) / 100,
        color: rgbToHex(cs.color),
        family: fam,
      });
    }
    return runs;
  }

  async function commitPara() {
    const e = S.editing; if (!e || e.done || e.kind !== 'para') return;
    e.done = true;
    const runs = readRuns();
    const changed = e.changed;
    const align = e.align;
    endEdit();
    if (!changed) return;
    const text = runs.map((r) => r.text).join('');
    if (!text.trim() && !confirm('Paragraf bo\u015f b\u0131rak\u0131ld\u0131; bu paragraf silinsin mi?')) return;
    await guarded(async () => {
      const info = await api.editPara(e.page, e.para.id, runs, align);
      S.doc = { ...S.doc, ...info };
      updateUi(info);
      setDirty(true);
      await renderPage(e.page);
      if (info.grew > 0) toast('Paragraf ' + info.grew + ' sat\u0131r uzad\u0131; alttaki yaz\u0131yla \u00e7ak\u0131\u015fabilir. \u00c7ok de\u011fi\u015fiklik i\u00e7in "Word\'e aktar" daha rahat.');
    });
  }

  // Secili metne (secim yoksa tum paragrafa) biçim uygula
  function textNodesIn(root, range) {
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.nodeValue) continue;
      if (!range || range.intersectsNode(n)) out.push(n);
    }
    return out;
  }
  function runSpanOf(node, ed) {
    const par = node.parentElement;
    if (par !== ed && par.childNodes.length === 1 && par.tagName === 'SPAN') return par;
    const sp = document.createElement('span');
    if (par !== ed) {
      for (let a = par; a && a !== ed; a = a.parentElement) {
        if (a.dataset && a.dataset.src != null) { sp.dataset.src = a.dataset.src; break; }
      }
      const cs = getComputedStyle(par);
      sp.style.cssText = `font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};font-style:${cs.fontStyle};color:${cs.color};`;
    } else {
      const fs = ed.querySelector('span');
      if (fs) sp.dataset.src = fs.dataset.src;
      sp.style.cssText = `font-size:${ed.style.fontSize};`;
    }
    node.replaceWith(sp);
    sp.append(node);
    return sp;
  }
  function styleSelection(props) {
    const e = S.editing; if (!e || e.kind !== 'para') return;
    const ed = e.el;
    let range = savedRange;
    if (range && (range.collapsed || !ed.contains(range.commonAncestorContainer))) range = null;
    let nodes;
    if (range) {
      // sinirlardaki metin dugumlerini bol
      const sc = range.startContainer, ec = range.endContainer;
      if (ec.nodeType === 3 && range.endOffset < ec.nodeValue.length) ec.splitText(range.endOffset);
      if (sc.nodeType === 3 && range.startOffset > 0) {
        const tail = sc.splitText(range.startOffset);
        if (sc === ec) range.setEnd(tail, tail.nodeValue.length);
        range.setStart(tail, 0);
      }
      nodes = textNodesIn(ed, range);
    } else nodes = textNodesIn(ed, null);
    if (!nodes.length) return;
    const spans = nodes.map((nd) => runSpanOf(nd, ed));
    const allOn = (get) => spans.every(get);
    for (const sp of spans) {
      if (props.family !== undefined) {
        if (props.family) { sp.style.fontFamily = cssFamily(props.family); sp.dataset.famx = props.family; }
        else { delete sp.dataset.famx; }
      }
      if (props.size) sp.style.fontSize = props.size * e.z + 'px';
      if (props.color) sp.style.color = props.color;
    }
    if (props.bold === 'toggle') { const on = !allOn((sp) => parseInt(getComputedStyle(sp).fontWeight, 10) >= 600); spans.forEach((sp) => { sp.style.fontWeight = on ? '700' : '400'; }); }
    if (props.italic === 'toggle') { const on = !allOn((sp) => getComputedStyle(sp).fontStyle === 'italic'); spans.forEach((sp) => { sp.style.fontStyle = on ? 'italic' : 'normal'; }); }
    if (props.underline === 'toggle') { const on = !allOn((sp) => /underline/.test(sp.style.textDecoration)); spans.forEach((sp) => { sp.style.textDecoration = on ? 'underline' : 'none'; }); }
    e.changed = true;
    // secimi geri yukle
    ed.focus();
    if (range) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); savedRange = range.cloneRange(); }
    syncParaFormat();
  }

  function syncParaFormat() {
    const e = S.editing; if (!e || e.kind !== 'para') return;
    const sel = window.getSelection();
    let node = sel.rangeCount && e.el.contains(sel.anchorNode) ? sel.anchorNode : null;
    let el = node ? (node.nodeType === 3 ? node.parentElement : node) : e.el.querySelector('span');
    if (!el) return;
    const cs = getComputedStyle(el);
    $('#fSize').value = Math.round((parseFloat(cs.fontSize) / e.z) * 10) / 10;
    $('#fBold').classList.toggle('active', parseInt(cs.fontWeight, 10) >= 600);
    $('#fItalic').classList.toggle('active', cs.fontStyle === 'italic');
    $('#fUnder').classList.toggle('active', /underline/.test(el.style.textDecoration || ''));
    $('#fColor').value = rgbToHex(cs.color);
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    $('#fFamily').value = [...$('#fFamily').options].some((o) => o.value === fam) ? fam : '';
    for (const [id, a] of [['#aLeft', 'left'], ['#aCenter', 'center'], ['#aRight', 'right'], ['#aJust', 'justify']]) $(id).classList.toggle('active', e.align === a);
  }

  // ---- kucuk resimler / sayfa islemleri -------------------------------------
  let thumbToken = 0;
  async function buildThumbs() {
    const host = $('#thumbs');
    host.innerHTML = '';
    const my = ++thumbToken;
    S.doc.sizes.forEach((sz, i) => {
      const t = document.createElement('div');
      t.className = 'thumb' + (i === S.cur ? ' cur' : '');
      t.dataset.i = i;
      const w = 140;
      const im = document.createElement('div');
      im.className = 'timg'; im.style.height = (sz.height / sz.width) * w + 'px';
      im.style.backgroundSize = 'cover';
      const n = document.createElement('div'); n.className = 'tn'; n.textContent = i + 1;
      const act = document.createElement('div'); act.className = 'tact';
      const mk = (txt, title, fn) => { const b = document.createElement('button'); b.textContent = txt; b.title = title; b.onclick = (ev) => { ev.stopPropagation(); fn(); }; act.append(b); };
      mk('↻', 'Döndür', () => pageOp(() => api.rotatePage(i, 90)));
      mk('↑', 'Yukarı taşı', () => { if (i > 0) pageOp(() => api.movePage(i, i - 1)); });
      mk('↓', 'Aşağı taşı', () => { if (i < S.doc.pageCount - 1) pageOp(() => api.movePage(i, i + 1)); });
      mk('+', 'Buradan sonra PDF ekle', () => pageOp(() => api.insertPdf(i + 1)));
      mk('✕', 'Sayfayı sil', () => { if (S.doc.pageCount > 1 && confirm('Sayfa ' + (i + 1) + ' silinsin mi?')) pageOp(() => api.deletePage(i)); });
      t.append(im, n, act);
      t.onclick = () => gotoPage(i);
      host.append(t);
    });
    // kucuk resimleri sirayla yukle
    for (let i = 0; i < S.doc.pageCount; i++) {
      if (my !== thumbToken) return;
      await updateThumb(i, true);
    }
  }
  async function updateThumb(i, force) {
    const t = $('#thumbs').children[i];
    if (!t) return;
    const im = t.querySelector('.timg');
    try {
      const r = await api.render(i, (140 * (window.devicePixelRatio || 1) * 1.6) / S.doc.sizes[i].width, 'jpeg');
      const url = URL.createObjectURL(new Blob([r.data], { type: 'image/jpeg' }));
      const old = im.dataset.url;
      im.style.backgroundImage = `url(${url})`; im.dataset.url = url;
      if (old) URL.revokeObjectURL(old);
    } catch (e) { /* yoksay */ }
  }

  async function pageOp(fn) {
    commitEditSync();
    await guarded(async () => {
      const info = await fn();
      if (!info) return;
      setDirty(true);
      refreshDoc(info);
    }, 'İşleniyor...');
  }
  function commitEditSync() { if (S.editing) cancelEdit(); }
  async function refreshOverlays() {
    for (let i = 0; i < S.pages.length; i++) {
      const p = S.pages[i];
      if (!p.rendered || !p.lines) continue;
      if (S.tool === 'para' && !p.paras) {
        try { p.paras = await api.paragraphs(i); } catch (e) { p.paras = []; }
      }
      drawOverlay(i);
    }
  }

  function gotoPage(i) {
    const p = S.pages[i]; if (!p) return;
    p.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function trackCurrent() {
    const sc = $('#scroller');
    const mid = sc.scrollTop + sc.clientHeight / 3;
    let best = 0;
    for (let i = 0; i < S.pages.length; i++) {
      if (S.pages[i].el.offsetTop <= mid) best = i; else break;
    }
    if (best !== S.cur) {
      S.cur = best;
      document.querySelectorAll('.thumb').forEach((t) => t.classList.toggle('cur', +t.dataset.i === best));
      const th = $('#thumbs').children[best]; if (th) th.scrollIntoView({ block: 'nearest' });
      if (S.pages[best] && S.pages[best].lines) checkScanned(best); else $('#banner').hidden = true;
    }
  }

  // ---- yakinlastirma ---------------------------------------------------------------
  let zoomTimer;
  function setZoom(z) {
    z = Math.max(0.2, Math.min(4, z));
    if (!S.doc || Math.abs(z - S.zoom) < 0.001) return;
    commitEditSync();
    const sc = $('#scroller');
    const ratio = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
    S.zoom = z;
    $('#zoomLabel').textContent = Math.round(z * 100) + '%';
    S.pages.forEach((p, i) => {
      const ds = devSize(i);
      p.el.style.width = ds.cssW + 'px';
      p.el.style.height = ds.cssH + 'px';
      p.overlay.innerHTML = '';
    });
    emit('zoom');
    sc.scrollTop = ratio * sc.scrollHeight;
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => {
      S.pages.forEach((p, i) => { if (p.rendered) { p.token++; renderPage(i); } });
    }, 160);
  }
  function fitWidth() {
    if (!S.doc) return;
    const maxW = Math.max(...S.doc.sizes.map((s) => s.width));
    setZoom(($('#scroller').clientWidth - 70) / maxW);
  }

  // ---- OCR -------------------------------------------------------------------------
  async function runOcr(mode) {
    if (!S.doc) return;
    commitEditSync();
    const targets = mode === 'all' ? [...Array(S.doc.pageCount).keys()] : [S.cur];
    busy('OCR hazırlanıyor (ilk seferde dil dosyaları yükleniyor)...');
    try {
      let total = 0;
      for (let k = 0; k < targets.length; k++) {
        $('#busyText').textContent = `Yazı tanınıyor: sayfa ${targets[k] + 1} (${k + 1}/${targets.length})`;
        const r = await api.ocr(targets[k], ['tur', 'eng']);
        total += r.count;
        S.doc = { ...S.doc, ...r };
        updateUi(r);
        await renderPage(targets[k]);
      }
      setDirty(true);
      toast(total ? `${total} satır yazı tanındı. Artık tıklayıp düzeltebilirsin.` : 'Yazı bulunamadı.');
      $('#banner').hidden = true;
    } catch (e) { toast(e.message, true); }
    finally { unbusy(); }
  }

  // ---- kaydet / geri al ----------------------------------------------------------------
  async function save(as) {
    if (!S.doc) return;
    commitEditSync();
    await guarded(async () => {
      let r = as ? await api.saveAs() : await api.save();
      if (r && r.needSaveAs) r = await api.saveAs();
      if (!r) return;
      if (r.exported) { toast(r.message || 'Kaydedildi'); return; }
      if (r.viaWord) {
        const w = window.__word && await window.__word.exportDocx(r.html, r.filePath);
        toast(w ? 'Word belgesi kaydedildi: ' + w.name : 'Word belgesi kaydedilemedi', !w);
        return;
      }
      S.doc = { ...S.doc, ...r };
      $('#docname').textContent = r.name;
      document.title = r.name + ' — PDF-TURKİSHMAFİABOSS';
      setDirty(false);
      renderTabs();
      toast('Kaydedildi: ' + r.name);
    }, 'Kaydediliyor...');
  }
  async function undoRedo(kind) {
    if (!S.doc) return;
    commitEditSync();
    await guarded(async () => {
      const r = kind === 'undo' ? await api.undo() : await api.redo();
      if (!r.ok) return;
      S.doc = { ...S.doc, ...r };
      updateUi(r);
      setDirty(true);
      for (let i = 0; i < S.pages.length; i++) {
        const p = S.pages[i];
        if (p.rendered) { p.token++; renderPage(i); }
      }
      emit('undone');
      // sayfa boyutlari degismis olabilir
      buildThumbs();
    });
  }

  // ---- olaylar --------------------------------------------------------------------------
  // Aç penceresi dosya seçince kapanmaz, aynı klasörde yeniden açılır; yalnız çarpı/İptal ile kapanır
  let picking = false, lastDir = null;
  async function pickAndOpen() {
    if (picking) return;
    picking = true;
    try {
      for (;;) {
        const files = await guarded(() => api.pickFiles(lastDir));
        if (!files || !files.length) break;
        lastDir = files[0].replace(/[\\/][^\\/]*$/, '');
        for (const f of files) openPath(f);
      }
    } finally { picking = false; }
  }

  function init() {
    $('#btnOpen').onclick = pickAndOpen;
    $('#btnOpen2').onclick = pickAndOpen;
    $('#btnSave').onclick = () => save(false);
    $('#btnSaveAs').onclick = () => save(true);
    $('#btnUndo').onclick = () => undoRedo('undo');
    $('#btnRedo').onclick = () => undoRedo('redo');
    $('#zoomIn').onclick = () => setZoom(S.zoom * 1.15);
    $('#zoomOut').onclick = () => setZoom(S.zoom / 1.15);
    $('#zoomLabel').onclick = fitWidth;
    $('#btnTheme').onclick = () => {
      const r = document.documentElement;
      const t = r.dataset.theme === 'light' ? 'dark' : 'light';
      r.dataset.theme = t;
      try { localStorage.setItem('theme', t); } catch (e) { /* yoksay */ }
      api.setTheme(t).catch(() => {});
    };
    try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* yoksay */ }
    api.setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark').catch(() => {});
    document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('.tabmenu')) closeTabMenu(); });
    window.addEventListener('blur', closeTabMenu);
    $('#tabbar').addEventListener('wheel', (ev) => { if (ev.deltaY) { ev.currentTarget.scrollLeft += ev.deltaY; ev.preventDefault(); } }, { passive: false });

    document.querySelectorAll('#tools .btn').forEach((b) => {
      b.onclick = () => {
        S.tool = b.dataset.tool;
        document.querySelectorAll('#tools .btn').forEach((x) => x.classList.toggle('active', x === b));
        $('#pages').className = 'tool-' + S.tool;
        commitEditSync();
        refreshOverlays();
        $('#fmtbar').hidden = S.tool === 'annot';
        $('#annobar').hidden = S.tool !== 'annot';
        emit('tool');
      };
    });

    $('#btnOcr').onclick = (ev) => {
      const m = $('#ocrmenu'); const r = ev.currentTarget.getBoundingClientRect();
      m.style.left = r.left + 'px'; m.style.top = r.bottom + 4 + 'px'; m.hidden = !m.hidden; ev.stopPropagation();
    };
    $('#ocrmenu').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      $('#ocrmenu').hidden = true; runOcr(b.dataset.ocr);
    });
    document.addEventListener('click', () => { $('#ocrmenu').hidden = true; });

    $('#scroller').addEventListener('scroll', trackCurrent, { passive: true });
    $('#scroller').addEventListener('wheel', (ev) => {
      if (ev.ctrlKey) { ev.preventDefault(); setZoom(S.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)); }
    }, { passive: false });

    document.addEventListener('keydown', (ev) => {
      const ctrl = ev.ctrlKey || ev.metaKey;
      const typing = ev.target && ev.target.tagName === 'INPUT';
      if (ctrl && ev.key.toLowerCase() === 'o') { ev.preventDefault(); pickAndOpen(); }
      else if (ctrl && ev.key.toLowerCase() === 's') { ev.preventDefault(); save(ev.shiftKey); }
      else if (ctrl && ev.key.toLowerCase() === 'z' && !typing) { ev.preventDefault(); undoRedo('undo'); }
      else if (ctrl && ev.key.toLowerCase() === 'y' && !typing) { ev.preventDefault(); undoRedo('redo'); }
      else if (ctrl && (ev.key === '+' || ev.key === '=')) { ev.preventDefault(); setZoom(S.zoom * 1.15); }
      else if (ctrl && ev.key === '-') { ev.preventDefault(); setZoom(S.zoom / 1.15); }
      else if (ctrl && ev.key === '0') { ev.preventDefault(); fitWidth(); }
      else if (ctrl && ev.key.toLowerCase() === 'w') { ev.preventDefault(); if (S.active) closeTab(S.active); }
      else if (ev.key === 'Escape') closeTabMenu();
      else if (ctrl && ev.key === 'Tab' && S.tabs.length > 1) {
        ev.preventDefault();
        const i = S.tabs.indexOf(S.active);
        const n = S.tabs.length;
        switchTab(S.tabs[(i + (ev.shiftKey ? n - 1 : 1)) % n]);
      }
    });

    window.addEventListener('dragover', (ev) => { ev.preventDefault(); if (!S.dragTab) document.body.classList.add('dragging'); });
    window.addEventListener('dragleave', (ev) => { if (!ev.relatedTarget) document.body.classList.remove('dragging'); });
    window.addEventListener('drop', (ev) => {
      ev.preventDefault(); document.body.classList.remove('dragging');
      (async () => { for (const f of ev.dataTransfer.files) if (OPENABLE_RE.test(f.name)) await openPath(api.pathOf(f)); })();
    });
    window.addEventListener('resize', () => { if (S.editing) cancelEdit(); });

    api.onOpenPath(openPath);
    api.fonts().then((list) => {
      S.fonts = list;
      const sel = $('#fFamily');
      sel.innerHTML = '<option value="">(otomatik)</option>' + list.map((f) => `<option value="${f}" style="font-family:'${f}'">${f}</option>`).join('');
    }).catch(() => {});
    bindFormat();
    renderTabs();
  }

  window.__ps = {
    pageBg,
    S, $, api, hooks, on, emit, toast, guarded, renderPage, openBlank, addBlankPage, setDirty, updateUi, commitEditSync, openPath, switchTab,
    async afterMutation(i, info) {
      S.doc = { ...S.doc, ...info };
      updateUi(info);
      setDirty(true);
      await renderPage(i);
    },
  };

  init();
})();
