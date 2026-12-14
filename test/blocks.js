// Blok gorunumu: tum paragraf kutularini cizgiyle gosterip ekran goruntusu alir
const { app } = require('electron');
if (process.env.PS_DPR) app.commandLine.appendSwitch('force-device-scale-factor', process.env.PS_DPR);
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
  win.webContents.send('open-path', process.env.PS_PDF);
  await sleep(2800);
  await js(`(() => { const s = document.createElement('style'); s.textContent = '.lb.para{outline:1px solid rgba(255,60,60,.9)!important;background:rgba(255,60,60,.07)}'; document.head.append(s); document.querySelector('#side').style.display='none'; 0; })()`);
  if (process.env.PS_ZOUT) { await js(`for (let k=0;k<${+process.env.PS_ZOUT};k++) document.querySelector('#zoomOut').click(); 0`); await sleep(1500); }
  if (process.env.PS_NOBOX) await js(`document.querySelectorAll('style').forEach((x) => { if (x.textContent.includes('outline:1px solid rgba(255,60,60')) x.remove(); }); 0`);
  if (process.env.PS_SCROLL) { await js(`document.querySelector('#scroller').scrollTop = ${+process.env.PS_SCROLL}; 0`); await sleep(1200); }
  await sleep(600);
  await shot(process.env.PS_NAME || 'blocks.png');
  console.log('boxes', await js(`document.querySelectorAll('.lb.para').length`), 'dpr', await js(`window.devicePixelRatio`));
  app.exit(0);
});
