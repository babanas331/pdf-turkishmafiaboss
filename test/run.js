// Gelistirme testi: uygulamayi acar, ornek PDF'te duzenleme yapar, ekran goruntusu alir
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
require('../src/main.js');
const OUT = process.env.PS_OUT;
const PDF = process.env.PS_PDF;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(1500);
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, n), (await win.webContents.capturePage()).toPNG());
  win.webContents.on('console-message', (_e, _l, m) => console.log('[renderer]', m));
  win.webContents.send('open-path', PDF);
  await sleep(2500);
  await shot('s1_open.png');
  if (process.env.PS_TOOL) { await js(`document.querySelector('[data-tool=${process.env.PS_TOOL}]').click()`); await sleep(800); }
  console.log('lines', await js(`document.querySelectorAll('.lb').length`));
  if (process.env.PS_EDIT) {
    await js(`(()=>{const l=document.querySelectorAll('.lb')[${process.env.PS_EDIT}]; l.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`);
    await sleep(300);
    await js(`(()=>{const e=document.querySelector('.editor'); e.value='Duzeltilmis yazi: Çok güzel İŞ'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
    await sleep(1500);
    await shot('s2_edited.png');
  }
  if (process.env.PS_PARA) {
    await js(`(()=>{const l=document.querySelectorAll('.lb.para')[${process.env.PS_PARA}]; l.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`);
    await sleep(400);
    await shot('p1_editor.png');
    await js(`(()=>{const e=document.querySelector('.pedit'); const sp=e.querySelector('span'); sp.textContent=sp.textContent.replace('highly','extremely and very much highly'); e.dispatchEvent(new Event('input',{bubbles:true}));
      // 2. span'i italik yap: ilk 3 kelimeyi sec
      const t=sp.firstChild; const r=document.createRange(); r.setStart(t,0); r.setEnd(t,20); const sel=getSelection(); sel.removeAllRanges(); sel.addRange(r);})()`);
    await sleep(200);
    await js(`document.querySelector('#fItalic').click()`);
    await sleep(200);
    await shot('p2_formatted.png');
    await js(`document.querySelector('.pedit').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}))`);
    await sleep(1800);
    await shot('p3_committed.png');
    console.log('toast', await js(`document.querySelector('#toast').textContent`));
  }
  if (process.env.PS_OCR) {
    await js(`document.querySelector('#btnOcr').click(); document.querySelector('[data-ocr=page]').click();`);
    for (let i = 0; i < 90; i++) { await sleep(1000); if (await js(`document.querySelector('#busy').hidden`)) break; }
    await sleep(1500);
    await shot('s3_ocr.png');
    console.log('lines after ocr', await js(`document.querySelectorAll('.lb').length`));
    console.log('toast', await js(`document.querySelector('#toast').textContent`));
    await js(`(()=>{const l=document.querySelectorAll('.lb.para')[2]; l.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`);
    await sleep(400);
    await shot('s3b_ocr_editor.png');
    await js(`(()=>{const e=document.querySelector('.pedit'); const sp=e.querySelector('span'); sp.textContent='OCR PARAGRAF TESTI: bu metin taranmis sayfada yeniden yazildi ve satir sonlarinda otomatik kayiyor, yani uzun cumleler bir sonraki satira geciyor, tam olarak istedigimiz davranis budur.'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));})()`);
    await sleep(2500);
    await shot('s4_ocr_edit.png');
  }
  app.exit(0);
});
