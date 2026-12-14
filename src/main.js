const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const { Engine } = require('./engine');
const fonts = require('./fonts');

// Uygulama adi degisse de kullanici verisi (imzalar, tema, LibreOffice profili) eski klasorde kalsin
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'PDF Studio'));
app.setAppUserModelId('com.turkishmafiaboss.pdf');

// Her sekme: { id, engine, dirty }
const tabs = new Map();
let nextTab = 1;
let win = null;
// PDF disindaki Office belgeleri LibreOffice ile PDF'e cevrilip acilir
const OFFICE_EXT = ['pptx', 'ppt', 'ppsx', 'pps', 'odp', 'docx', 'doc', 'rtf', 'odt', 'xlsx', 'xls', 'ods'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'bmp', 'gif'];
const isUdf = (p) => /\.udf$/i.test(p);
const IMAGE_RE = new RegExp('\\.(' + IMAGE_EXT.join('|') + ')$', 'i');
const OPENABLE_RE = new RegExp('\\.(pdf|' + OFFICE_EXT.join('|') + '|' + IMAGE_EXT.join('|') + '|udf)$', 'i');
const isImage = (p) => IMAGE_RE.test(p);
const isOffice = (p) => /\.pdf$/i.test(p) === false && !isImage(p) && !isUdf(p) && OPENABLE_RE.test(p);
// komut satirindaki TUM acilabilir dosyalar (Explorer'da birkac dosya secip acinca her biri ayri bir ornek olarak gelir)
const argFiles = (argv) => argv.slice(1).filter((a) => OPENABLE_RE.test(a) && fs.existsSync(a));
// sayfa yuklenmeden gelen dosyalar burada bekler (yoksa kaybolurdu)
const pendingOpen = argFiles(process.argv);
let rendererReady = false;
const openInWindow = (files) => {
  for (const f of files) {
    if (rendererReady && win) win.webContents.send('open-path', f);
    else pendingOpen.push(f);
  }
};

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  openInWindow(argFiles(argv));
});

