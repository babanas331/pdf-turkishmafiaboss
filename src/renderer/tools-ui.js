// Okuma araçları: Çevir / Özet / Oku düğmeleri + yan panel, sağ tık "Araştır" (kelimenin anlamı)
// Uygulamanın geri kalanına dokunmaz; yalnız kendi düğmelerini ve paneli ekler.
(() => {
  const ps = window.__ps;
  const tapi = window.api && window.api.tools;
  if (!ps || !tapi) return;
  const { S, $, api } = ps;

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
  const guessLang = (t) => {
    const s = String(t || '').slice(0, 3000);
    const n = (s.match(/[çğıöşüÇĞİÖŞÜ]/g) || []).length;
    return n / Math.max(1, s.length) > 0.008 ? 'tr' : 'en';
  };

  // ---- sesli okuma (internet gerekir) -------------------------------------------------
  // Ses, <audio> yerine Web Audio ile çalınır: sayfanın CSP'si blob: medyayı engelliyor
  const P = { run: 0, audio: null, label: null, ctx: null };
  const audioCtx = () => { if (!P.ctx) P.ctx = new AudioContext(); return P.ctx; };
  function chunksOf(text, max = 180) {
    const out = [];
    for (const para of String(text).split(/\n+/)) {
      const sents = para.match(/[^.!?;:]+[.!?;:]*\s*/g) || [para];
      let cur = '';
      for (const s of sents) {
        if (s.length > max) {
          if (cur.trim()) out.push(cur.trim());
          cur = '';
          const words = s.split(/\s+/);
          let w = '';
          for (const x of words) { if ((w + ' ' + x).length > max) { out.push(w.trim()); w = x; } else w += ' ' + x; }
          if (w.trim()) out.push(w.trim());
        } else if ((cur + s).length > max) { out.push(cur.trim()); cur = s; } else cur += s;
      }
      if (cur.trim()) out.push(cur.trim());
    }
    return out.filter((x) => /[\p{L}\p{N}]/u.test(x));
  }
  function stopSpeak() {
    P.run++;
    if (P.audio) { const a = P.audio; P.audio = null; try { a.stop(); } catch (e) { /* yoksay */ } }
    updateSpeakBtns();
  }
  const speaking = () => P.audio !== null || P.busy;
  async function speak(text, lang) {
    stopSpeak();
    const parts = chunksOf(text);
    if (!parts.length) { toast('Okunacak metin yok.', true); return; }
    const run = ++P.run;
    P.busy = true; updateSpeakBtns();
    const ac = audioCtx();
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const load = (i) => api.tools.tts(parts[i], lang).then((b) => ac.decodeAudioData(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
    let next = load(0);
    try {
      for (let i = 0; i < parts.length; i++) {
        const buf = await next;
        if (run !== P.run) return;
        next = i + 1 < parts.length ? load(i + 1) : null;
        if (next) next.catch(() => {}); // hata sırası gelince yakalanır
        await new Promise((res) => {
          const a = ac.createBufferSource();
          a.buffer = buf;
          a.connect(ac.destination);
          P.audio = a; P.busy = false; updateSpeakBtns();
          a.onended = res;
          a.start();
        });
        if (run !== P.run) return;
      }
    } catch (e) {
      if (run === P.run) toast(e.message || String(e), true);
    } finally {
      if (run === P.run) { P.audio = null; P.busy = false; updateSpeakBtns(); }
    }
  }

  // ---- düğmeler -----------------------------------------------------------------------
  const btnTr = h('button', { class: 'btn', id: 'btnTrans', title: 'Sayfayı Türkçeye çevir', disabled: true, onclick: () => openPanel('tr') }, 'Çevir');
  const btnSum = h('button', { class: 'btn', id: 'btnSumm', title: 'Sayfanın veya belgenin özetini çıkar', disabled: true, onclick: () => openPanel('sum') }, 'Özet');
  const btnRead = h('button', { class: 'btn', id: 'btnRead', title: 'Bu sayfayı sesli oku (internet gerekir)', disabled: true, onclick: readPage }, 'Oku');
  const btnCnt = h('button', { class: 'btn', id: 'btnCount', title: 'Sözcük ve karakter sayısı (bu sayfa ve tüm belge)', disabled: true, onclick: showCounts }, 'Sözcük');
  const grp = h('div', { class: 'group' }, btnTr, btnSum, btnRead, btnCnt);
  const anchor = $('#btnOcr');
  if (anchor) anchor.before(grp); else $('#top').append(grp);
  function updateSpeakBtns() {
    btnRead.textContent = speaking() ? 'Durdur' : 'Oku';
    if (pan.speak) pan.speak.textContent = speaking() ? 'Durdur' : 'Sesli oku';
  }
  function syncEnabled() { for (const b of [btnTr, btnSum, btnRead, btnCnt]) b.disabled = !S.doc; }

  // ---- sözcük / karakter sayacı ---------------------------------------------------------
  const countWords = (t) => (String(t).match(/\S+/g) || []).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  async function showCounts() {
    if (!S.doc) return;
    const r = btnCnt.getBoundingClientRect();
    const body = h('div', { class: 'tbody' }, 'Sayılıyor...');
    const card = showCard(r.left, r.bottom, 'Sözcük sayısı', body);
    const doc = S.doc, cur = S.cur;
    const row = (label, words, chars, nospace) => h('div', { class: 'tmean' }, h('b', {}, label + ': '), words + ' sözcük', h('div', { class: 'tsub' }, chars + ' karakter (boşluklu) · ' + nospace + ' karakter (boşluksuz)'));
    try {
      let tw = 0, tc = 0, tn = 0, cw = 0, cc = 0, cn = 0;
      for (let i = 0; i < doc.pageCount; i++) {
        const t = await pageTextOf(i);
        if (!card.isConnected || S.doc !== doc) return;
        const w = countWords(t), c = t.replace(/\n/g, '').length, n = t.replace(/\s/g, '').length;
        tw += w; tc += c; tn += n;
        if (i === cur) { cw = w; cc = c; cn = n; }
      }
      body.textContent = '';
      body.append(row('Bu sayfa (' + (cur + 1) + ')', cw, cc, cn), row('Tüm belge', tw, tc, tn));
      if (!tw) body.append(h('div', { class: 'tsub' }, 'Metin bulunamadı. Taranmış sayfa olabilir; önce OCR yapın.'));
    } catch (e) { body.textContent = e.message || String(e); }
  }
  ps.on('tabSwitched', () => { syncEnabled(); stopSpeak(); if (pan.el && !pan.el.hidden && !S.doc) closePanel(); });
  syncEnabled();

  async function pageTextOf(i) { return String(await api.tools.pageText(i) || '').trim(); }
  async function readPage() {
    if (speaking()) { stopSpeak(); return; }
    if (!S.doc) return;
    const t = await ps.guarded(() => pageTextOf(S.cur));
    if (!t) { toast('Bu sayfada okunacak metin yok (taranmış olabilir, önce OCR yapın).', true); return; }
    speak(t, guessLang(t));
  }

  // ---- panel --------------------------------------------------------------------------
  const pan = { mode: null, token: 0, text: '', lang: 'tr' };
  function buildPanel() {
    if (pan.el) return;
    pan.title = h('div', { class: 'ttitle' });
    pan.scope = h('select', { title: 'Kapsam' }, h('option', { value: 'page' }, 'Bu sayfa'), h('option', { value: 'all' }, 'Tüm belge'));
    pan.size = h('select', { title: 'Özet uzunluğu' }, h('option', { value: 'short' }, 'Kısa'), h('option', { value: 'normal', selected: true }, 'Normal'), h('option', { value: 'long' }, 'Uzun'));
    pan.go = h('button', { class: 'btn primary', onclick: () => runPanel() }, 'Başlat');
    pan.stop = h('button', { class: 'btn', hidden: true, onclick: () => { pan.token++; setStatus('Durduruldu.'); setBusy(false); } }, 'Durdur');
    pan.status = h('div', { class: 'tstatus' });
    pan.out = h('div', { class: 'tout', tabindex: '0' });
    pan.speak = h('button', { class: 'btn', onclick: () => { if (speaking()) stopSpeak(); else if (pan.text) speak(pan.text, pan.lang); } }, 'Sesli oku');
    pan.copy = h('button', { class: 'btn', onclick: () => { if (pan.text) { navigator.clipboard.writeText(pan.text).then(() => toast('Kopyalandı'), () => toast('Kopyalanamadı', true)); } } }, 'Kopyala');
    pan.topdf = h('button', { class: 'btn', title: 'Bu metni düzenli bir PDF olarak yeni sekmede aç', onclick: () => panelToPdf() }, 'Yeni PDF olarak aç');
    pan.el = h('div', { id: 'tpanel', hidden: true },
      h('div', { class: 'thead' }, pan.title, h('button', { class: 'btn icon', title: 'Kapat', onclick: closePanel }, '✕')),
      h('div', { class: 'tctl' }, pan.scope, pan.size, pan.go, pan.stop),
      pan.status, pan.out,
      h('div', { class: 'tfoot' }, pan.speak, pan.copy, pan.topdf));
    document.body.append(pan.el);
  }
  function openPanel(mode) {
    buildPanel();
    pan.mode = mode;
    pan.title.textContent = mode === 'tr' ? 'Türkçeye çevir' : 'Özet';
    pan.size.hidden = mode !== 'sum';
    pan.el.hidden = false;
    const top = Math.round($('#scroller').getBoundingClientRect().top);
    pan.el.style.top = top + 'px';
    pan.out.textContent = '';
    pan.text = '';
    setStatus('');
    runPanel();
  }
  function closePanel() { if (pan.el) { pan.token++; pan.el.hidden = true; } }
  const setStatus = (t) => { if (pan.status) pan.status.textContent = t || ''; };
  const setBusy = (b) => { pan.go.disabled = b; pan.stop.hidden = !b; };

  async function collect(token, scope) {
    const pages = scope === 'all' ? [...Array(S.doc.pageCount).keys()] : [S.cur];
    const out = [];
    for (const i of pages) {
      if (token !== pan.token) return null;
      setStatus('Sayfa ' + (i + 1) + ' okunuyor...');
      const t = await pageTextOf(i);
      if (t) out.push({ i, t });
    }
    return out;
  }
  const modeNote = (m) => (m === 'online' ? 'İnternetle çevrildi' : m === 'local' ? 'Yerel modelle çevrildi (internet yok, kalite daha düşük olabilir)' : '');

  async function panelToPdf() {
    if (!pan.text) { toast('Önce özet ya da çeviri hazır olsun.', true); return; }
    const name = String((S.doc && S.doc.name) || 'Belge').replace(/\.pdf$/i, '');
    const sum = pan.mode === 'sum';
    const scope = pan.scope.value === 'all' ? 'tüm belge' : 'sayfa ' + (S.cur + 1);
    await ps.openBlank({ title: (sum ? 'Özet' : 'Türkçe çeviri') + ' – ' + name, kind: sum ? 'sum' : 'tr', text: pan.text, meta: name + ' (' + scope + ')' }, (o) => api.tools.toPdf(o));
  }

  async function runPanel() {
    if (!S.doc || !pan.mode) return;
    const token = ++pan.token;
    stopSpeak();
    pan.out.textContent = '';
    pan.text = '';
    setBusy(true);
    try {
      const pages = await collect(token, pan.scope.value);
      if (!pages) return;
      if (!pages.length) { setStatus('Metin bulunamadı. Taranmış sayfa olabilir; önce OCR ile yazıyı tanıyın.'); return; }
      let online = true;
      try { online = (await api.tools.status()).online !== false; } catch (e) { online = true; }
      if (pan.mode === 'tr' && !online) { setStatus('İnternete bağlı değilsiniz.'); toast('İnternete bağlı değilsiniz.', true); return; }
      if (pan.mode === 'tr') {
        const parts = [];
        let mode = '';
        for (const { i, t } of pages) {
          if (token !== pan.token) return;
          setStatus('Sayfa ' + (i + 1) + ' çevriliyor...');
          const r = await api.tools.translate(t);
          if (r.mode && r.mode !== 'none') mode = r.mode;
          const block = (pages.length > 1 ? '— Sayfa ' + (i + 1) + ' —\n' : '') + r.text + (r.note ? '\n(' + r.note + ')' : '');
          parts.push(block);
          pan.text = parts.join('\n\n');
          pan.out.textContent = pan.text;
        }
        pan.lang = 'tr';
        setStatus(modeNote(mode) || 'Hazır.');
      } else {
        const src = pages.map((p) => p.t).join('\n\n');
        const r = await api.tools.summarize(src, pan.size.value);
        let text = r.summary;
        let note = r.count + ' / ' + r.total + ' cümle seçildi.';
        const lang = guessLang(src);
        pan.out.textContent = text;
        if (lang !== 'tr' && !online) note += ' İnternete bağlı değilsiniz, Türkçeye çevrilmedi.';
        else if (lang !== 'tr') {
          setStatus('Özet Türkçeye çevriliyor...');
          try {
            const tr = await api.tools.translate(text);
            if (token !== pan.token) return;
            if (tr.mode !== 'none' && tr.text) { pan.orig = text; text = tr.text; note += ' ' + modeNote(tr.mode) + '.'; }
          } catch (e) { note += ' (Türkçeye çevrilemedi: ' + e.message + ')'; }
        }
        pan.text = text;
        pan.out.textContent = text;
        pan.lang = guessLang(text);
        setStatus(note);
      }
    } catch (e) {
      setStatus(e.message || String(e));
      toast(e.message || String(e), true);
    } finally {
      if (token === pan.token) setBusy(false);
    }
  }

  // ---- sağ tık: kelimeyi araştır -----------------------------------------------------------
  let hl = null;
  const clearHl = () => { if (hl) { hl.remove(); hl = null; } };
  function closeMenu() { const m = $('#tmenu'); if (m) m.remove(); clearHl(); }
  function closeCard() { const c = $('#tcard'); if (c) c.remove(); }
  const pageIndexAt = (target) => S.pages.findIndex((p) => p && p.el && p.el.contains(target));

  $('#pages').addEventListener('contextmenu', async (ev) => {
    if (!S.doc) return;
    const i = pageIndexAt(ev.target);
    if (i < 0) return;
    ev.preventDefault();
    closeMenu(); closeCard();
    const el = S.pages[i].el;
    const r = el.getBoundingClientRect();
    const x = (ev.clientX - r.left) / S.zoom, y = (ev.clientY - r.top) / S.zoom;
    let hit = null;
    try { hit = await api.tools.wordAt(i, x, y); } catch (e) { hit = null; }
    if (!hit || !hit.word) { toast('Burada bir kelime bulunamadı (taranmış sayfada önce OCR gerekir).', true); return; }
    hl = h('div', { class: 'wordhl' });
    const z = S.zoom;
    hl.style.cssText = `left:${hit.rect[0] * z - 1}px;top:${hit.rect[1] * z}px;width:${(hit.rect[2] - hit.rect[0]) * z + 2}px;height:${(hit.rect[3] - hit.rect[1]) * z}px`;
    el.append(hl);
    const m = h('div', { class: 'tabmenu', id: 'tmenu' },
      h('button', { onclick: () => { closeMenu(); research(hit, ev.clientX, ev.clientY); } }, 'Araştır: “' + hit.word + '”'),
      h('button', { onclick: () => { closeMenu(); quickTranslate(hit, ev.clientX, ev.clientY); } }, 'Türkçeye çevir'),
      h('button', { onclick: () => { closeMenu(); speak(hit.word, guessLang(hit.context)); } }, 'Sesli oku'));
    document.body.append(m);
    m.style.left = Math.max(4, Math.min(ev.clientX, innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(4, Math.min(ev.clientY, innerHeight - m.offsetHeight - 6)) + 'px';
  });
  document.addEventListener('mousedown', (ev) => {
    if (!ev.target.closest('#tmenu')) closeMenu();
    if (!ev.target.closest('#tcard')) closeCard();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { closeMenu(); closeCard(); } });
  window.addEventListener('blur', closeMenu);

  function showCard(x, y, title, body) {
    closeCard();
    const c = h('div', { id: 'tcard' },
      h('div', { class: 'thead' }, h('div', { class: 'ttitle' }, title), h('button', { class: 'btn icon', title: 'Kapat', onclick: closeCard }, '✕')),
      body);
    document.body.append(c);
    c.style.left = Math.max(6, Math.min(x, innerWidth - c.offsetWidth - 8)) + 'px';
    c.style.top = Math.max(6, Math.min(y + 8, innerHeight - c.offsetHeight - 8)) + 'px';
    return c;
  }
  async function research(hit, x, y) {
    const body = h('div', { class: 'tbody' }, 'Aranıyor...');
    showCard(x, y, hit.word, body);
    try {
      const r = await api.tools.define(hit.word, hit.context);
      body.textContent = '';
      const card = $('#tcard');
      if (!r.meanings || !r.meanings.length) { body.textContent = r.note || 'Anlam bulunamadı.'; return; }
      card.querySelector('.ttitle').textContent = r.word + (r.phonetic ? '  ' + r.phonetic : '');
      r.meanings.forEach((m, k) => {
        body.append(h('div', { class: 'tmean' },
          h('div', {}, h('b', {}, (k + 1) + '. '), m.pos ? h('i', { class: 'tpos' }, m.pos + ' ') : null, m.tr || m.text),
          m.tr && m.text ? h('div', { class: 'tsub' }, m.text) : null,
          m.example ? h('div', { class: 'tsub' }, 'Örnek: ' + m.example) : null));
      });
      body.append(h('div', { class: 'tsrc' }, 'Kaynak: ' + r.source));
      if (card) { card.style.top = Math.max(6, Math.min(parseFloat(card.style.top), innerHeight - card.offsetHeight - 8)) + 'px'; }
    } catch (e) { body.textContent = e.message || String(e); }
  }
  async function quickTranslate(hit, x, y) {
    const body = h('div', { class: 'tbody' }, 'Çevriliyor...');
    showCard(x, y, hit.word, body);
    try {
      const r = await api.tools.translate(hit.word);
      body.textContent = r.text + (r.note ? '  (' + r.note + ')' : '') + (r.mode === 'local' ? '  (yerel model)' : '');
    } catch (e) { body.textContent = e.message || String(e); }
  }

  window.__tools = { speak, stopSpeak, guessLang };
})();
