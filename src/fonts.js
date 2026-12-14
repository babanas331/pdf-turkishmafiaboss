const fs = require('fs');
const path = require('path');

const DIR = process.env.WINDIR ? path.join(process.env.WINDIR, 'Fonts') : 'C:\\Windows\\Fonts';

// family -> [regular, bold, italic, boldItalic]
const FAMILIES = {
  'Arial': ['arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf'],
  'Times New Roman': ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'],
  'Calibri': ['calibri.ttf', 'calibrib.ttf', 'calibrii.ttf', 'calibriz.ttf'],
  'Cambria': ['cambria.ttc', 'cambriab.ttf', 'cambriai.ttf', 'cambriaz.ttf'],
  'Courier New': ['cour.ttf', 'courbd.ttf', 'couri.ttf', 'courbi.ttf'],
  'Consolas': ['consola.ttf', 'consolab.ttf', 'consolai.ttf', 'consolaz.ttf'],
  'Verdana': ['verdana.ttf', 'verdanab.ttf', 'verdanai.ttf', 'verdanaz.ttf'],
  'Tahoma': ['tahoma.ttf', 'tahomabd.ttf', 'tahoma.ttf', 'tahomabd.ttf'],
  'Segoe UI': ['segoeui.ttf', 'segoeuib.ttf', 'segoeuii.ttf', 'segoeuiz.ttf'],
  'Georgia': ['georgia.ttf', 'georgiab.ttf', 'georgiai.ttf', 'georgiaz.ttf'],
  'Trebuchet MS': ['trebuc.ttf', 'trebucbd.ttf', 'trebucit.ttf', 'trebucbi.ttf'],
  'Candara': ['Candara.ttf', 'Candarab.ttf', 'Candarai.ttf', 'Candaraz.ttf'],
  'Corbel': ['corbel.ttf', 'corbelb.ttf', 'corbeli.ttf', 'corbelz.ttf'],
  'Constantia': ['constan.ttf', 'constanb.ttf', 'constani.ttf', 'constanz.ttf'],
  'Comic Sans MS': ['comic.ttf', 'comicbd.ttf', 'comici.ttf', 'comicz.ttf'],
  'Book Antiqua': ['BOOKOS.TTF', 'BOOKOSB.TTF', 'BOOKOSI.TTF', 'BOOKOSBI.TTF'],
};

// PDF font adi (alt kume oneki / bosluk / tire temizlenmis) icinde aranacak parcalar -> aile
const HINTS = [
  [/timesnewroman|times|tinos|liberationserif|nimbusrom|minion|garamond|palatino|bookman|century|serif(?!.*sans)/, 'Times New Roman'],
  [/arial|helvetica|liberationsans|nimbussan|arimo|swiss/, 'Arial'],
  [/calibri|carlito/, 'Calibri'],
  [/cambria|caladea/, 'Cambria'],
  [/couriernew|courier|liberationmono|nimbusmon|cousine/, 'Courier New'],
  [/consolas/, 'Consolas'],
  [/verdana|dejavusans/, 'Verdana'],
  [/tahoma/, 'Tahoma'],
  [/segoe/, 'Segoe UI'],
  [/georgia/, 'Georgia'],
  [/trebuchet/, 'Trebuchet MS'],
  [/candara/, 'Candara'],
  [/corbel/, 'Corbel'],
  [/constantia/, 'Constantia'],
  [/comicsans/, 'Comic Sans MS'],
  [/bookantiqua/, 'Book Antiqua'],
];

function cleanName(n) {
  return String(n || '').replace(/^[A-Z]{6}\+/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fileFor(family, bold, italic) {
  const set = FAMILIES[family];
  if (!set) return null;
  const idx = bold && italic ? 3 : bold ? 1 : italic ? 2 : 0;
  const f = path.join(DIR, set[idx]);
  return fs.existsSync(f) ? f : null;
}

function listFamilies() {
  return Object.keys(FAMILIES).filter((f) => fileFor(f, false, false));
}

// PDF'teki font bilgisinden en yakin yerel fontu bul
function resolve(pdfFontName, { bold, italic, mono, serif } = {}) {
  const c = cleanName(pdfFontName);
  let family = null;
  for (const [re, fam] of HINTS) {
    if (re.test(c)) { family = fam; break; }
  }
  if (!family) family = mono ? 'Courier New' : serif ? 'Times New Roman' : 'Arial';
  const b = bold || /bold|black|heavy|semibold|demi|bd/.test(c);
  const i = italic || /italic|oblique|ital|(?:^|[^a-z])it$/.test(c);
  return { family, bold: !!b, italic: !!i, file: fileFor(family, b, i) || fileFor(family, false, false) };
}

module.exports = { resolve, fileFor, listFamilies, cleanName };
