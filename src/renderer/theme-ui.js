// Tema seçici: aydınlık/karanlık + vurgu rengi + açılış ekranı fotoğrafı (tek simgeden açılan küçük pencere)
(() => {
  'use strict';
  const root = document.documentElement;
  const COLORS = [
    ['Varsayılan', null], ['Mavi', '#2f7df6'], ['Yeşil', '#1f9d55'], ['Kırmızı', '#d9483b'],
    ['Turuncu', '#e8801a'], ['Pembe', '#d6409f'], ['Turkuaz', '#14a3a8'], ['Mor', '#8b5cf6'],
  ];
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('');
  }
  function applyAccent(hex) {
    const s = root.style;
    if (!hex) { s.removeProperty('--accent'); s.removeProperty('--accent-2'); s.removeProperty('--hl'); return; }
    const n = parseInt(hex.slice(1), 16);
    s.setProperty('--accent', hex);
    s.setProperty('--accent-2', shade(hex, 0.82));
    s.setProperty('--hl', `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},.18)`);
  }
  function applyPhoto(url) {
    if (url) root.style.setProperty('--bgimg', `url("${url}")`); else root.style.removeProperty('--bgimg');
  }
  function setMode(t) {
    root.dataset.theme = t;
    set('theme', t);
    if (window.api && window.api.setTheme) window.api.setTheme(t).catch(() => {});
  }

  applyAccent(get('accent'));
  applyPhoto(get('bgphoto'));

  const css = document.createElement('style');
  css.textContent = `
    .thmenu { position: fixed; z-index: 60; width: 250px; padding: 12px; background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 10px; box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 10px; }
    .thmenu h4 { margin: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
    .thmenu .throw { display: flex; gap: 6px; flex-wrap: wrap; }
    .thmenu .thmode { flex: 1; height: 30px; border: 1px solid var(--line); background: var(--panel2); border-radius: 7px; cursor: pointer; color: var(--text); }
    .thmenu .thmode.on { border-color: var(--accent); color: var(--accent); }
    .thmenu .thc { width: 26px; height: 26px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; outline: 1px solid var(--line); padding: 0; }
    .thmenu .thc.on { border-color: var(--text); }
    .thmenu .thc.def { background: conic-gradient(#7d86ff, #5b5bd6, #7d86ff); }
    .thmenu .thbtn { flex: 1; height: 30px; border: 1px solid var(--line); background: var(--panel2); border-radius: 7px; cursor: pointer; color: var(--text); }
    .thmenu .thbtn:hover, .thmenu .thmode:hover { background: var(--hover); }
    .thmenu .thnote { font-size: 11px; color: var(--muted); }
  `;
  document.head.append(css);

  let menu = null;
  const close = () => { if (menu) { menu.remove(); menu = null; } };

  // büyük fotoğrafı küçültüp saklar (yer tasarrufu)
  function loadPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.85));
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Fotoğraf okunamadı')); };
      im.src = url;
    });
  }

  function build(btn) {
    close();
    const m = document.createElement('div');
    m.className = 'thmenu';
    const row = (cls) => { const d = document.createElement('div'); d.className = 'throw' + (cls ? ' ' + cls : ''); return d; };
    const title = (t) => { const h = document.createElement('h4'); h.textContent = t; return h; };

    const modes = row();
    const mkMode = (label, t) => {
      const b = document.createElement('button'); b.className = 'thmode'; b.textContent = label;
      b.classList.toggle('on', (root.dataset.theme === 'light') === (t === 'light'));
      b.onclick = () => { setMode(t); modes.querySelectorAll('.thmode').forEach((x) => x.classList.toggle('on', x === b)); };
      return b;
    };
    modes.append(mkMode('Karanlık', 'dark'), mkMode('Aydınlık', 'light'));

    const cols = row();
    const cur = get('accent');
    for (const [name, hex] of COLORS) {
      const b = document.createElement('button');
      b.className = 'thc' + (hex ? '' : ' def') + ((hex || null) === (cur || null) ? ' on' : '');
      if (hex) b.style.background = hex;
      b.title = name;
      b.onclick = () => { set('accent', hex); applyAccent(hex); cols.querySelectorAll('.thc').forEach((x) => x.classList.toggle('on', x === b)); };
      cols.append(b);
    }

    const ph = row();
    const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    const add = document.createElement('button'); add.className = 'thbtn'; add.textContent = 'Fotoğraf ekle';
    const del = document.createElement('button'); del.className = 'thbtn'; del.textContent = 'Fotoğrafı kaldır';
    const note = document.createElement('div'); note.className = 'thnote';
    note.textContent = 'Fotoğraf, belge açık değilken arkada görünür.';
    add.onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files && file.files[0]; if (!f) return;
      try {
        const d = await loadPhoto(f);
        if (!set('bgphoto', d)) { note.textContent = 'Fotoğraf kaydedilemedi (çok büyük).'; return; }
        applyPhoto(d); note.textContent = 'Fotoğraf değişti.';
      } catch (e) { note.textContent = e.message; }
    };
    del.onclick = () => { set('bgphoto', null); applyPhoto(null); note.textContent = 'Varsayılan arka plan geri geldi.'; };
    ph.append(add, del, file);

    m.append(title('Mod'), modes, title('Uygulama rengi'), cols, title('Açılış ekranı fotoğrafı'), ph, note);
    document.body.append(m);
    const r = btn.getBoundingClientRect();
    m.style.top = r.bottom + 6 + 'px';
    m.style.left = Math.max(6, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 6)) + 'px';
    menu = m;
  }

  // eski aç/kapa davranışının yerine açılır pencere
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('#btnTheme');
    if (b) { ev.stopImmediatePropagation(); ev.preventDefault(); if (menu) close(); else build(b); return; }
    if (menu && !ev.target.closest('.thmenu')) close();
  }, true);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
  window.addEventListener('blur', close);
})();
