// Yeni boş belge / sayfa üretimi (çizgili, kareli, noktalı, Paint) ve resimden tek sayfalık PDF
let mupdf = null;
async function load() {
  if (!mupdf) mupdf = await import('mupdf');
  return mupdf;
}

const PAPERS = { a4: [595.28, 841.89], a5: [419.53, 595.28], letter: [612, 792] };
const f = (n) => (Math.round(n * 100) / 100).toString();

// Sayfa boyutu (pt): paint için geniş tuval
function pageSize(o) {
  if (o.style === 'paint') return [1000, 700];
  const p = PAPERS[o.paper] || PAPERS.a4;
  return o.landscape ? [p[1], p[0]] : [p[0], p[1]];
}

// Arka plan çizimleri (PDF içerik akışı); sayfa koordinatı sol-alt köşeden başlar
function backdrop(style, w, h) {
  let s = '';
  if (style === 'lined') {
    s += '0.72 0.80 0.92 RG 0.6 w\n';
    for (let y = h - 70; y > 36; y -= 24) s += `36 ${f(y)} m ${f(w - 36)} ${f(y)} l S\n`;
    s += '0.93 0.55 0.55 RG 0.8 w\n' + `66 36 m 66 ${f(h - 36)} l S\n`;
  } else if (style === 'grid') {
    const step = 14.17; // 5 mm
    s += '0.78 0.84 0.92 RG 0.4 w\n';
    for (let x = 28.35; x < w - 20; x += step) s += `${f(x)} 28 m ${f(x)} ${f(h - 28)} l S\n`;
    for (let y = 28.35; y < h - 20; y += step) s += `28 ${f(y)} m ${f(w - 28)} ${f(y)} l S\n`;
  } else if (style === 'dots') {
    const step = 14.17;
    s += '0.55 0.60 0.70 rg\n';
    for (let x = 28.35; x < w - 20; x += step) for (let y = 28.35; y < h - 20; y += step) s += `${f(x - 0.5)} ${f(y - 0.5)} 1 1 re f\n`;
  }
  return s;
}

// o: { style: 'blank'|'lined'|'grid'|'dots'|'paint', paper: 'a4'|'a5'|'letter', landscape: bool }
async function buildBlank(o) {
  const m = await load();
  const doc = new m.PDFDocument();
  const [w, h] = pageSize(o || {});
  const page = doc.addPage([0, 0, w, h], 0, {}, backdrop(o && o.style, w, h));
  doc.insertPage(-1, page);
  const buf = doc.saveToBuffer('compress=yes');
  return Buffer.from(buf.asUint8Array ? buf.asUint8Array() : buf);
}

// Resim dosyası -> sayfa boyutu resme uyan tek sayfalık PDF
async function imageToPdf(bytes) {
  const m = await load();
  const img = new m.Image(Buffer.from(bytes));
  let w = img.getWidth() * 0.75, h = img.getHeight() * 0.75;
  const k = Math.min(1, 1100 / Math.max(w, h));
  w *= k; h *= k;
  const doc = new m.PDFDocument();
  const ref = doc.addImage(img);
  const page = doc.addPage([0, 0, w, h], 0, { XObject: { Im0: ref } }, `q ${f(w)} 0 0 ${f(h)} 0 0 cm /Im0 Do Q`);
  doc.insertPage(-1, page);
  const buf = doc.saveToBuffer('compress=yes');
  return Buffer.from(buf.asUint8Array ? buf.asUint8Array() : buf);
}

module.exports = { buildBlank, imageToPdf };
