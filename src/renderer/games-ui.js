// "Oyun" düğmesi: can sıkıntısı için küçük oyunlar (koşu ve nişan poligonu). Harici dosya yok, hepsi canvas ile çizilir.
(() => {
  'use strict';
  const P = window.__ps;
  if (!P) return;
  const { $ } = P;
  const get = (k) => { try { return parseInt(localStorage.getItem(k), 10) || 0; } catch (e) { return 0; } };
  const put = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* yoksay */ } };

  const css = document.createElement('style');
  css.textContent = `
    #gmback { position: fixed; top: 0; right: 0; bottom: 0; width: 460px; z-index: 90; background: var(--panel); border-left: 1px solid var(--line); box-shadow: var(--shadow); display: flex; align-items: center; justify-content: center; overflow: auto; }
    #gmbox { color: var(--text); padding: 14px; max-width: 100%; display: flex; flex-direction: column; gap: 10px; align-items: center; }
    #gmgrip { position: absolute; left: 0; top: 0; bottom: 0; width: 7px; cursor: ew-resize; z-index: 2; }
    #gmgrip:hover { background: var(--accent); opacity: .5; }
    #gmbox .gmtop { align-self: stretch; display: flex; align-items: center; gap: 8px; }
    #gmbox .gmtop b { flex: 1; }
    #gmbox canvas { background: #101826; border-radius: 8px; display: block; max-width: 100%; max-height: calc(100vh - 140px); width: auto; height: auto; touch-action: none; }
    #gmbox .gmmenu { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
    #gmbox .gmbig { width: 150px; height: 100px; border: 1px solid var(--line); background: var(--panel2); border-radius: 10px; cursor: pointer; color: var(--text); font-size: 15px; }
    #gmbox .gmbig:hover { border-color: var(--accent); color: var(--accent); }
    #gmbox .gmhint { color: var(--muted); font-size: 12px; text-align: center; }
  `;
  document.head.append(css);

  let back = null, stop = null;
  const mainEl = () => document.getElementById('main');
  const layout = () => {
    if (!back) return;
    const m = mainEl(); const top = m ? Math.round(m.getBoundingClientRect().top) : 0;
    back.style.top = top + 'px';
    if (m) m.style.marginRight = back.offsetWidth + 'px';
    window.dispatchEvent(new Event('resize'));
  };
  const close = () => { if (stop) { stop(); stop = null; } if (back) { back.remove(); back = null; const m = mainEl(); if (m) m.style.marginRight = ''; window.dispatchEvent(new Event('resize')); } };

  function frame(title, onBack) {
    back.querySelector('#gmbox').replaceChildren();
    const box = back.querySelector('#gmbox');
    const top = document.createElement('div'); top.className = 'gmtop';
    const t = document.createElement('b'); t.textContent = title;
    const b1 = document.createElement('button'); b1.className = 'btn'; b1.textContent = onBack ? 'Menü' : '';
    b1.hidden = !onBack; if (onBack) b1.onclick = onBack;
    const x = document.createElement('button'); x.className = 'btn icon'; x.textContent = '✕'; x.title = 'Kapat (Esc)'; x.onclick = close;
    top.append(t, b1, x); box.append(top);
    return box;
  }

  function menu() {
    if (stop) { stop(); stop = null; }
    const box = frame('Can sıkıntısı');
    const row = document.createElement('div'); row.className = 'gmmenu';
    const mk = (label, fn) => { const b = document.createElement('button'); b.className = 'gmbig'; b.innerHTML = label; b.onclick = fn; return b; };
    row.append(
      mk('🦖 Dinozor<br><small>Chrome oyunu · rekor: ' + get('hs_dino') + '</small>', runner),
      mk('🎯 Nişan poligonu<br><small>30 sn · rekor: ' + get('hs_aim') + '</small>', aim),
      mk('🎰 Slot<br><small>oyun parasıyla · kasa: ' + (localStorage.getItem('slot_cash') || 100) + '</small>', slot));
    box.append(row);
  }

  // ---- 1) Dinozor oyunu (Chrome'daki gibi): kaktüslerden zıpla, kuşların altından eğil -----------------------------
  function runner() {
    const box = frame('Dinozor oyunu', menu);
    const W = 640, H = 200, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    cv.style.background = '#f7f7f7';
    const hint = document.createElement('div'); hint.className = 'gmhint';
    hint.textContent = 'Oyunun üstüne tıkla (PDF\'e dönmek için PDF\'e tıkla) · Boşluk / ↑ zıpla · ↓ eğil · Enter: yeniden başla';
    box.append(cv, hint);
    const g = cv.getContext('2d');
    const GY = 160, DX = 50;
    let s, raf = 0, last = 0;
    const reset = () => { s = { y: 0, vy: 0, duck: false, speed: 330, obs: [], gap: 0.9, dist: 0, dead: false, t: 0, clouds: [{ x: 120, y: 40 }, { x: 420, y: 60 }] }; };
    reset();
    const jump = () => { if (s.dead) { reset(); return; } if (s.y === 0) s.vy = 700; };
    const key = (e) => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') { jump(); e.preventDefault(); }
      else if (e.key === 'ArrowDown' || e.key === 's') { s.duck = true; if (s.y > 0) s.vy = Math.min(s.vy, -500); e.preventDefault(); }
      else if (e.key === 'Enter' && s.dead) reset();
    };
    const keyUp = (e) => { if (e.key === 'ArrowDown' || e.key === 's') s.duck = false; };
    cv.tabIndex = 0; cv.style.outline = 'none';
    cv.addEventListener('keydown', key);
    cv.addEventListener('keyup', keyUp);
    cv.addEventListener('pointerdown', () => { cv.focus(); jump(); });
    setTimeout(() => cv.focus(), 50);

    const box0 = () => (s.duck && s.y === 0 ? { x: DX, y: GY - 22, w: 44, h: 22 } : { x: DX + 4, y: GY - 40 - s.y, w: 30, h: 40 });
    function step(dt) {
      s.t += dt; s.speed = Math.min(780, 330 + s.t * 9); s.dist += s.speed * dt;
      if (s.y > 0 || s.vy > 0) { s.y += s.vy * dt; s.vy -= 2300 * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; } }
      s.gap -= dt;
      if (s.gap <= 0) {
        s.gap = 0.75 + Math.random() * 0.9 - Math.min(0.3, s.t * 0.004);
        const r = Math.random();
        if (r < 0.2 && s.t > 12) { const hy = [GY - 28, GY - 52, GY - 84][Math.floor(Math.random() * 3)]; s.obs.push({ k: 'bird', x: W + 20, y: hy, w: 40, h: 22 }); }
        else if (r < 0.6) s.obs.push({ k: 'cactus', x: W + 20, y: GY, w: 18, h: 36 });
        else if (r < 0.85) s.obs.push({ k: 'cactus', x: W + 20, y: GY, w: 26, h: 50 });
        else s.obs.push({ k: 'cactus', x: W + 20, y: GY, w: 52, h: 36 });
      }
      for (const o of s.obs) o.x -= (s.speed + (o.k === 'bird' ? 90 : 0)) * dt;
      s.obs = s.obs.filter((o) => o.x > -70);
      for (const c of s.clouds) { c.x -= 40 * dt; if (c.x < -60) { c.x = W + 40; c.y = 25 + Math.random() * 60; } }
      const b = box0();
      for (const o of s.obs) {
        const oy = o.k === 'bird' ? o.y : GY - o.h;
        if (b.x < o.x + o.w - 3 && b.x + b.w > o.x + 3 && b.y < oy + o.h - 2 && b.y + b.h > oy + 2) { s.dead = true; const sc = Math.floor(s.dist / 10); if (sc > get('hs_dino')) put('hs_dino', sc); }
      }
    }
    function draw() {
      g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#e4e4e4'; for (const c of s.clouds) { g.fillRect(c.x, c.y, 46, 12); g.fillRect(c.x + 10, c.y - 8, 26, 10); }
      g.fillStyle = '#535353'; g.fillRect(0, GY, W, 2);
      for (let x = -((s.dist | 0) % 60); x < W; x += 60) g.fillRect(x + 14, GY + 8, 6, 2);
      for (const o of s.obs) {
        if (o.k === 'cactus') { g.fillRect(o.x, GY - o.h, o.w, o.h); if (o.w > 20) { g.fillRect(o.x - 5, GY - o.h + 12, 5, 14); g.fillRect(o.x + o.w, GY - o.h + 8, 5, 14); } }
        else { const f = Math.floor(s.t * 8) % 2; g.fillRect(o.x, o.y + 8, 34, 8); g.fillRect(o.x + 28, o.y + 4, 12, 8); g.fillRect(o.x + 8, f ? o.y : o.y + 14, 16, 6); }
      }
      const b = box0(), leg = Math.floor(s.t * 12) % 2;
      g.fillStyle = s.dead ? '#a33' : '#535353';
      if (s.duck && s.y === 0) { g.fillRect(DX, GY - 22, 44, 14); g.fillRect(DX + 32, GY - 28, 14, 10); g.fillRect(DX + 6, GY - 8, 6, 8); g.fillRect(DX + 24, GY - 8, 6, 8); }
      else {
        const y = GY - 40 - s.y;
        g.fillRect(DX + 12, y + 14, 22, 18); g.fillRect(DX + 20, y, 20, 18); g.fillRect(DX + 36, y + 6, 8, 6); g.fillRect(DX + 4, y + 16, 10, 6); g.fillRect(DX + 28, y + 22, 8, 6);
        if (s.y > 0) { g.fillRect(DX + 14, y + 32, 6, 8); g.fillRect(DX + 26, y + 32, 6, 8); }
        else { g.fillRect(DX + 14, leg ? y + 32 : y + 36, 6, leg ? 8 : 4); g.fillRect(DX + 26, leg ? y + 36 : y + 32, 6, leg ? 4 : 8); }
        g.fillStyle = '#f7f7f7'; g.fillRect(DX + 31, y + 4, 4, 4);
      }
      g.fillStyle = '#535353'; g.font = '16px Consolas, monospace'; g.textAlign = 'right';
      g.fillText('HI ' + String(get('hs_dino')).padStart(5, '0') + '  ' + String(Math.floor(s.dist / 10)).padStart(5, '0'), W - 12, 24);
      if (s.dead) { g.textAlign = 'center'; g.font = '22px Consolas, monospace'; g.fillText('G A M E   O V E R', W / 2, 80); g.font = '14px Segoe UI'; g.fillText('Enter / tıkla: yeniden başla', W / 2, 104); }
      void b;
    }
    function loop(ts) {
      const dt = Math.min(0.04, (ts - (last || ts)) / 1000); last = ts;
      if (!s.dead) step(dt);
      draw();
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
    stop = () => { cancelAnimationFrame(raf); };
  }

  // ---- 3) Slot makinesi: yalnız oyun parası (gerçek para yok) -----------------------------------------------
  function slot() {
    const box = frame('Slot', menu);
    const SYM = ['🍒', '🍋', '🔔', '⭐', '7️⃣'];
    const PAY = { '🍒': 15, '🍋': 20, '🔔': 30, '⭐': 50, '7️⃣': 100 }; // 3 aynı: bahsin çarpanı
    let cash = parseInt(localStorage.getItem('slot_cash'), 10); if (!(cash >= 0)) cash = 100;
    let bet = 10, spinning = false, timer = 0;
    const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;padding:10px 20px';
    const reels = document.createElement('div'); reels.style.cssText = 'display:flex;gap:10px;background:#101826;padding:14px;border-radius:12px;border:2px solid var(--accent)';
    const cells = [0, 1, 2].map(() => { const c = document.createElement('div'); c.style.cssText = 'width:84px;height:96px;display:flex;align-items:center;justify-content:center;font-size:52px;background:#f7f7f7;border-radius:8px'; c.textContent = '🍒'; reels.append(c); return c; });
    const info = document.createElement('div'); info.style.cssText = 'font-size:15px;min-height:22px';
    const bal = document.createElement('div'); bal.style.cssText = 'font-size:16px;font-weight:600';
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center';
    const minus = document.createElement('button'); minus.className = 'btn'; minus.textContent = '−';
    const betL = document.createElement('span'); betL.style.minWidth = '70px'; betL.style.textAlign = 'center';
    const plus = document.createElement('button'); plus.className = 'btn'; plus.textContent = '+';
    const go = document.createElement('button'); go.className = 'btn primary'; go.textContent = 'Çevir';
    const note = document.createElement('div'); note.className = 'gmhint'; note.textContent = 'Oyun parasıdır, gerçek para yok. Kasa bitince yarım saatte bir 100 yenilenir. 3 aynı sembol: 🍒×15 🍋×20 🔔×30 ⭐×50 7️⃣×100 · 2 🍒: bahis kadar geri';
    row.append(minus, betL, plus, go);
    wrap.append(reels, bal, row, info, note); box.append(wrap);
    const save = () => { try { localStorage.setItem('slot_cash', String(cash)); } catch (e) { /* yoksay */ } };
    // kasa bitince yeni 100 oyun parası yarım saatte bir verilir
    const COOL = 30 * 60 * 1000;
    const waitMs = () => Math.max(0, COOL - (Date.now() - (parseInt(localStorage.getItem('slot_refill'), 10) || 0)));
    const mmss = (ms) => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
    let tick2 = 0;
    const show = () => {
      bal.textContent = 'Kasa: ' + cash; betL.textContent = 'Bahis ' + bet;
      go.disabled = spinning || (cash < bet && cash > 0);
      if (cash <= 0) {
        const w = waitMs();
        go.textContent = w > 0 ? 'Yeni para: ' + mmss(w) : 'Yeniden başla (+100)';
        go.disabled = spinning || w > 0;
        if (w > 0 && !tick2) tick2 = setInterval(() => { if (waitMs() <= 0) { clearInterval(tick2); tick2 = 0; } show(); }, 1000);
      } else go.textContent = 'Çevir';
    };
    minus.onclick = () => { bet = Math.max(5, bet - 5); show(); };
    plus.onclick = () => { bet = Math.min(Math.max(5, cash), bet + 5); show(); };
    const pick = () => SYM[Math.floor(Math.random() * SYM.length)];
    go.onclick = () => {
      if (spinning) return;
      if (cash <= 0) { if (waitMs() > 0) { show(); return; } cash = 100; bet = 10; try { localStorage.setItem('slot_refill', String(Date.now())); } catch (e) { /* yoksay */ } save(); info.textContent = ''; show(); return; }
      if (cash < bet) bet = cash;
      cash -= bet; spinning = true; info.textContent = ''; show();
      const res = [pick(), pick(), pick()];
      let tick = 0;
      timer = setInterval(() => {
        tick++;
        cells.forEach((c, i) => { if (tick < 10 + i * 6) c.textContent = pick(); else c.textContent = res[i]; });
        if (tick >= 22) {
          clearInterval(timer); spinning = false;
          let win = 0;
          if (res[0] === res[1] && res[1] === res[2]) win = bet * PAY[res[0]];
          else if (res.filter((x) => x === '🍒').length === 2) win = bet;
          cash += win; save();
          info.textContent = win ? '🎉 Kazandın: +' + win : 'Olmadı, tekrar dene';
          if (bet > cash && cash > 0) bet = Math.max(5, cash);
          show();
        }
      }, 70);
    };
    show();
    stop = () => { clearInterval(timer); if (tick2) clearInterval(tick2); };
  }

  // ---- 2) Nişan poligonu: çıkan hedeflere tıkla, 30 saniye ----------------------------------------------
  function aim() {
    const box = frame('Nişan poligonu', menu);
    const W = 520, H = 360, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const hint = document.createElement('div'); hint.className = 'gmhint';
    hint.textContent = 'Hedeflere hızlı tıkla · 30 saniye · Boşa tıklamak puan kırar';
    box.append(cv, hint);
    const g = cv.getContext('2d');
    let targets = [], hits = 0, miss = 0, rt = [], t0 = 0, left = 30, running = false, raf = 0, last = 0, done = false, spawnT = 0;
    const spawn = () => { targets.push({ x: 40 + Math.random() * (W - 80), y: 60 + Math.random() * (H - 100), r: 28, life: 1.4, born: performance.now() }); };
    const start = () => { targets = []; hits = 0; miss = 0; rt = []; left = 30; running = true; done = false; spawnT = 0; spawn(); };
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect();
      const x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
      if (!running) { start(); return; }
      const i = targets.findIndex((t) => Math.hypot(t.x - x, t.y - y) <= t.r);
      if (i >= 0) { rt.push(performance.now() - targets[i].born); targets.splice(i, 1); hits++; } else miss++;
    });
    function loop(ts) {
      const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
      if (running) {
        left -= dt; spawnT -= dt;
        if (spawnT <= 0) { spawnT = 0.55; if (targets.length < 3) spawn(); }
        for (const t of targets) { t.life -= dt; t.r = 12 + 16 * Math.max(0, t.life / 1.4); }
        const before = targets.length; targets = targets.filter((t) => t.life > 0); miss += 0 * (before - targets.length);
        if (left <= 0) { running = false; done = true; const sc = Math.max(0, hits * 10 - miss * 3); if (sc > get('hs_aim')) put('hs_aim', sc); }
      }
      g.fillStyle = '#101826'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#1e2c44'; g.lineWidth = 1; for (let x = 0; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      for (const t of targets) { g.fillStyle = '#d9483b'; g.beginPath(); g.arc(t.x, t.y, t.r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(t.x, t.y, t.r * 0.6, 0, 7); g.fill(); g.fillStyle = '#d9483b'; g.beginPath(); g.arc(t.x, t.y, t.r * 0.25, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; g.font = '15px Segoe UI'; g.textAlign = 'left';
      g.fillText('Süre ' + Math.max(0, Math.ceil(left)) + '   İsabet ' + hits + '   Iska ' + miss + '   Rekor ' + get('hs_aim'), 10, 22);
      if (!running) {
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, H / 2 - 60, W, 120); g.fillStyle = '#fff'; g.textAlign = 'center';
        if (done) {
          const avg = rt.length ? Math.round(rt.reduce((a, b) => a + b, 0) / rt.length) : 0;
          g.font = '22px Segoe UI'; g.fillText('Skor ' + Math.max(0, hits * 10 - miss * 3) + ' · isabet %' + (hits + miss ? Math.round(hits * 100 / (hits + miss)) : 0), W / 2, H / 2 - 12);
          g.font = '14px Segoe UI'; g.fillText('Ortalama tepki ' + avg + ' ms · tekrar için tıkla', W / 2, H / 2 + 18);
        } else { g.font = '20px Segoe UI'; g.fillText('Başlamak için tıkla', W / 2, H / 2 + 6); }
      }
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
    stop = () => cancelAnimationFrame(raf);
  }

  function open() {
    close();
    back = document.createElement('div'); back.id = 'gmback';
    const box = document.createElement('div'); box.id = 'gmbox'; back.append(box);
    const grip = document.createElement('div'); grip.id = 'gmgrip'; back.append(grip);
    grip.addEventListener('pointerdown', (e) => {
      grip.setPointerCapture(e.pointerId);
      const mv = (ev) => { back.style.width = Math.max(300, Math.min(innerWidth * 0.75, innerWidth - ev.clientX)) + 'px'; layout(); };
      const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); };
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up);
    });
    document.body.append(back);
    layout();
    menu();
  }

  function init() {
    const th = $('#btnTheme');
    if (!th || document.getElementById('btnGames')) return;
    const b = document.createElement('button');
    b.id = 'btnGames'; b.className = 'btn icon'; b.textContent = '🎮'; b.title = 'Can sıkıntısı: küçük oyunlar';
    th.parentNode.insertBefore(b, th);
    b.addEventListener('click', open);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && back) close(); });
  init();
})();