const TITLEBAR = { dark: { color: '#1e1f22', symbolColor: '#e3e5e8' }, light: { color: '#eceef1', symbolColor: '#1f2328' } };

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1e1f22',
    title: 'PDF-TURKİSHMAFİABOSS',
    titleBarStyle: 'hidden', // sekmeler pencere ust seridinde; sag ustte sistem dugmeleri kalir
    titleBarOverlay: { ...TITLEBAR.dark, height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('close', (e) => {
    if (!wordDirty && ![...tabs.values()].some((t) => t.dirty)) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Kaydetmeden çık', 'Vazgeç'],
      defaultId: 1,
      cancelId: 1,
      title: 'PDF-TURKİSHMAFİABOSS',
      message: 'Kaydedilmemiş değişiklikler olan sekmeler var. Yine de çıkılsın mı?',
    });
    if (r === 1) e.preventDefault();
  });
  win.webContents.on('did-finish-load', () => {
    rendererReady = true;
    for (const f of pendingOpen.splice(0)) win.webContents.send('open-path', f);
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // yazim denetimi (Turkce + Ingilizce): yanlis kelimede sag tik -> oneriler
  try {
    const have = win.webContents.session.availableSpellCheckerLanguages;
    const langs = ['tr', 'en-US'].filter((l) => have.includes(l));
    if (langs.length) win.webContents.session.setSpellCheckerLanguages(langs);
  } catch (e) { /* denetim yoksa sessizce gec */ }
  win.webContents.on('context-menu', (_e, p) => {
    if (!p.isEditable || !p.misspelledWord) return;
    const items = (p.dictionarySuggestions || []).slice(0, 6).map((s) => ({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
    if (!items.length) items.push({ label: '(öneri yok)', enabled: false });
    items.push({ type: 'separator' }, { label: 'Sözlüğe ekle', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
    Menu.buildFromTemplate(items).popup({ window: win });
  });
}

// pencere acilirken PDF motoru arka planda yuklenir (ilk belge daha hizli acilir)
app.whenReady().then(() => { createWindow(); Engine.preload(); });
app.on('window-all-closed', () => app.quit());

// handle(ad, (T, ...args) => ...)  T = sekme baglami. Sekmesiz islemler icin {tab:false}.
function handle(name, fn, opts = {}) {
  ipcMain.handle(name, async (_e, tabId, ...args) => {
    try {
      const T = tabs.get(tabId) || null;
      if (opts.tab !== false && !T) throw new Error('Sekme bulunamadı');
      return { ok: true, value: await fn(T, ...args) };
    } catch (err) {
      console.error(err);
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

// LibreOffice ile belgeyi PDF'e cevir (ayni anda tek islem; ayri profil, acik LibreOffice'le cakismaz)
// Once uygulamayla gelen kucultulmus LibreOffice (resources/lo; gelistirmede vendor/lo), yoksa bilgisayardaki kurulum
const LO_DIRS = [
  path.join(process.resourcesPath || '', 'lo'),
  path.join(__dirname, '..', 'vendor', 'lo'),
  ...(process.env.PS_NO_SYSTEM_LO ? [] : ['C:\\Program Files\\LibreOffice', 'C:\\Program Files (x86)\\LibreOffice']),
];
const SOFFICE = LO_DIRS.map((d) => path.join(d, 'program', 'soffice.exe')).find((f) => fs.existsSync(f));
let convQueue = Promise.resolve();
function convertNow(src) {
  const run = () => new Promise((resolve, reject) => {
    if (!SOFFICE) return reject(new Error('Office belgesi dönüştürücüsü bulunamadı (uygulama dosyaları eksik olabilir).'));
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfstudio-'));
    const profile = pathToFileURL(path.join(app.getPath('userData'), 'lo-profile')).href;
    const done = (err, buf) => { try { fs.rmSync(outDir, { recursive: true, force: true }); } catch (e) { /* yoksay */ } err ? reject(err) : resolve(buf); };
    execFile(SOFFICE, ['-env:UserInstallation=' + profile, '--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, src],
      { timeout: 240000, windowsHide: true }, (err) => {
        const out = path.join(outDir, path.basename(src).replace(/\.[^.]+$/, '') + '.pdf');
        if (!fs.existsSync(out)) return done(new Error(err && err.killed ? 'Çevirme çok uzun sürdü.' : "Belge PDF'e çevrilemedi."));
        done(null, fs.readFileSync(out));
      });
  });
  convQueue = convQueue.then(run, run);
  return convQueue;
}

// Cevrilen PDF'ler saklanir: ayni dosya (yol + boyut + degisme zamani ayni) tekrar acilinca yeniden cevrilmez.
// En fazla ~300 MB tutulur, en eskiler silinir. Arka planda calisan bir sey yok.
const CACHE_MAX = 300 * 1024 * 1024;
const cacheDir = () => path.join(app.getPath('userData'), 'office-cache');
function cachePath(src) {
  const st = fs.statSync(src);
  const key = path.resolve(src).toLowerCase() + '|' + st.size + '|' + Math.round(st.mtimeMs);
  return path.join(cacheDir(), require('crypto').createHash('sha1').update(key).digest('hex') + '.pdf');
}
function pruneCache() {
  try {
    const dir = cacheDir();
    const files = fs.readdirSync(dir).map((n) => { const p = path.join(dir, n); const s = fs.statSync(p); return { p, size: s.size, t: s.mtimeMs }; }).sort((a, b) => b.t - a.t);
    let total = 0;
    for (const f of files) { total += f.size; if (total > CACHE_MAX) fs.rmSync(f.p, { force: true }); }
  } catch (e) { /* yoksay */ }
}
async function convertToPdf(src) {
  let cp = null;
  try {
    cp = cachePath(src);
    if (fs.existsSync(cp)) { const now = new Date(); fs.utimesSync(cp, now, now); return fs.readFileSync(cp); }
  } catch (e) { cp = null; }
  const buf = await convertNow(src);
  if (cp) {
    try {
      fs.mkdirSync(path.dirname(cp), { recursive: true });
      fs.writeFileSync(cp + '.tmp', buf);
      fs.renameSync(cp + '.tmp', cp);
      pruneCache();
    } catch (e) { /* onbellek yazilamazsa sorun degil */ }
  }
  return buf;
}

function docInfo(T) {
  const engine = T.engine;
  return {
    id: T.id,
    path: engine.path || T.source || null,
    name: engine.path ? path.basename(engine.path) : (T.title || 'Adsiz.pdf'),
    pageCount: engine.doc.countPages(),
    sizes: engine.allPageSizes(),
    canUndo: engine.canUndo(),
    canRedo: engine.canRedo(),
  };
}

// ---- sekmeler -----------------------------------------------------------------
handle('dialog:open', async (_T, dir) => {
  const r = await dialog.showOpenDialog(win, {
    ...(dir && fs.existsSync(dir) ? { defaultPath: dir } : {}),
    filters: [{ name: 'PDF, Office belgeleri ve resimler', extensions: ['pdf', ...OFFICE_EXT, ...IMAGE_EXT, 'udf'] }, { name: 'PDF', extensions: ['pdf'] }],
    properties: ['openFile', 'multiSelections'],
  });
  return r.canceled ? null : r.filePaths;
}, { tab: false });

handle('ui:theme', async (_T, t) => {
  if (win && win.setTitleBarOverlay) win.setTitleBarOverlay({ ...(TITLEBAR[t] || TITLEBAR.dark), height: 40 });
  return true;
}, { tab: false });

handle('shell:reveal', async (_T, p) => {
  if (p && fs.existsSync(p)) shell.showItemInFolder(p);
  return true;
}, { tab: false });

handle('tab:open', async (_T, p) => {
  const T = { id: nextTab++, engine: new Engine(), dirty: false };
  let info;
  if (isImage(p)) {
    // resim: sayfa boyutu resme uyan PDF olur, ustune cizilebilir; kaydedince Farkli kaydet sorulur
    info = await T.engine.open(await require('./newdoc').imageToPdf(fs.readFileSync(p)), null);
    T.source = p;
    T.title = path.basename(p).replace(/\.[^.]+$/, '') + '.pdf';
  } else if (isUdf(p)) {
    // UYAP .udf: icerik HTML'e, oradan PDF'e cevrilir; kaydedince Farkli kaydet sorulur
    const html = await require('./udf').udfToHtml(fs.readFileSync(p));
    info = await T.engine.open(await wordio().htmlToPdf(html, path.basename(p)), null);
    T.source = p;
    T.title = path.basename(p).replace(/\.[^.]+$/, '') + '.pdf';
  } else if (isOffice(p)) {
    // cevrilen PDF gecici; kaydedince "Farkli kaydet" sorulur, varsayilan ad ayni klasorde ayni isim.pdf
    const buf = await convertToPdf(p);
    info = await T.engine.open(buf, null);
    T.source = p;
    T.title = path.basename(p).replace(/\.[^.]+$/, '') + '.pdf';
  } else info = await T.engine.open(p, p);
  tabs.set(T.id, T);
  if (info.needsPassword) return { id: T.id, needsPassword: true, path: p, name: path.basename(p) };
  return docInfo(T);
}, { tab: false });

// yeni bos belge (cizgili, kareli, noktali, paint)
handle('tab:newBlank', async (_T, o) => {
  const T = { id: nextTab++, engine: new Engine(), dirty: false };
  await T.engine.open(await require('./newdoc').buildBlank(o || {}), null);
  T.title = (o && o.style === 'paint' ? 'Paint' : 'Yeni belge') + '.pdf';
  tabs.set(T.id, T);
  return docInfo(T);
}, { tab: false });
handle('doc:addBlank', async (T, at, o) => {
  const buf = await require('./newdoc').buildBlank(o || {});
  let n;
  T.engine.doc.beginOperation('Sayfa ekle');
  try { n = T.engine.insertPdf(buf, at); } finally { T.engine.doc.endOperation(); }
  T.dirty = true;
  return { ...docInfo(T), added: n };
});

handle('tab:close', async (T) => {
  tabs.delete(T.id);
  try { T.engine.invalidateAll(); } catch (e) { /* yoksay */ }
  T.engine.doc = null;
  return true;
});

handle('doc:password', async (T, pw) => {
  const r = T.engine.authenticate(pw);
  if (!r.ok) return { ok: false };
  T.dirty = false;
  return { ok: true, ...docInfo(T) };
});
handle('doc:info', async (T) => docInfo(T));
handle('doc:render', async (T, i, zoom, fmt) => T.engine.render(i, zoom, fmt, true));
handle('doc:lines', async (T, i) => T.engine.getLines(i));
handle('doc:edit', async (T, i, edits) => {
  const lines = T.engine.getLines(i);
  const prepared = edits.map((e) => ({ ...e, line: lines[e.lineId] }));
  T.engine.applyEdits(i, prepared);
  T.dirty = true;
  return docInfo(T);
});
handle('doc:paragraphs', async (T, i) => T.engine.getParagraphs(i));
handle('doc:editPara', async (T, i, paraId, runs, align) => {
  const r = T.engine.applyParagraph(i, paraId, runs, align);
  T.dirty = true;
  return { ...docInfo(T), grew: r.grew };
});
handle('doc:search', async (T, needle, exact) => T.engine.search(needle, exact));
handle('doc:undo', async (T) => { const ok = T.engine.undo(); T.dirty = true; return { ok, ...docInfo(T) }; });
handle('doc:redo', async (T) => { const ok = T.engine.redo(); T.dirty = true; return { ok, ...docInfo(T) }; });
handle('doc:deletePage', async (T, i) => { T.engine.deletePage(i); T.dirty = true; return docInfo(T); });
handle('doc:rotatePage', async (T, i, deg) => { T.engine.rotatePage(i, deg); T.dirty = true; return docInfo(T); });
handle('doc:movePage', async (T, from, to) => { T.engine.movePage(from, to); T.dirty = true; return docInfo(T); });
handle('doc:insertPdf', async (T, at) => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return null;
  let pos = at;
  for (const f of r.filePaths) { const n = T.engine.insertPdf(fs.readFileSync(f), pos); if (pos != null) pos += n; }
  T.dirty = true;
  return docInfo(T);
});
handle('doc:save', async (T) => {
  if (!T.engine.path) return { needSaveAs: true };
  T.engine.save(T.engine.path);
  T.dirty = false;
  return { saved: true, ...docInfo(T) };
});
handle('doc:saveAs', async (T) => {
  const def = T.engine.path ? T.engine.path.replace(/\.pdf$/i, '') + '-duzenlendi.pdf'
    : (T.source ? T.source.replace(/\.[^.\\/]+$/, '') + '.pdf' : (T.title || 'belge.pdf'));
  const r = await dialog.showSaveDialog(win, { defaultPath: def, filters: [
    { name: 'PDF', extensions: ['pdf'] },
    { name: 'Resim (PNG) - her sayfa ayrı dosya', extensions: ['png'] },
    { name: 'Resim (JPEG) - her sayfa ayrı dosya', extensions: ['jpg', 'jpeg'] },
    { name: 'Word belgesi (DOCX)', extensions: ['docx'] },
    { name: 'Düz metin (TXT)', extensions: ['txt'] },
  ] });
  if (r.canceled) return null;
  const ext = path.extname(r.filePath).toLowerCase();
  if (ext && ext !== '.pdf') {
    // PDF dışı biçimler: belge bu dosyaya bağlanmaz, değişmemiş sayılmaz (PDF olarak kaydetmek ayrı)
    const n = T.engine.doc.countPages();
    if (ext === '.docx') {
      // PDF metni (başlık, kalın/italik, hizalama) Word belgesine çevrilir; çeviriyi yazı editörü yapar
      const html = wordio().pdfToHtml(T.engine);
      if (!html || !String(html).replace(/<[^>]*>/g, '').trim()) throw new Error('Bu PDF\'te Word\'e aktarılacak metin yok (taranmışsa önce OCR yapın).');
      return { viaWord: true, html, filePath: r.filePath };
    }
    if (ext === '.txt') {
      const parts = [];
      for (let k = 0; k < n; k++) parts.push((n > 1 ? '--- Sayfa ' + (k + 1) + ' ---\n' : '') + String(tools().pageText(T.engine, k) || '').trim());
      fs.writeFileSync(r.filePath, parts.join('\n\n'), 'utf8');
      return { exported: true, message: 'Metin dosyası kaydedildi: ' + path.basename(r.filePath) };
    }
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      const fmt = ext === '.png' ? 'png' : 'jpeg';
      const base = r.filePath.slice(0, -ext.length);
      for (let k = 0; k < n; k++) {
        const img = T.engine.render(k, 2.5, fmt, false);
        fs.writeFileSync(n > 1 ? base + '-' + (k + 1) + ext : r.filePath, img.data);
      }
      return { exported: true, message: n + ' sayfa resim olarak kaydedildi' };
    }
  }
  T.engine.save(r.filePath);
  T.dirty = false;
  return { saved: true, ...docInfo(T) };
});
handle('doc:dirty', async (T, d) => { T.dirty = !!d; });
handle('fonts:list', async () => fonts.listFamilies(), { tab: false });

// ---- yazi (Word benzeri) editoru: .docx ac/kaydet, PDF'e aktar ----------------
let wordDirty = false; // kaydedilmemis yazi belgesi var mi (kapatirken uyari icin)
const wordio = () => require('./wordio'); // sadece kullanilinca yuklenir
const writeFail = (e) => (['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Error('Dosya yazılamadı: başka bir programda açık olabilir. Kapatıp tekrar deneyin.') : e);
handle('word:open', async (_T, p) => {
  let file = p;
  if (!file) {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Word belgesi', extensions: ['docx'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    file = r.filePaths[0];
  }
  const { html, name } = await wordio().docxToHtml(file);
  return { html, name, path: file };
}, { tab: false });
handle('word:save', async (_T, model, o) => {
  let file = o && o.path;
  if (!file) {
    const r = await dialog.showSaveDialog(win, { defaultPath: o && o.suggest, filters: [{ name: 'Word belgesi', extensions: ['docx'] }] });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  if (!/\.docx$/i.test(file)) file += '.docx';
  const buf = await wordio().modelToDocx(model, path.basename(file).replace(/\.docx$/i, ''));
  try { fs.writeFileSync(file, buf); } catch (e) { throw writeFail(e); }
  return { path: file, name: path.basename(file) };
}, { tab: false });
handle('word:pdf', async (_T, html, o) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: o && o.suggest, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const file = /\.pdf$/i.test(r.filePath) ? r.filePath : r.filePath + '.pdf';
  const buf = await wordio().htmlToPdf(html, (o && o.title) || 'Belge');
  try { fs.writeFileSync(file, buf); } catch (e) { throw writeFail(e); }
  return { path: file };
}, { tab: false });
handle('word:dirty', async (_T, n) => { wordDirty = Number(n) > 0; }, { tab: false });
handle('word:fromPdf', async (T) => ({ html: wordio().pdfToHtml(T.engine), name: path.basename(T.engine.path || T.title || 'Belge').replace(/\.pdf$/i, '') }));

// ---- okuma araclari: kelimenin anlami, ceviri, ozet, sesli okuma ------------------
const tools = () => require('./tools'); // sadece kullanilinca yuklenir
const onlineNow = () => ({ value: !process.env.PS_OFFLINE && require('electron').net.isOnline(), force: false }); // PS_OFFLINE=1: ceviriyi yerel modelle dene
handle('tools:status', async () => ({ online: onlineNow().value, local: tools().hasLocalModel() }), { tab: false });
handle('tools:wordAt', async (T, i, x, y) => tools().wordAt(T.engine, i, x, y));
handle('tools:pageText', async (T, i) => tools().pageText(T.engine, i));
handle('tools:translate', async (_T, text) => tools().translate(text, onlineNow()), { tab: false });
handle('tools:define', async (_T, word, ctx) => tools().define(word, ctx, onlineNow()), { tab: false });
// özet / çeviri metnini düzenli bir PDF'e çevirip yeni sekmede açar
handle('tools:toPdf', async (_T, o) => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const title = String((o && o.title) || 'Belge').slice(0, 120);
  const paras = String((o && o.text) || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  let body = '<h1 style="font-size:20pt;margin:0 0 4pt">' + esc(title) + '</h1>';
  body += '<p style="color:#666;font-size:10pt;margin:0 0 14pt">' + esc((o && o.meta) || '') + ' · ' + new Date().toLocaleDateString('tr-TR') + '</p>';
  const sum = o && o.kind === 'sum';
  if (sum) body += '<ul style="padding-left:18pt">';
  for (const p of paras) {
    const m = /^—\s*Sayfa\s+(\d+)\s*—\s*\n?([\s\S]*)$/.exec(p);
    if (m) { body += '<h3 style="margin:14pt 0 4pt">Sayfa ' + m[1] + '</h3>' + (m[2] ? '<p style="text-align:justify">' + esc(m[2]).replace(/\n/g, '<br>') + '</p>' : ''); continue; }
    body += sum ? '<li style="margin-bottom:8pt;text-align:justify">' + esc(p).replace(/\n/g, ' ') + '</li>' : '<p style="text-align:justify">' + esc(p).replace(/\n/g, '<br>') + '</p>';
  }
  if (sum) body += '</ul>';
  const T = { id: nextTab++, engine: new Engine(), dirty: false };
  await T.engine.open(await wordio().htmlToPdf('<div style="font-family:Calibri,Segoe UI,sans-serif;font-size:11.5pt;line-height:1.5">' + body + '</div>', title), null);
  T.title = title.replace(/[\\/:*?"<>|]/g, ' ').trim() + '.pdf';
  tabs.set(T.id, T);
  return docInfo(T);
}, { tab: false });
handle('tools:summarize', async (_T, text, size) => tools().summarize(text, size), { tab: false });
handle('tools:tts', async (_T, text, lang) => tools().tts(text, lang), { tab: false });

// ---- ek aciklamalar -------------------------------------------------------
const mutate = (fn) => async (T, ...args) => { const r = fn(T.engine, ...args); T.dirty = true; return { ...docInfo(T), result: r }; };
handle('annot:quads', async (T, i, p, q) => T.engine.selectQuads(i, p, q));
handle('annot:list', async (T, i) => T.engine.listAnnots(i));
handle('annot:markup', mutate((e, i, type, quads, color, op) => e.addMarkup(i, type, quads, color, op)));
handle('annot:ink', mutate((e, i, strokes, color, w) => e.addInk(i, strokes, color, w)));
handle('annot:shape', mutate((e, i, o) => e.addShape(i, o)));
handle('annot:note', mutate((e, i, x, y, text, color) => e.addNote(i, x, y, text, color)));
handle('annot:stamp', mutate((e, i, rect, bytes) => e.addStamp(i, rect, bytes)));
handle('annot:text', mutate((e, i, o) => e.addText(i, o)));
handle('annot:move', mutate((e, i, idx, dx, dy) => e.moveAnnot(i, idx, dx, dy)));
handle('annot:resize', mutate((e, i, idx, rect) => e.resizeAnnot(i, idx, rect)));
handle('annot:color', mutate((e, i, idx, c) => e.setAnnotColor(i, idx, c)));
handle('annot:contents', mutate((e, i, idx, t) => e.setAnnotContents(i, idx, t)));
handle('annot:delete', mutate((e, i, idx) => e.deleteAnnot(i, idx)));
handle('annot:eraseHits', async (T, i, pts, r) => T.engine.eraseAnnots(i, pts, r, true));
handle('annot:erase', mutate((e, i, pts, r) => e.eraseAnnots(i, pts, r, false)));
handle('page:imageAt', async (T, i, x, y) => T.engine.imageAt(i, x, y));
handle('annot:erasePart', mutate((e, i, pts, r) => e.erasePart(i, pts, r)));

// ---- imzalar (kullanici verisi klasorunde saklanir) ------------------------------
const sigFile = () => path.join(app.getPath('userData'), 'signatures.json');
const readSigs = () => { try { return JSON.parse(fs.readFileSync(sigFile(), 'utf8')); } catch (e) { return []; } };
handle('sig:list', async () => readSigs(), { tab: false });
handle('sig:add', async (_T, dataUrl, w, h) => {
  const list = readSigs();
  list.push({ id: Date.now().toString(36), dataUrl, w, h });
  fs.writeFileSync(sigFile(), JSON.stringify(list));
  return list;
}, { tab: false });
handle('sig:delete', async (_T, id) => {
  const list = readSigs().filter((x) => x.id !== id);
  fs.writeFileSync(sigFile(), JSON.stringify(list));
  return list;
}, { tab: false });
handle('sig:pickImage', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Resim', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  const f = r.filePaths[0];
  const ext = path.extname(f).slice(1).toLowerCase();
  const mime = ext === 'jpg' ? 'jpeg' : ext;
  return `data:image/${mime};base64,` + fs.readFileSync(f).toString('base64');
}, { tab: false });

// ---- OCR ----------------------------------------------------------------
let ocrWorker = null;
let ocrLangKey = '';
async function getWorker(langs) {
  const { createWorker } = require('tesseract.js');
  const key = langs.join('+');
  if (ocrWorker && ocrLangKey === key) return ocrWorker;
  if (ocrWorker) { await ocrWorker.terminate(); ocrWorker = null; }
  const langPath = path.join(__dirname, '..', 'tessdata');
  ocrWorker = await createWorker(langs, 1, { langPath, gzip: false, cachePath: app.getPath('userData') });
  ocrLangKey = key;
  return ocrWorker;
}

handle('ocr:page', async (T, i, langs) => {
  const SCALE = 300 / 72;
  const worker = await getWorker(langs && langs.length ? langs : ['tur', 'eng']);
  const r = T.engine.render(i, SCALE, 'png');
  const { data } = await worker.recognize(r.data, {}, { blocks: true });
  const words = [];
  const blocks = data.blocks || [];
  for (const b of blocks) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const text = (l.text || '').replace(/\s+$/, '');
    if (!text.trim() || (l.confidence != null && l.confidence < 20)) continue;
    const bb = l.bbox;
    const x0 = bb.x0 / SCALE, y0 = bb.y0 / SCALE, x1 = bb.x1 / SCALE, y1 = bb.y1 / SCALE;
    words.push({ text, bbox: [x0, y0, x1, y1], size: Math.max(4, (y1 - y0) * 0.95), conf: l.confidence });
  }
  if (!T.engine.doc) return { count: 0 }; // OCR sirasinda sekme kapatildi
  if (words.length) { T.engine.addOcrLayer(i, words); T.dirty = true; }
  return { count: words.length, ...docInfo(T) };
});

app.on('before-quit', async () => { if (ocrWorker) { try { await ocrWorker.terminate(); } catch (e) { /* ignore */ } } });
