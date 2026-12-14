// README ekran görüntüleri: örnek PDF'i açar, birkaç durumu kaydeder.
// Kullanım: PS_PDF=ornek.pdf PS_OUT=klasor electron test/screens.js --user-data-dir=<boş klasör>
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
require('../src/main.js');
const OUT = process.env.PS_OUT;
const PDF = process.env.PS_PDF;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(2000);
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, n), (await win.webContents.capturePage()).toPNG());
  await sleep(500);
  await shot('0_start.png');
  win.webContents.send('open-path', PDF);
  await sleep(3000);
  await shot('1_open.png');
  // paragraf düzenleme: "Course Content" paragrafına gir
  await js(`(()=>{const l=document.elementsFromPoint(700,665).find(x=>x.classList&&x.classList.contains('lb')); console.log('hit', !!l); l.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`);
  await sleep(700);
  await shot('2_paragraph_edit.png');
  console.log('spans', await js(`[...document.querySelectorAll('.pedit span')].map(x=>x.textContent.slice(0,30)).join(' | ')`));
  await js(`(()=>{const e=document.querySelector('.pedit'); const sp=[...e.querySelectorAll('span')]; sp.forEach((x,i)=>{ if(i===1) x.textContent=' This whole paragraph was edited inside the PDF. The old text was really removed, then rewritten with a matching font, wrapped and justified again. Türkçe karakterler de sorunsuz: çğıİöşü ÇĞIİÖŞÜ.'; else if(i>1) x.textContent=''; }); e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(500);
  await shot('3_typing.png');
  await js(`document.querySelector('.pedit').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}))`);
  await sleep(2500);
  await shot('4_edited.png');
  await js(`document.documentElement.dataset.theme='light'`);
  await sleep(700);
  await shot('5_light.png');
  app.exit(0);
});
