// Oturum geri yükleme: açık sekmeleri (dosya, sayfa, sıra, aktif sekme) saklar, uygulama açılırken aynılarını yeniden açar.
// Uygulamanın geri kalanından bağımsız; app.js'in dışarı verdiği openPath ve switchTab ile çalışır.
(() => {
  const ps = window.__ps;
  if (!ps || !ps.openPath || !ps.switchTab) return;
  const { S, $, api } = ps;
  const KEY = 'psSession';
  const samePath = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* yoksay */ }
  // silinmiş/taşınmış dosyalar sessizce atlanır
  const list = saved && Array.isArray(saved.tabs)
    ? saved.tabs.filter((x) => x && typeof x.p === 'string' && x.p && (!api.exists || api.exists(x.p)))
    : [];

  // geri yükleme bitene kadar kayıt yazılmaz (boş sekme listesi eski kaydı ezmesin)
  let ready = list.length === 0;

  function save() {
    if (!ready) return;
    const tabs = [];
    let active = -1;
    for (const t of S.tabs) {
      const live = t === S.active;
      const doc = live ? S.doc : t.doc;
      if (!doc || !doc.path) continue;
      if (live) active = tabs.length;
      tabs.push({ p: doc.path, c: live ? S.cur : t.cur });
    }
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, tabs, active })); } catch (e) { /* yoksay */ }
  }
  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 300); };

  // sekme çubuğu her sekme değişikliğinde yeniden çizilir; kaydırma sayfa konumunu değiştirir
  new MutationObserver(later).observe($('#tabbar'), { childList: true });
  $('#scroller').addEventListener('scroll', later, { passive: true });
  window.addEventListener('beforeunload', save);
  window.addEventListener('pagehide', save);

  if (!list.length) return;

  const jobs = list.map((x) => ps.openPath(x.p).then(() => {
    // dosya az önce açıldıysa (aktif sekme) kaldığı sayfaya git
    const pg = S.pages[x.c];
    if (pg && S.doc && samePath(S.doc.path, x.p)) $('#scroller').scrollTop = pg.el.offsetTop;
  }));
  Promise.all(jobs).then(() => {
    const a = saved.tabs[saved.active];
    const t = a && S.tabs.find((tab) => samePath((tab === S.active ? S.doc : tab.doc).path, a.p));
    if (t && t !== S.active) ps.switchTab(t);
  }).finally(() => { ready = true; save(); });
})();
