// "Yeni" düğmesi: boş belge / sayfa (çizgili, kareli, noktalı) ve Paint tuvali
(() => {
  'use strict';
  const P = window.__ps;
  if (!P) return;
  const { S, $ } = P;

  const STYLES = [
    ['blank', 'Boş', 'Düz beyaz sayfa'],
    ['lined', 'Çizgili', 'Defter gibi çizgili'],
    ['grid', 'Kareli', '5 mm kareli'],
    ['dots', 'Noktalı', 'Noktalı (bullet journal)'],
    ['paint', 'Paint', 'Geniş boş tuval, çizim araçları açık gelir'],
  ];
  const st = { style: 'blank', paper: 'a4', landscape: false };

  const css = document.createElement('style');
  css.textContent = `
    .ndmenu { position: fixed; z-index: 60; width: 300px; padding: 12px; background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 10px; box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 10px; }
    .ndmenu h4 { margin: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
    .ndmenu .ndrow { display: flex; gap: 6px; flex-wrap: wrap; }
    .ndmenu .ndopt { flex: 1 1 auto; min-width: 52px; height: 52px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border: 1px solid var(--line); background: var(--panel2); border-radius: 8px; cursor: pointer; color: var(--text); font-size: 12px; }
    .ndmenu .ndopt:hover { background: var(--hover); }
    .ndmenu .ndopt.on { border-color: var(--accent); color: var(--accent); }
    .ndmenu .ndprev { width: 26px; height: 22px; background: #fff; border: 1px solid var(--line); border-radius: 2px; }
    .ndmenu .ndsmall { height: 28px; flex: 1; border: 1px solid var(--line); background: var(--panel2); border-radius: 7px; cursor: pointer; color: var(--text); }
    .ndmenu .ndsmall.on { border-color: var(--accent); color: var(--accent); }
    .ndmenu .ndgo { height: 32px; border: 1px solid var(--line); background: var(--panel2); border-radius: 7px; cursor: pointer; color: var(--text); }
    .ndmenu .ndgo.primary { background: var(--accent); color: #fff; border-color: transparent; }
    .ndmenu .ndgo:disabled { opacity: .4; cursor: default; }
    .ndmenu .ndnote { font-size: 11px; color: var(--muted); }
  `;
  document.head.append(css);

  let menu = null;
  const close = () => { if (menu) { menu.remove(); menu = null; } };
  const canAdd = () => !!(S.active && S.doc && S.doc.pageCount && S.doc.sizes);

  function preview(el, style) {
    const bg = {
      lined: 'repeating-linear-gradient(#fff 0 4px, #9ab 4px 5px)',
      grid: 'linear-gradient(#bcd 1px, transparent 1px) 0 0/5px 5px, linear-gradient(90deg, #bcd 1px, transparent 1px) 0 0/5px 5px, #fff',
      dots: 'radial-gradient(#789 0.7px, transparent 0.8px) 0 0/5px 5px, #fff',
    }[style];
    if (bg) el.style.background = bg;
  }

  function build(btn) {
    close();
    const m = document.createElement('div');
    m.className = 'ndmenu';
    const title = (t) => { const h = document.createElement('h4'); h.textContent = t; return h; };
    const row = () => { const d = document.createElement('div'); d.className = 'ndrow'; return d; };

    const styles = row();
    const paperRow = row();
    const note = document.createElement('div'); note.className = 'ndnote';
    const sync = () => {
      styles.querySelectorAll('.ndopt').forEach((b) => b.classList.toggle('on', b.dataset.s === st.style));
      paperRow.querySelectorAll('.ndsmall').forEach((b) => b.classList.toggle('on', b.dataset.v === (b.dataset.k === 'paper' ? st.paper : (st.landscape ? 'l' : 'p'))));
      paperRow.style.display = st.style === 'paint' ? 'none' : '';
      note.textContent = (STYLES.find((x) => x[0] === st.style) || [])[2] || '';
    };
    for (const [id, label] of STYLES) {
      const b = document.createElement('button'); b.className = 'ndopt'; b.dataset.s = id;
      const pv = document.createElement('div'); pv.className = 'ndprev'; preview(pv, id);
      if (id === 'paint') { pv.style.width = '34px'; pv.style.height = '22px'; }
      b.append(pv, document.createTextNode(label));
      b.onclick = () => { st.style = id; sync(); };
      styles.append(b);
    }
    for (const [k, v, label] of [['paper', 'a4', 'A4'], ['paper', 'a5', 'A5'], ['paper', 'letter', 'Letter'], ['dir', 'p', 'Dikey'], ['dir', 'l', 'Yatay']]) {
      const b = document.createElement('button'); b.className = 'ndsmall'; b.dataset.k = k; b.dataset.v = v; b.textContent = label;
      b.onclick = () => { if (k === 'paper') st.paper = v; else st.landscape = v === 'l'; sync(); };
      paperRow.append(b);
    }

    const go = document.createElement('button'); go.className = 'ndgo primary'; go.textContent = 'Yeni belge oluştur';
    const add = document.createElement('button'); add.className = 'ndgo'; add.textContent = 'Açık belgeye sayfa ekle';
    add.disabled = !canAdd();
    const opts = () => ({ style: st.style, paper: st.paper, landscape: st.landscape });
    go.onclick = async () => {
      const o = opts(); close();
      const ok = await P.openBlank(o);
      if (ok && o.style === 'paint') openPaintTools();
    };
    add.onclick = async () => {
      const o = opts(); close();
      await P.addBlankPage(o);
      if (o.style === 'paint') openPaintTools();
    };

    m.append(title('Sayfa türü'), styles, paperRow, note, go, add);
    document.body.append(m);
    const r = btn.getBoundingClientRect();
    m.style.top = r.bottom + 6 + 'px';
    m.style.left = Math.max(6, Math.min(r.left, innerWidth - m.offsetWidth - 6)) + 'px';
    menu = m;
    sync();
  }

  // Paint: Açıklama araçlarını aç, kalemi seç
  function openPaintTools() {
    const a = document.querySelector('#tools [data-tool=annot]');
    if (a) a.click();
    setTimeout(() => { const k = document.querySelector('#atools .tbtn[data-t=ink]'); if (k) k.click(); }, 50);
  }

  function init() {
    const open = $('#btnOpen');
    if (!open || document.getElementById('btnNew')) return;
    const b = document.createElement('button');
    b.id = 'btnNew'; b.className = 'btn'; b.textContent = 'Yeni';
    b.title = 'Yeni boş belge: çizgili, kareli, noktalı, Paint tuvali';
    open.parentNode.insertBefore(b, open);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); if (menu) close(); else build(b); });
  }
  document.addEventListener('click', (ev) => { if (menu && !ev.target.closest('.ndmenu')) close(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
  window.addEventListener('blur', close);
  init();
})();
