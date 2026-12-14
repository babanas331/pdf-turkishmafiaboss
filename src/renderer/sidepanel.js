// Sol önizleme paneli: sağ kenarından tutup sola çekince küçülüp kapanır, küçük düğmeyle yeniden açılır.
// Uygulamanın geri kalanından bağımsız çalışır (sadece bu üç elemana dokunur).
(() => {
  const main = document.getElementById('main');
  const side = document.getElementById('side');
  const grip = document.getElementById('sidegrip');
  const openBtn = document.getElementById('sideopen');
  if (!main || !side || !grip || !openBtn) return;

  const FULL = 168;        // panelin açık genişliği (px)
  const CLOSE_BELOW = 120; // bırakınca bundan darsa kapanır, değilse eski genişliğe döner
  const KEY = 'psSideClosed';

  const setWidth = (w) => main.style.setProperty('--side-w', w + 'px');

  function setClosed(closed, save = true) {
    main.classList.toggle('side-closed', closed);
    main.classList.remove('side-will-close');
    setWidth(closed ? 0 : FULL);
    side.inert = closed;
    grip.hidden = closed;
    openBtn.hidden = !closed;
    if (save) { try { localStorage.setItem(KEY, closed ? '1' : '0'); } catch (e) { /* yoksay */ } }
  }

  let drag = null;
  grip.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    drag = { x: ev.clientX, cur: FULL };
    grip.setPointerCapture(ev.pointerId);
    main.classList.add('side-dragging');
    document.body.classList.add('sidegripping');
  });
  grip.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    drag.cur = Math.max(0, Math.min(FULL, FULL + ev.clientX - drag.x));
    setWidth(drag.cur);
    main.classList.toggle('side-will-close', drag.cur < CLOSE_BELOW);
  });
  const endDrag = (ev) => {
    if (!drag) return;
    const w = drag.cur;
    drag = null;
    main.classList.remove('side-dragging');
    document.body.classList.remove('sidegripping');
    try { grip.releasePointerCapture(ev.pointerId); } catch (e) { /* yoksay */ }
    setClosed(w < CLOSE_BELOW);
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);
  grip.addEventListener('dblclick', () => setClosed(true));
  openBtn.addEventListener('click', () => setClosed(false));

  let closed = false;
  try { closed = localStorage.getItem(KEY) === '1'; } catch (e) { /* yoksay */ }
  setClosed(closed, false);
  // ilk çizimden sonra animasyonu aç (açılışta panel kayarak kapanmasın)
  requestAnimationFrame(() => requestAnimationFrame(() => main.classList.add('side-anim')));
})();
