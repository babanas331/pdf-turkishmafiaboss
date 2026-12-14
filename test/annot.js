// Gelistirme testi: aciklama araclarini gercek fare olaylariyla dener
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
require('../src/main.js');
const OUT = process.env.PS_OUT;
const PDF = process.env.PS_PDF;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => { try {
  await sleep(1500);
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  const wc = win.webContents;
  const js = (c) => wc.executeJavaScript(c);
  const shot = async (n) => fs.writeFileSync(path.join(OUT, n), (await wc.capturePage()).toPNG());
  wc.on('console-message', (e) => console.log('[renderer]', e.message || e));
  const mouse = async (type, x, y, extra = {}) => wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const drag = async (pts) => {
    await mouse('mouseDown', pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) { await mouse('mouseMove', p[0], p[1], { modifiers: ['leftButtonDown'] }); await sleep(30); }
    const l = pts[pts.length - 1];
    await mouse('mouseUp', l[0], l[1]);
    await sleep(700);
  };
  wc.send('open-path', PDF);
  await sleep(2500);
  await js(`document.querySelector('[data-tool=annot]').click()`);
  await sleep(500);
  const geo = await js(`(()=>{const r=document.querySelector('.page').getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width}})()`);
  const k = geo.w / 612;
  const P = (x, y) => [geo.l + x * k, geo.t + y * k];
  const tool = async (t) => { await js(`document.querySelector('[data-t=${t}]').click()`); await sleep(200); };

  await tool('highlight');
  await drag([P(114, 190), P(200, 190), P(330, 190), P(400, 190)]);
  await tool('underline');
  await drag([P(114, 214), P(250, 214)]);
  await tool('strike');
  await drag([P(114, 238), P(230, 238)]);
  await tool('ink');
  await drag([P(60, 270), P(90, 250), P(120, 280), P(150, 255), P(180, 275)]);
  await tool('rect');
  await drag([P(330, 300), P(470, 350)]);
  await tool('ellipse');
  await drag([P(330, 360), P(470, 410)]);
  await tool('arrow');
  await drag([P(60, 330), P(250, 400)]);
  console.log('before note', JSON.stringify(await js(`window.__ps.api.annot.list(0).then(l=>l.map(a=>a.type))`)));
  await shot('a0_before_note.png');
  await tool('note');
  await mouse('mouseDown', ...P(520, 100)); await mouse('mouseUp', ...P(520, 100)); await sleep(300);
  await js(`(()=>{const t=document.querySelector('.notepop textarea'); t.value='Test notu: Türkçe çğıöşü'; document.querySelector('.notepop .ok').click();})()`);
  await sleep(900);
  await tool('text');
  await mouse('mouseDown', ...P(60, 430)); await mouse('mouseUp', ...P(60, 430)); await sleep(300);
  await js(`(()=>{const t=document.querySelector('.atext'); t.value='Serbest metin: Şu İş Çok Güzel'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));})()`);
  await sleep(1200);
  await shot('a1_tools.png');
  console.log('annots', JSON.stringify(await js(`window.__ps.api.annot.list(0).then(l=>l.map(a=>a.type))`)));

  // imza: dialogda ciz
  await js(`document.querySelector('[data-t=sig]').click()`); await sleep(400);
  await js(`document.querySelector('#sigmenu > button').click()`); await sleep(500);
  const cg = await js(`(()=>{const r=document.querySelector('#sigcanvas').getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width,h:r.height}})()`);
  const C = (fx, fy) => [cg.l + fx * cg.w, cg.t + fy * cg.h];
  await drag([C(.1,.6), C(.2,.3), C(.28,.7), C(.38,.35), C(.5,.65), C(.62,.3), C(.75,.6), C(.9,.45)]);
  await shot('a2_sigdlg.png');
  await js(`document.querySelector('#sigsave').click()`); await sleep(800);
  await mouse('mouseMove', ...P(120, 436)); await sleep(200);
  await shot('a3_ghost.png');
  await mouse('mouseDown', ...P(120, 436)); await mouse('mouseUp', ...P(120, 436)); await sleep(1500);
  await shot('a4_placed.png');
  console.log('annots after sig', JSON.stringify(await js(`window.__ps.api.annot.list(0).then(l=>l.map(a=>a.type))`)));
  console.log('sel buttons', await js(`document.querySelector('#aDel').disabled`));
  // tasi: damgayi sec ve surukle
  const sb = await js(`(()=>{const d=document.querySelector('.abox.sel'); if(!d) return null; const r=d.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,r:r.right,b:r.bottom}})()`);
  console.log('sel box', JSON.stringify(sb));
  if (sb) {
    await js(`['pointerdown','pointermove','pointerup','pointercancel'].forEach(t=>document.addEventListener(t,e=>{ if(window.__n===undefined)window.__n=0; if(t!=='pointermove'||window.__n++<4) console.log(t, e.target.className||e.target.tagName, e.buttons, Math.round(e.clientX), Math.round(e.clientY)); },true))`);
    await drag([[sb.x, sb.y], [sb.x - 40, sb.y - 60], [sb.x - 80, sb.y - 120]]);
    console.log('toast after move:', await js(`document.querySelector('#toast').textContent + '|' + document.querySelector('#toast').hidden`), JSON.stringify(await js(`window.__ps.api.annot.list(0).then(l=>l.filter(a=>a.type==='Stamp').map(a=>a.rect))`)));
    // boyutlandir: se kose
    const sb2 = await js(`(()=>{const d=document.querySelector('.abox.sel'); const r=d.getBoundingClientRect(); return {x:r.right-1,y:r.bottom-1}})()`);
    await drag([[sb2.x, sb2.y], [sb2.x + 30, sb2.y + 15], [sb2.x + 60, sb2.y + 30]]);
    await shot('a5_moved_resized.png');
    await wc.sendInputEvent({ type: 'keyDown', keyCode: 'Delete' }); await wc.sendInputEvent({ type: 'keyUp', keyCode: 'Delete' });
    await sleep(1200);
    console.log('after delete', JSON.stringify(await js(`window.__ps.api.annot.list(0).then(l=>l.map(a=>a.type))`)));
  }
  await shot('a6_final.png');
  } catch (e) { console.log('TESTERR', e && e.stack || e); } app.exit(0);
});
