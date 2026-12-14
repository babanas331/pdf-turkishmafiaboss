// Okuma araclari (ana surec): kelime bulma, sayfa metni, ceviri (internet varken online, yokken yerel model),
// sozluk (kelimenin anlami), ozet (yerel, cikarimsal), sesli okuma (internet gerekir)
const fs = require('fs');
const path = require('path');

// ---- metin yardimcilari ---------------------------------------------------------------
const TR_CH = /[çğıöşüÇĞİÖŞÜ]/;
const TR_WORDS = new Set('bir ve bu da de için ile gibi daha çok olarak olan ancak ise kadar sonra veya ama her ne ya en var olduğu şey'.split(' '));
const EN_WORDS = new Set('the of and to in is that for it as with was on are by this be or from at an which not have has can will their'.split(' '));
function detectLang(text) {
  const s = String(text || '').slice(0, 4000);
  const words = s.toLowerCase().match(/[a-zçğıöşüâîû']+/g) || [];
  if (!words.length) return 'other';
  let tr = 0, en = 0;
  for (const w of words) { if (TR_WORDS.has(w)) tr++; if (EN_WORDS.has(w)) en++; }
  const trChars = (s.match(/[çğıöşüÇĞİÖŞÜ]/g) || []).length / Math.max(1, s.length);
  if (tr > en && (tr >= 2 || trChars > 0.01)) return 'tr';
  if (en > tr && en >= 2) return 'en';
  if (trChars > 0.012) return 'tr';
  if (words.length < 6 && !trChars) return 'en';
  return 'other';
}

function pageTextFromLines(lines) {
  const byBlock = new Map();
  for (const l of lines) {
    if (!byBlock.has(l.block)) byBlock.set(l.block, []);
    byBlock.get(l.block).push(l.text.trim());
  }
  const paras = [];
  for (const arr of byBlock.values()) {
    let t = '';
    for (const x of arr) {
      if (!x) continue;
      if (!t) t = x;
      else if (/[-­]$/.test(t) && /^[a-zçğıöşü]/.test(x)) t = t.replace(/[-­]$/, '') + x; // satir sonu tire birlestir
      else t += ' ' + x;
    }
    if (t) paras.push(t);
  }
  return paras.join('\n\n');
}

// ---- kelime bulma (sayfa koordinati, PDF puani) ------------------------------------
let mupdfMod = null;
async function mupdf() { if (!mupdfMod) mupdfMod = await import('mupdf'); return mupdfMod; }
const isWordCh = (c) => /[\p{L}\p{N}]/u.test(c);

async function wordAt(engine, i, x, y) {
  await mupdf();
  const page = engine.page(i);
  const st = page.toStructuredText('preserve-whitespace');
  const words = [];
  let line = null;
  const closeWord = () => { if (line && line.cur && line.cur.chars.length) { line.words.push(line.cur); } if (line) line.cur = null; };
  st.walk({
    beginLine() { line = { words: [], cur: null, text: '' }; },
    onChar(c, origin, font, size, quad) {
      if (!line) return;
      line.text += c;
      if (!c.trim()) { closeWord(); return; }
      if (!line.cur) line.cur = { chars: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
      line.cur.chars.push(c);
      const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
      const b = line.cur.box;
      b[0] = Math.min(b[0], ...xs); b[1] = Math.min(b[1], ...ys); b[2] = Math.max(b[2], ...xs); b[3] = Math.max(b[3], ...ys);
    },
    endLine() {
      closeWord();
      if (line) { for (const w of line.words) words.push({ w, ctx: line.text.trim() }); }
      line = null;
    },
  });
  st.destroy && st.destroy();
  const tol = 1.5;
  let hit = words.find(({ w }) => x >= w.box[0] - tol && x <= w.box[2] + tol && y >= w.box[1] - tol && y <= w.box[3] + tol);
  if (!hit) return null;
  // basindaki/sonundaki noktalamayi ayikla
  const chars = hit.w.chars;
  let a = 0, b = chars.length;
  while (a < b && !isWordCh(chars[a])) a++;
  while (b > a && !isWordCh(chars[b - 1])) b--;
  if (a >= b) return null;
  const word = chars.slice(a, b).join('');
  const box = hit.w.box;
  const full = chars.length || 1;
  const x0 = box[0] + (box[2] - box[0]) * (a / full), x1 = box[0] + (box[2] - box[0]) * (b / full);
  return { word, rect: [x0, box[1], x1, box[3]], context: hit.ctx.slice(0, 300) };
}

function pageText(engine, i) { return pageTextFromLines(engine.getLines(i)); }

// ---- ceviri --------------------------------------------------------------------------
const FETCH_MS = 9000;
async function fetchT(url, opt = {}, ms = FETCH_MS) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opt, signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0', ...(opt.headers || {}) } }); }
  finally { clearTimeout(t); }
}
function splitChunks(text, max) {
  const out = [];
  let cur = '';
  const parts = text.split(/(\n+)/);
  const push = () => { if (cur) { out.push(cur); cur = ''; } };
  for (const p of parts) {
    if (p.length > max) {
      push();
      const sents = p.match(/[^.!?]+[.!?]*\s*/g) || [p];
      for (const s of sents) { if (cur.length + s.length > max) push(); cur += s; }
      continue;
    }
    if (cur.length + p.length > max) push();
    cur += p;
  }
  push();
  return out;
}
async function onlineTranslateChunk(chunk) {
  const r = await fetchT('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'q=' + encodeURIComponent(chunk),
  });
  if (!r.ok) throw new Error('Çeviri servisi yanıt vermedi (' + r.status + ')');
  const j = await r.json();
  return { text: (j[0] || []).map((x) => x[0] || '').join(''), lang: j[2] || 'auto' };
}

// yerel model (resources/mt veya vendor/mt altinda en-tr); yoksa devre disi
const MT_DIRS = [path.join(process.resourcesPath || '', 'mt'), path.join(__dirname, '..', 'vendor', 'mt')];
const mtDir = () => MT_DIRS.find((d) => fs.existsSync(path.join(d, 'en-tr', 'config.json')));
let localPipe = null;
async function localTranslate(text) {
  const dir = mtDir();
  if (!dir) throw new Error('Internet yok ve yerel çeviri modeli bulunamadı.');
  if (detectLang(text) !== 'en') throw new Error('Internet yokken yalnız İngilizce metin Türkçeye çevrilebilir.');
  if (!localPipe) {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = dir + path.sep;
    localPipe = await pipeline('translation', 'en-tr', { dtype: 'q8' });
  }
  const paras = text.split(/\n{2,}/);
  const out = [];
  for (const para of paras) {
    const sents = para.match(/[^.!?]+[.!?]*\s*/g) || [para];
    const res = [];
    for (const s of sents) {
      if (!s.trim()) continue;
      const r = await localPipe(s.trim(), { max_new_tokens: 256 });
      res.push((r[0] && r[0].translation_text) || '');
    }
    out.push(res.join(' '));
  }
  return out.join('\n\n');
}

async function translate(text, online) {
  text = String(text || '').trim();
  if (!text) return { text: '', mode: 'none', note: '' };
  if (detectLang(text) === 'tr' && !online.force) return { text, mode: 'none', note: 'Metin zaten Türkçe.' };
  if (online.value) {
    try {
      const out = [];
      let lang = 'auto';
      for (const c of splitChunks(text, 3500)) { const r = await onlineTranslateChunk(c); out.push(r.text); lang = r.lang; }
      if (lang === 'tr') return { text, mode: 'none', note: 'Metin zaten Türkçe.' };
      return { text: out.join(''), mode: 'online', lang };
    } catch (e) { /* internet yoksa yerel modele dus */ }
  }
  return { text: await localTranslate(text), mode: 'local', lang: 'en' };
}

// ---- sozluk -------------------------------------------------------------------------
const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
async function defineTdk(word) {
  const r = await fetchT('https://sozluk.gov.tr/gts?ara=' + encodeURIComponent(word));
  if (!r.ok) return null;
  const j = await r.json();
  if (!Array.isArray(j) || !j.length) return null;
  const meanings = [];
  for (const e of j.slice(0, 2)) {
    for (const a of (e.anlamlarListe || []).slice(0, 5)) {
      const pos = (a.ozelliklerListe || []).map((o) => o.tam_adi).filter(Boolean).join(', ');
      const ex = (a.orneklerListe || [])[0];
      meanings.push({ pos, text: stripHtml(a.anlam), example: ex ? stripHtml(ex.ornek) : '' });
    }
  }
  return meanings.length ? { source: 'TDK Sözlük', word: j[0].madde || word, meanings, lang: 'tr' } : null;
}
async function defineEn(word) {
  const r = await fetchT('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word.toLowerCase()));
  if (r.ok) {
    const j = await r.json();
    if (Array.isArray(j) && j.length) {
      const meanings = [];
      for (const m of j[0].meanings || []) for (const d of (m.definitions || []).slice(0, 2)) meanings.push({ pos: m.partOfSpeech || '', text: d.definition, example: d.example || '' });
      if (meanings.length) return { source: 'Dictionary API', word: j[0].word || word, meanings: meanings.slice(0, 5), phonetic: j[0].phonetic || '', lang: 'en' };
    }
  }
  const w = await fetchT('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(word.toLowerCase()));
  if (!w.ok) return null;
  const j = await w.json();
  const meanings = [];
  for (const e of j.en || []) for (const d of (e.definitions || []).slice(0, 2)) { const t = stripHtml(d.definition); if (t) meanings.push({ pos: e.partOfSpeech || '', text: t, example: '' }); }
  return meanings.length ? { source: 'Wiktionary', word, meanings: meanings.slice(0, 5), lang: 'en' } : null;
}
async function define(word, context, online) {
  word = String(word || '').trim();
  if (!word) throw new Error('Kelime bulunamadı.');
  if (!online.value) throw new Error('Kelimenin anlamı için internet gerekir.');
  const ctxLang = context ? detectLang(context) : 'other';
  const order = (TR_CH.test(word) || ctxLang === 'tr') ? [defineTdk, defineEn] : [defineEn, defineTdk];
  let res = null;
  for (const f of order) { try { res = await f(word); } catch (e) { res = null; } if (res) break; }
  if (!res) return { word, meanings: [], source: '', note: 'Bu kelime için anlam bulunamadı.' };
  if (res.lang === 'en') {
    // Ingilizce tanimlar Turkce aciklamayla da gosterilir (kelime ceviri degil, tanimin aciklamasi)
    for (const m of res.meanings.slice(0, 4)) {
      try { m.tr = (await onlineTranslateChunk(m.text)).text; } catch (e) { /* yoksay */ }
    }
  }
  return res;
}

// ---- ozet (yerel, cikarimsal) -----------------------------------------------------
const STOP = new Set(('the of and to in is that for it as with was on are by this be or from at an which not have has can will their been were also its into than then these those such other more most some any each both about over under between while when where what who whom how why but if so do does did done may might must shall should would could your you we our us they them he she his her i me my there here than very just only ' +
  'bir ve bu da de için ile gibi daha çok olarak olan ancak ise kadar sonra veya ama her ne ya en var olduğu şey ki mi mı mu mü ben sen biz siz onlar bunu şu o ondan bunun olan olarak ayrıca hem hiç çünkü ise gibi göre üzere kendi').split(' '));
const ABBR = /(?:\b(?:Dr|Prof|Doç|Yrd|Öğr|Üyesi|vs|vb|vd|No|Fig|Eq|Mr|Mrs|Ms|St|Inc|al|etc|e\.g|i\.e|Sn|Sk|Bkz)|\d)\.$/;
const BULLET = /\s*[•●▪■◦‣▸►○]\s*/;
function splitSentences(text) {
  const out = [];
  // cümle blok/sayfa sonunda kesildiyse (sonraki parça küçük harfle başlıyorsa) parçaları birleştir
  const paras = [];
  for (const p of text.split(/\n+/)) {
    const prev = paras[paras.length - 1];
    if (prev && !/[.!?…:;)"”]\s*$/.test(prev) && /^[a-zçğıöşü]/.test(p)) paras[paras.length - 1] = prev + ' ' + p; else paras.push(p);
  }
  for (const para of paras) {
    for (const chunk of para.replace(/[ \t]+/g, ' ').split(BULLET)) {
      const pieces = chunk.split(/(?<=[.!?…])\s+(?=[A-ZÇĞİÖŞÜ“"'(\d])/);
      const merged = [];
      for (const p of pieces) {
        const prev = merged[merged.length - 1];
        if (prev && ABBR.test(prev)) merged[merged.length - 1] = prev + ' ' + p; else merged.push(p);
      }
      merged.forEach((s, k) => {
        s = s.replace(/\s+/g, ' ').trim();
        const w = s.split(' ');
        const caps = w.filter((x) => /^[A-ZÇĞİÖŞÜ0-9]/.test(x)).length / w.length;
        const ended = /[.!?…:;)"”]$/.test(s);
        if (s.length >= 25 && s.length <= 600 && w.length >= 5 && (ended || w.length >= 9) && caps < 0.7) out.push({ s, first: k === 0 });
      });
    }
  }
  return out;
}
const CUE = /\b(?:sonuç|özetle|önemli|temel|amaç|tanım|denir|anlamına gel|demektir|dolayısıyla|bu nedenle|in conclusion|in summary|overall|important|key|main|defined as|refers to|means|therefore|thus|significant|aim|goal|purpose)\b/i;
const WEAK_START = /^(?:ancak|fakat|ama|ayrıca|örneğin|bunun|bunlar|bu |şu |o |and |but |however|for example|for instance|this |these |that |it |they )/i;
const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
function summarize(text, size) {
  text = String(text || '').trim();
  const items = splitSentences(text);
  const total = items.length;
  if (total < 4) {
    if (text.length <= 700) return { summary: text, count: total, total };
    const cut = text.slice(0, 700);
    const at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'));
    return { summary: (at > 300 ? cut.slice(0, at + 1) : cut) + '…', count: total, total };
  }
  const sents = items.map((x) => x.s);
  const toks = sents.map((s) => (s.toLocaleLowerCase('tr').match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)).map(stem));
  const df = new Map(), tf = new Map();
  for (const t of toks) { for (const w of t) tf.set(w, (tf.get(w) || 0) + 1); for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1); }
  const idf = (w) => Math.log(1 + total / (df.get(w) || 1));
  // cumle vektorleri (tf*idf), kosinus benzerligi
  const vecs = toks.map((t) => { const v = new Map(); for (const w of t) v.set(w, (v.get(w) || 0) + idf(w)); return v; });
  const norms = vecs.map((v) => Math.sqrt([...v.values()].reduce((a, x) => a + x * x, 0)) || 1);
  const sim = (i, j) => { const [a, b] = vecs[i].size < vecs[j].size ? [vecs[i], vecs[j]] : [vecs[j], vecs[i]]; let d = 0; for (const [w, x] of a) { const y = b.get(w); if (y) d += x * y; } return d / (norms[i] * norms[j]); };
  const S = Array.from({ length: total }, () => new Float64Array(total));
  for (let i = 0; i < total; i++) for (let j = i + 1; j < total; j++) { const v = sim(i, j); S[i][j] = S[j][i] = v; }
  // TextRank: baska cumlelerle cok ortak olan cumle onemlidir
  let pr = new Float64Array(total).fill(1 / total);
  const rowSum = S.map((r) => r.reduce((a, x) => a + x, 0) || 1);
  for (let it = 0; it < 40; it++) {
    const nx = new Float64Array(total).fill(0.15 / total);
    for (let j = 0; j < total; j++) for (let i = 0; i < total; i++) if (S[j][i]) nx[i] += 0.85 * pr[j] * S[j][i] / rowSum[j];
    pr = nx;
  }
  // konu agirligi: sik gecen anlamli kelimeler
  const topic = toks.map((t) => { if (!t.length) return 0; let s = 0; for (const w of t) { const f = tf.get(w); if (f > 1) s += Math.log(1 + f) * idf(w); } return s / Math.pow(t.length, 0.7); });
  const norm = (a) => { const m = Math.max(...a) || 1; return Array.from(a, (x) => x / m); };
  const p1 = norm(pr), p2 = norm(topic);
  const base = sents.map((s, i) => {
    let v = 0.6 * p1[i] + 0.4 * p2[i];
    if (items[i].first) v *= 1.1;
    if (i < 3) v *= 1.15;
    if (CUE.test(s)) v *= 1.15;
    if (WEAK_START.test(s)) v *= 0.85;
    if ((s.match(/\d/g) || []).length / s.length > 0.2) v *= 0.7;
    return v;
  });
  const frac = size === 'short' ? 0.08 : size === 'long' ? 0.28 : 0.16;
  const k = Math.max(3, Math.min(16, Math.round(total * (frac + 0.04)), Math.ceil(total * 0.6)));
  // MMR: onemli ama birbirini tekrar etmeyen cumleler
  const chosen = [];
  const lambda = 0.72;
  while (chosen.length < k) {
    let best = -1, bs = -Infinity;
    for (let i = 0; i < total; i++) {
      if (chosen.includes(i)) continue;
      let red = 0;
      for (const c of chosen) red = Math.max(red, S[i][c]);
      const v = lambda * base[i] - (1 - lambda) * red;
      if (v > bs) { bs = v; best = i; }
    }
    if (best < 0) break;
    chosen.push(best);
  }
  chosen.sort((a, b) => a - b);
  return { summary: chosen.map((i) => sents[i]).join('\n\n'), count: chosen.length, total };
}

// ---- sesli okuma (Google TTS, internet gerekir) ---------------------------------------
async function tts(text, lang) {
  text = String(text || '').trim().slice(0, 200);
  if (!text) throw new Error('Okunacak metin yok.');
  const tl = lang === 'tr' ? 'tr' : 'en';
  const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + tl + '&q=' + encodeURIComponent(text);
  for (let k = 0; k < 2; k++) {
    try {
      const r = await fetchT(url, {}, 12000);
      if (r.ok) return Buffer.from(await r.arrayBuffer());
    } catch (e) { /* tekrar dene */ }
  }
  throw new Error('Sesli okuma için internet gerekir.');
}

module.exports = { detectLang, pageText, wordAt, translate, define, summarize, tts, hasLocalModel: () => !!mtDir() };
