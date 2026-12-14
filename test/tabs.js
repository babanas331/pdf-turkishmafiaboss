// Sekme + arama testi: iki PDF acar, arar, sekme degistirir, kapatir, ekran goruntusu alir
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
require('../src/main.js');
const OUT = process.env.PS_OUT;
const PDF1 = process.env.PS_PDF;
const PDF2 = process.env.PS_PDF2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(1500);
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, n), (await win.webContents.capturePage()).toPNG());
  win.webContents.on('console-message', (_e, _l, m) => console.log('[renderer]', m));
  const errs = [];
  win.webContents.on('render-process-gone', () => errs.push('crash'));
  const state = () => js(`(() => { const S = window.__ps.S; return JSON.stringify({ tabs: S.tabs.map(t => ({ id: t.id, dirty: t.dirty })), active: S.active && S.active.id, name: document.querySelector('#docname').textContent, pages: S.pages.length, tabbar: [...document.querySelectorAll('.tabitem')].map(e => e.querySelector('.tname').textContent + (e.classList.contains('active') ? '*' : '') + (e.querySelector('.tdot').hidden ? '' : '(d)')), empty: !document.querySelector('#empty').hidden }); })()`).then((s) => console.log(s));

  console.log('-- 1. ilk pdf');
  win.webContents.send('open-path', PDF1);
  await sleep(2500);
  await state();
  console.log('-- 2. ikinci pdf');
  win.webContents.send('open-path', PDF2);
  await sleep(2500);
  await state();
  await shot('t1_two_tabs.png');
  console.log('-- 3. ayni dosya tekrar -> yeni sekme acilmamali');
  win.webContents.send('open-path', PDF1);
  await sleep(800);
  await state();

  console.log('-- 4. arama (Ctrl+F)');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }))`);
  await sleep(200);
  await js(`(() => { const i = document.querySelector('#findinput'); i.value = 'the'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(1500);
  console.log('count', await js(`document.querySelector('#findcount').textContent`), 'hits-visible', await js(`document.querySelectorAll('.fhit').length`));
  await shot('t2_search.png');
  await js(`document.querySelector('#findnext').click()`);
  await sleep(500);
  console.log('after next', await js(`document.querySelector('#findcount').textContent`), 'cur divs', await js(`document.querySelectorAll('.fhit.cur').length`));
  await js(`document.querySelector('#findprev').click(); document.querySelector('#findprev').click()`);
  await sleep(400);
  console.log('after 2x prev (wrap)', await js(`document.querySelector('#findcount').textContent`));

  console.log('-- 5. Turkce/buyuk-kucuk: ISTANBUL, cigdem');
  for (const q of ['BIBLIOGRAPHY', 'bibliography']) {
    await js(`(() => { const i = document.querySelector('#findinput'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(900);
    console.log(q, await js(`document.querySelector('#findcount').textContent`));
  }
  await js(`document.querySelector('#findexact').click()`);
  await sleep(900);
  console.log('exact BIBLIOGRAPHY ->', await js(`document.querySelector('#findcount').textContent`));
  await js(`document.querySelector('#findexact').click()`);
  await sleep(600);

  console.log('-- 6. ikinci sekmeye gec: arama yeniden calismali');
  await js(`document.querySelectorAll('.tabitem')[1].click()`);
  await sleep(1800);
  await state();
  console.log('count tab2', await js(`document.querySelector('#findcount').textContent`));
  await shot('t3_tab2_search.png');

  console.log('-- 7. sekme 1de duzenleme -> kirli isareti sadece orada');
  await js(`document.querySelectorAll('.tabitem')[0].click()`);
  await sleep(1500);
  await js(`document.querySelector('#findclose').click(); document.querySelector('[data-tool=line]').click()`);
  await sleep(800);
  await js(`(()=>{const l=document.querySelectorAll('.lb')[3]; l.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));})()`);
  await sleep(300);
  await js(`(()=>{const e=document.querySelector('.editor'); e.value='Sekme testi: Çok güzel İŞ'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
  await sleep(1500);
  await state();
  await js(`document.querySelectorAll('.tabitem')[1].click()`);
  await sleep(1200);
  await state();
  console.log('undo disabled on tab2?', await js(`document.querySelector('#btnUndo').disabled`));
  await js(`document.querySelectorAll('.tabitem')[0].click()`);
  await sleep(1200);
  console.log('undo disabled on tab1?', await js(`document.querySelector('#btnUndo').disabled`), 'dirty', await js(`!document.querySelector('#dirty').hidden`));
  await shot('t4_dirty_tab1.png');

  console.log('-- 8. Ctrl+Tab ile gecis');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, bubbles: true }))`);
  await sleep(1000);
  await state();

  console.log('-- 9. kirli olmayan sekmeyi Ctrl+W ile kapat');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, bubbles: true }))`);
  await sleep(1500);
  await state();
  await shot('t5_after_close.png');
  console.log('-- 10. son sekmeyi (kirli) kapat -> bos ekran, sonra yeniden ac');
  await js(`window.confirm = () => true; 0`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, bubbles: true }))`);
  await sleep(1000);
  await state();
  console.log('save disabled', await js(`document.querySelector('#btnSave').disabled`), 'tabbar hidden', await js(`document.querySelector('#tabbar').hidden`), 'title', await js(`document.title`));
  await shot('t6_empty.png');
  win.webContents.send('open-path', PDF2);
  await sleep(2200);
  await state();
  console.log('save disabled', await js(`document.querySelector('#btnSave').disabled`), 'imgs', await js(`document.querySelectorAll('.page img[src]').length`));
  console.log('errors', JSON.stringify(errs));
  app.exit(0);
});
