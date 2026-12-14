// Test PDF'i uretir: ekran goruntusundeki gibi dar sutunlu tablolar + paragraflar (Chromium printToPDF)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const html = `<!doctype html><meta charset="utf-8"><style>
body{font:10.5pt "Times New Roman",serif;margin:0}
table{border-collapse:collapse;width:100%;margin:8px 0}
td{border:1px solid #000;padding:3px 5px;vertical-align:top;font-size:10pt}
td.l{font-weight:bold;width:13%}
.e{word-break:break-all}
h1{font-size:11pt;text-align:center;margin:0 0 6px}
p{margin:6px 0;text-align:justify}
</style>
<div style="text-align:right">January 1, 2026</div>
<h1>SYLLABUS for ABC101 SAMPLE COURSE</h1>
<div><b>Semester and Year of Study:</b> 2026-2027 Fall</div>
<div><b>Type of the course:</b> Required</div>
<div><b>Language of Instruction:</b> English</div>
<table>
<tr><td class="l">Instructor:</td><td>Prof. Dr. Ayşe ÖRNEK</td><td>Dr. Öğr. Üyesi Mehmet DENEME</td><td>Dr. Öğr. Üyesi Zeynep ŞABLON ÇALIŞKAN</td></tr>
<tr><td class="l">Lecture hours:</td><td>ABC101.01<br>T6T7 Th1Th2 F5</td><td>ABC101.02<br>W6W7W8 F1F2</td><td>ABC101.03<br>T6T7 Th1Th2 F5</td></tr>
<tr><td class="l">Office hours:</td><td>Room: B-101 By appointment (via email)</td><td>B-102 By appointment (via email)</td><td>B-103 By appointment (via email)</td></tr>
<tr><td class="l">E-mail:</td><td class="e">ayse.ornek@example.edu</td><td class="e">mehmet.deneme@example.edu</td><td class="e">zeynep.sablon.caliskan@example.edu</td></tr>
</table>
<table><tr><td class="l" style="width:14%">Instructor:</td><td>Ayşe ÖRNEK</td><td>Zeynep ŞABLON ÇALIŞKAN</td></tr>
<tr><td class="l">PS hours:</td><td>ABC101-PS.01 F6<br>ABC101-PS.02 F3</td><td>ABC101-PS.03<br>F6</td></tr></table>
<p><b>Course Content:</b> Sequences. Infinite series. Positive series. Integral test. Comparison tests. The ratio and root tests. Alternating series. Power series. Taylor and Maclaurin series. Parametric equations. Polar coordinates. Vectors in space. The dot and cross products. Lines and planes in space. Functions of several variables. Limits and continuity.</p>
<p><b>The course objective:</b><br>The objective of this course is to teach students the basic theory and applications of differential and integral calculus and to apply these concepts to multivariable problems; to equip them with the ability to construct, analyze, and interpret mathematical models for problem-solving.</p>
<div style="text-align:left"><b>Course Learning Outcomes:</b><br>1. know the concept of infinite sequences and series,<br>2. know tests used to determine the convergence of series of nonnegative terms</div>`;
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4', margins: { top: 0.7, bottom: 0.7, left: 0.9, right: 0.9 }, printBackground: true });
  fs.writeFileSync(process.env.PS_OUT_PDF, pdf);
  console.log('ok', pdf.length);
  app.exit(0);
});
