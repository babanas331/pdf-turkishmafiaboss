(() => {
  const P = window.__ps;
  const { S, $, api } = P;

  const F = { open: false, hits: [], cur: -1, truncated: false, token: 0, timer: null, last: '' };
  const input = $('#findinput');
  const bar = $('#findbar');

  const countText = () => {
    if (!input.value.trim()) return '';
    if (F.busy) return 'Aranıyor...';
    if (!F.hits.length) return 'Sonuç yok';
    return (F.cur + 1) + ' / ' + F.hits.length + (F.truncated ? '+' : '');
  };
  function updateCount() {
    $('#findcount').textContent = countText();
    input.classList.toggle('none', !!input.value.trim() && !F.busy && !F.hits.length);
  }

  // ---- vurgular ---------------------------------------------------------------
  // Dikdortgenler sayfa boyutuna gore yuzde olarak yazilir; yakinlastirmada yeniden cizim gerekmez.
  function clearLayers() {
    document.querySelectorAll('.flayer').forEach((l) => l.remove());
  }
  function drawAll() {
    clearLayers();
    if (!F.open || !S.doc) return;
    const byPage = new Map();
    F.hits.forEach((h, k) => {
      if (!byPage.has(h.page)) byPage.set(h.page, []);
      byPage.get(h.page).push(k);
    });
    for (const [pg, ks] of byPage) {
      const p = S.pages[pg]; const sz = S.doc.sizes[pg];
      if (!p || !sz) continue;
      const layer = document.createElement('div');
      layer.className = 'flayer';
      for (const k of ks) {
        for (const r of F.hits[k].rects) {
          const d = document.createElement('div');
          d.className = 'fhit' + (k === F.cur ? ' cur' : '');
          d.dataset.k = k;
          d.style.left = (r[0] / sz.width * 100) + '%';
          d.style.top = (r[1] / sz.height * 100) + '%';
          d.style.width = ((r[2] - r[0]) / sz.width * 100) + '%';
          d.style.height = ((r[3] - r[1]) / sz.height * 100) + '%';
          layer.append(d);
        }
      }
      p.el.append(layer);
    }
  }
  function markCurrent() {
    document.querySelectorAll('.fhit.cur').forEach((d) => d.classList.remove('cur'));
    document.querySelectorAll('.fhit[data-k="' + F.cur + '"]').forEach((d) => d.classList.add('cur'));
  }

  function scrollToCurrent() {
    const h = F.hits[F.cur];
    if (!h) return;
    const p = S.pages[h.page]; if (!p) return;
    const r = h.rects[0];
    const z = S.zoom;
    const sc = $('#scroller');
    const y = p.el.offsetTop + r[1] * z;
    const x = p.el.offsetLeft + r[0] * z;
    if (y < sc.scrollTop + 60 || y > sc.scrollTop + sc.clientHeight - 110) sc.scrollTop = Math.max(0, y - sc.clientHeight / 3);
    if (x < sc.scrollLeft + 20 || x > sc.scrollLeft + sc.clientWidth - 80) sc.scrollLeft = Math.max(0, x - sc.clientWidth / 3);
  }

  // ---- arama ------------------------------------------------------------------
  async function run(opts = {}) {
    const my = ++F.token;
    const q = input.value;
    if (!S.doc || !q.trim()) {
      F.hits = []; F.cur = -1; F.truncated = false; F.busy = false;
      drawAll(); updateCount();
      return;
    }
    F.busy = true; updateCount();
    let res;
    try { res = await api.search(q, $('#findexact').checked); }
    catch (e) { if (my === F.token) { F.busy = false; P.toast(e.message || String(e), true); updateCount(); } return; }
    if (my !== F.token) return;
    F.busy = false;
    F.hits = res.hits; F.truncated = res.truncated;
    if (!F.hits.length) F.cur = -1;
    else if (opts.keep != null) F.cur = Math.min(opts.keep, F.hits.length - 1);
    else {
      const i = F.hits.findIndex((h) => h.page >= S.cur);
      F.cur = i === -1 ? 0 : i;
    }
    drawAll(); updateCount();
    if (opts.scroll !== false) scrollToCurrent();
  }
  const runSoon = (opts) => { clearTimeout(F.timer); F.timer = setTimeout(() => run(opts), 180); };

  function step(d) {
    if (!F.hits.length) { run(); return; }
    F.cur = (F.cur + d + F.hits.length) % F.hits.length;
    markCurrent(); updateCount(); scrollToCurrent();
  }

  function openBar() {
    if (!S.doc) return;
    bar.hidden = false; F.open = true;
    input.focus(); input.select();
    if (input.value.trim() && !F.hits.length) run();
    else drawAll();
  }
  function closeBar() {
    F.open = false; bar.hidden = true;
    clearTimeout(F.timer); F.token++;
    F.hits = []; F.cur = -1; F.busy = false;
    clearLayers(); updateCount();
  }

  input.addEventListener('input', () => runSoon());
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(F.timer); if (F.last !== input.value + $('#findexact').checked || !F.hits.length) { F.last = input.value + $('#findexact').checked; run(); } else step(ev.shiftKey ? -1 : 1); }
    else if (ev.key === 'Escape') { ev.preventDefault(); closeBar(); }
  });
  $('#findexact').addEventListener('change', () => run());
  $('#findnext').onclick = () => step(1);
  $('#findprev').onclick = () => step(-1);
  $('#findclose').onclick = closeBar;

  document.addEventListener('keydown', (ev) => {
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl && ev.key.toLowerCase() === 'f') { ev.preventDefault(); openBar(); }
    else if (ev.key === 'F3' && F.open) { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); }
  });

  P.on('pagesBuilt', drawAll);
  P.on('tabSwitched', () => { if (F.open) { if (S.doc) run({ scroll: false }); else closeBar(); } });
  P.on('docChanged', () => { if (F.open && input.value.trim()) runSoon({ keep: Math.max(0, F.cur), scroll: false }); });
  P.on('undone', () => { if (F.open && input.value.trim()) runSoon({ keep: Math.max(0, F.cur), scroll: false }); });
})();
