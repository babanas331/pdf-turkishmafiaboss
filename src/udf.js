// UYAP Doküman Formatı (.udf) -> HTML. UDF, içinde content.xml bulunan bir zip dosyasıdır:
// <content> düz metni, <elements> paragraf/tablo/resim yapısını ve biçimleri (başlangıç, uzunluk) tutar.
const JSZip = require('jszip');
const { DOMParser } = require('@xmldom/xmldom');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kids = (el) => Array.from(el.childNodes || []).filter((n) => n.nodeType === 1);
const attr = (el, n) => (el.hasAttribute(n) ? el.getAttribute(n) : null);
const isTrue = (v) => v === 'true' || v === '1';

function colorOf(v) {
  if (v == null || v === '') return null;
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return /^#[0-9a-f]{6}$/i.test(v) ? v : null;
  const u = n >>> 0;
  const rgb = '#' + (u & 0xffffff).toString(16).padStart(6, '0');
  return rgb === '#000000' ? null : rgb;
}

function runHtml(text, el) {
  if (!text) return '';
  let h = esc(text).replace(/\t/g, '&emsp;');
  const st = [];
  const size = parseFloat(attr(el, 'size'));
  if (size > 0 && size !== 12) st.push('font-size:' + size + 'pt');
  const fam = attr(el, 'family');
  if (fam) st.push('font-family:"' + fam.replace(/["<>]/g, '') + '",serif');
  const col = colorOf(attr(el, 'foreground'));
  if (col) st.push('color:' + col);
  if (isTrue(attr(el, 'bold'))) h = '<b>' + h + '</b>';
  if (isTrue(attr(el, 'italic'))) h = '<i>' + h + '</i>';
  if (isTrue(attr(el, 'underline'))) h = '<u>' + h + '</u>';
  if (isTrue(attr(el, 'strikethrough'))) h = '<s>' + h + '</s>';
  return st.length ? '<span style="' + st.join(';') + '">' + h + '</span>' : h;
}

function paragraphHtml(p, text) {
  const st = [];
  const al = parseInt(attr(p, 'Alignment'), 10);
  st.push('text-align:' + ({ 1: 'center', 2: 'right', 3: 'justify' }[al] || 'left'));
  const li = parseFloat(attr(p, 'LeftIndent')); if (li > 0) st.push('margin-left:' + li + 'pt');
  const fi = parseFloat(attr(p, 'FirstLineIndent')); if (fi > 0) st.push('text-indent:' + fi + 'pt');
  let inner = '';
  for (const c of kids(p)) {
    const tag = c.tagName;
    if (tag === 'content') {
      const s = parseInt(attr(c, 'startOffset'), 10), l = parseInt(attr(c, 'length'), 10);
      if (s >= 0 && l > 0) inner += runHtml(text.substr(s, l).replace(/[\r\n]+$/, ''), c);
    } else if (tag === 'tab') inner += '&emsp;';
    else if (tag === 'space') inner += '&nbsp;';
    else if (tag === 'image') {
      const d = attr(c, 'imageData');
      if (d) inner += '<img style="max-width:100%" src="data:image/png;base64,' + d.replace(/[^A-Za-z0-9+/=]/g, '') + '">';
    } else if (tag === 'page-break') inner += '<div style="break-after:page"></div>';
  }
  if (!inner) inner = '<br>';
  return '<p style="' + st.join(';') + '">' + inner + '</p>';
}

function elementsHtml(parent, text) {
  let out = '';
  for (const e of kids(parent)) {
    const tag = e.tagName;
    if (tag === 'paragraph') out += paragraphHtml(e, text);
    else if (tag === 'table') {
      out += '<table style="border-collapse:collapse;width:100%">';
      for (const row of kids(e).filter((x) => x.tagName === 'row')) {
        out += '<tr>';
        for (const cell of kids(row).filter((x) => x.tagName === 'cell')) {
          const span = parseInt(attr(cell, 'colSpan'), 10);
          out += '<td style="border:1px solid #444;padding:3px 5px;vertical-align:top"' + (span > 1 ? ' colspan="' + span + '"' : '') + '>' + elementsHtml(cell, text) + '</td>';
        }
        out += '</tr>';
      }
      out += '</table>';
    } else if (tag === 'page-break') out += '<div style="break-after:page"></div>';
    else if (tag === 'image' && attr(e, 'imageData')) out += '<p><img style="max-width:100%" src="data:image/png;base64,' + attr(e, 'imageData').replace(/[^A-Za-z0-9+/=]/g, '') + '"></p>';
  }
  return out;
}

async function udfToHtml(buf) {
  let xml;
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const zip = await JSZip.loadAsync(buf);
    const f = zip.file('content.xml') || Object.values(zip.files).find((x) => /content\.xml$/i.test(x.name));
    if (!f) throw new Error('UDF dosyasında content.xml bulunamadı');
    xml = await f.async('string');
  } else xml = buf.toString('utf8');
  const doc = new DOMParser({ errorHandler: () => {} }).parseFromString(xml, 'text/xml');
  const root = doc.documentElement;
  if (!root) throw new Error('UDF dosyası okunamadı');
  const ctn = kids(root).find((n) => n.tagName === 'content');
  const text = ctn ? ctn.textContent || '' : '';
  const els = kids(root).find((n) => n.tagName === 'elements');
  let html = els ? elementsHtml(els, text) : '';
  if (!html.trim()) html = text.split(/\r?\n/).map((l) => '<p>' + (esc(l) || '<br>') + '</p>').join('');
  return '<div style="font-family:\'Times New Roman\',serif;font-size:12pt">' + html + '</div>';
}

module.exports = { udfToHtml };
