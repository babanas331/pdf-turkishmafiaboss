const { contextBridge, ipcRenderer, webUtils } = require('electron');
const fs = require('fs');

// Gecerli sekme kimligi her cagriya eklenir (cagri aninda okunur; sekme degisince eski cagrilar eski sekmeye gider)
let tab = null;
const call = async (name, ...args) => {
  const r = await ipcRenderer.invoke(name, tab, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

contextBridge.exposeInMainWorld('api', {
  setTab: (id) => { tab = id; },
  pickFiles: (dir) => call('dialog:open', dir),
  setTheme: (t) => call('ui:theme', t),
  reveal: (p) => call('shell:reveal', p),
  exists: (p) => { try { return fs.existsSync(p); } catch (e) { return false; } },
  openNew: (p) => call('tab:open', p),
  newBlank: (o) => call('tab:newBlank', o),
  addBlank: (at, o) => call('doc:addBlank', at, o),
  closeTab: (id) => ipcRenderer.invoke('tab:close', id).then((r) => r.value),
  setDirty: (d) => call('doc:dirty', d),
  search: (needle, exact) => call('doc:search', needle, exact),
  password: (pw) => call('doc:password', pw),
  info: () => call('doc:info'),
  render: (i, zoom, fmt) => call('doc:render', i, zoom, fmt),
  lines: (i) => call('doc:lines', i),
  paragraphs: (i) => call('doc:paragraphs', i),
  editPara: (i, id, runs, align) => call('doc:editPara', i, id, runs, align),
  edit: (i, edits) => call('doc:edit', i, edits),
  undo: () => call('doc:undo'),
  redo: () => call('doc:redo'),
  deletePage: (i) => call('doc:deletePage', i),
  rotatePage: (i, d) => call('doc:rotatePage', i, d),
  movePage: (a, b) => call('doc:movePage', a, b),
  insertPdf: (at) => call('doc:insertPdf', at),
  save: () => call('doc:save'),
  saveAs: () => call('doc:saveAs'),
  fonts: () => call('fonts:list'),
  ocr: (i, langs) => call('ocr:page', i, langs),
  tools: {
    status: () => call('tools:status'),
    toPdf: (o) => call('tools:toPdf', o),
    wordAt: (i, x, y) => call('tools:wordAt', i, x, y),
    pageText: (i) => call('tools:pageText', i),
    translate: (text) => call('tools:translate', text),
    define: (word, ctx) => call('tools:define', word, ctx),
    summarize: (text, size) => call('tools:summarize', text, size),
    tts: (text, lang) => call('tools:tts', text, lang),
  },
  word: {
    open: (p) => call('word:open', p),
    save: (model, o) => call('word:save', model, o),
    pdf: (html, o) => call('word:pdf', html, o),
    setDirty: (n) => call('word:dirty', n),
    fromPdf: () => call('word:fromPdf'),
  },
  annot: {
    quads: (i, p, q) => call('annot:quads', i, p, q),
    list: (i) => call('annot:list', i),
    markup: (i, t, q, c, o) => call('annot:markup', i, t, q, c, o),
    ink: (i, s, c, w) => call('annot:ink', i, s, c, w),
    shape: (i, o) => call('annot:shape', i, o),
    note: (i, x, y, t, c) => call('annot:note', i, x, y, t, c),
    stamp: (i, r, b) => call('annot:stamp', i, r, b),
    text: (i, o) => call('annot:text', i, o),
    move: (i, k, dx, dy) => call('annot:move', i, k, dx, dy),
    resize: (i, k, r) => call('annot:resize', i, k, r),
    color: (i, k, c) => call('annot:color', i, k, c),
    contents: (i, k, t) => call('annot:contents', i, k, t),
    remove: (i, k) => call('annot:delete', i, k),
    eraseHits: (i, pts, r) => call('annot:eraseHits', i, pts, r),
    erase: (i, pts, r) => call('annot:erase', i, pts, r),
    erasePart: (i, pts, r) => call('annot:erasePart', i, pts, r),
    imageAt: (i, x, y) => call('page:imageAt', i, x, y),
  },
  sigs: {
    list: () => call('sig:list'),
    add: (d, w, h) => call('sig:add', d, w, h),
    remove: (id) => call('sig:delete', id),
    pickImage: () => call('sig:pickImage'),
  },
  pathOf: (file) => webUtils.getPathForFile(file),
  onOpenPath: (cb) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
});
