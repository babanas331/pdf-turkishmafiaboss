// Office belgesi (pptx) acma testi: LibreOffice ile PDF'e cevrilip sekmede acilir
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
require('../src/main.js');
const OUT = process.env.PS_OUT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(1500);
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, n), (await win.webContents.capturePage()).toPNG());
  const t0 = Date.now();
  win.webContents.send('open-path', process.env.PS_FILE);
  await sleep(1000);
  console.log('busy text:', await js(`document.querySelector('#busyText').textContent`));
  for (let i = 0; i < 60; i++) { if (await js(`document.querySelector('#busy').hidden`)) break; await sleep(1000); }
  console.log('sure sn', Math.round((Date.now() - t0) / 1000));
  await sleep(2500);
  console.log(await js(`(() => { const S = window.__ps.S; return JSON.stringify({ tabs: S.tabs.length, name: document.querySelector('#docname').textContent, pages: S.pages.length, path: S.doc && S.doc.path, dirty: S.dirty, title: document.title }); })()`));
  console.log('paragraf kutulari', await js(`document.querySelectorAll('.lb.para').length`));
  await shot('office1.png');
  // ayni dosya tekrar acilirsa yeni sekme acilmamali
  win.webContents.send('open-path', process.env.PS_FILE);
  await sleep(1500);
  console.log('sekme sayisi (tekrar acinca)', await js(`window.__ps.S.tabs.length`));
  // gecici klasor temizlendi mi
  const tmp = require('os').tmpdir();
  console.log('kalan pdfstudio-* gecici klasor:', fs.readdirSync(tmp).filter((f) => f.startsWith('pdfstudio-')).length);
  app.exit(0);
});
