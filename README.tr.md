# PDF-TURKİSHMAFİABOSS

[English](README.md) | **Türkçe**

<p align="center"><img src="docs/before-after.png" alt="PDF içinde düzenlenen paragraf" width="760"></p>

<p align="center"><b>Herhangi bir PDF'te paragrafa tıkla, yeniden yaz, bitti. Ücretsiz, çevrimdışı, filigransız, hesapsız.</b></p>

<p align="center"><a href="https://github.com/babanas331/pdf-turkishmafiaboss/releases/latest"><b>⬇️ Windows için indir (taşınabilir .zip)</b></a></p>

## Neden bunu kullanmalısın?

- 💸 **Ücretsiz ve açık kaynak.** Çoğu PDF programında "metni düzenle" aboneliğe bağlı. Burada bedava, filigran ya da üyelik yok.
- 🧹 **Temiz sonuç.** Eski yazı beyaz kutuyla gizlenmez, gerçekten silinir. Kopyala-yapıştır ve arama doğru yazıyı verir.
- 🇹🇷 **Türkçe öncelikli.** ç ğ ı İ ö ş ü hep düzgün çıkar, arama i/İ/ı farkını bilir, UYAP `.udf` dosyaları doğrudan açılır.
- 🔒 **Gizli kalır.** Her şey kendi bilgisayarında çalışır. Sadece okuma araçları (çeviri, anlam, sesli okuma) internete çıkabilir; çevirinin çevrimdışı modeli de var.
- 🧰 **Her şey tek pencerede:** PDF, Word, PowerPoint, Excel ve UDF sekmelerde; OCR, imza ve sayfa araçları da yanında.

**Windows için, yazıyı gerçekten düzenleyen ücretsiz bir PDF düzenleyici.**

Ücretsiz PDF araçlarının çoğu eski yazının üstünü beyaz kutuyla kapatıp üstüne yazar. Bu uygulama eski yazıyı gerçekten siler (gerçek PDF redaction) ve benzer fontla yeniden yazar; dosya temiz, aranabilir ve kopyalanabilir kalır. Bunun etrafında taranmış belge için OCR, imza, not ve çizim, sayfa araçları, Word benzeri bir editör var. Word, PowerPoint, Excel ve UYAP `.udf` dosyalarını da açar. Hepsi sekmeli tek bir pencerede.

---

## ✏️ Gerçek metin düzenleme

- **Tıkla ve yeniden yaz:** hazır PDF'te herhangi bir satıra tıklayıp yeni yazıyı tam oraya yaz.
- **Paragraf modu:** sayfanın düzeninden paragraflar bulunur, bütün paragraf tek blok olarak düzenlenir. Satır kaydırma, sola/sağa/ortaya hizalama ve **iki yana yaslama** var; paragrafın içindeki kalın/italik parçalar korunur. Tablo çizgileri bulunduğu için yazı hücresinin içinde kalır.
- **Satır modu:** başlık, sayı, form alanı ve tek satırlar için.
- **Gerçek silme:** eski yazı beyaz kutuyla gizlenmez, PDF redaction ile kaldırılır.
- **Font eşleştirme:** orijinal font kurulu bir Windows fontuyla eşleşir ve gömülür (Type0 / Identity-H). **Türkçe karakterler (ç ğ ı İ ö ş ü) hep düzgün çıkar.**
- Araç çubuğundan kalın, italik, altı çizili, renk, boyut. Sınırsız **geri al / ileri al** (Ctrl+Z / Ctrl+Y).

## 🔍 Taranmış belgelerde OCR

- Tek tıkla taranmış sayfadaki yazıyı **tesseract.js** ile tanır (Türkçe + İngilizce).
- Görünmez bir metin katmanı eklenir; taranmış sayfa normal PDF gibi **aranabilir, seçilebilir ve düzenlenebilir** olur.

## 🖊️ Not, çizim ve imza

- **Vurgulama**, yapışkan **not**, serbest **kalem**, **şekiller** (dikdörtgen, elips, çizgi, ok), **serbest yazı**.
- Bütün çizgiyi ya da sadece bir parçasını silen **silgi**.
- Her eki taşı, boyutlandır, rengini değiştir; Delete ile sil.
- **İmza:** elle çiz ya da imzanın fotoğrafından oluştur. İmzalar kaydedilir, tek tıkla istediğin sayfaya basılır.

## 📄 Sayfa araçları

- Boş sayfa ekle, **sil**, **yukarı / aşağı taşı**, **döndür**.
- Açık PDF'in içine **başka bir PDF ekle** (birleştirme).
- **Şifreli** PDF'leri açma.
- Küçük resim paneli: kenarından çekerek küçült ya da kapat, küçük düğmeyle geri aç.

## 🗂️ Sekmeler ve oturum

- Başlık çubuğunda **WPS tarzı sekmeler**, her birinde PDF / Word / PPT / Excel rozeti.
- Sürükleyerek sıralama. Sağ tık menüsü: kapat, diğerlerini kapat, sağdakileri kapat, tümünü kapat, klasörde göster.
- Ctrl+W, Ctrl+Tab, orta tıkla kapatma. Zaten açık dosyayı açınca o sekmeye geçer.
- Her sekmenin kendi yakınlaştırması, kaydırması ve geri alma geçmişi var.
- **Oturum geri yükleme:** uygulamayı tekrar açınca sekmelerin, sayfaların ve aktif sekme geri gelir.

## 🔎 Türkçeyi anlayan arama

- Ctrl+F, Enter / Shift+Enter, F3.
- Büyük/küçük harfe, **Türkçe i / İ / ı / I farkına** ve aksanlara takılmaz: "istanbul" yazınca "İSTANBUL"u bulur. İstenirse "tam eşleşme".

## 📝 Office, Word ve UYAP dosyaları

- **.docx, .pptx, .xlsx** açar (arka planda LibreOffice ile çevrilir). Çeviriler önbelleğe alınır; aynı dosya ikinci kez ~3 sn yerine ~10 ms'de açılır.
- Kendi "W" sekmelerinde **Word benzeri editör**: sıfırdan yaz ya da .docx aç, **.docx veya PDF** olarak kaydet. Bir PDF düzenlenebilir Word belgesine de çevrilebilir.
- **UYAP `.udf`** (e-Duruşma/UYAP belge biçimi) dosyaları paragraf, tablo, resim ve biçimleriyle doğrudan açılır.

## 📚 Okuma araçları

- Sayfayı ya da seçili yazıyı **çevir** (internet varken çevrimiçi, yokken yerel model).
- **Anlamına bak:** kelimeye sağ tıkla, "Araştır".
- Sayfayı yerel olarak **özetle**.
- **Sesli oku**.

## 🆕 Yeni belge

- Boş, **çizgili**, **kareli**, **noktalı** sayfa ve hızlı çizim için **Paint** tuvali.
- Bir resmi tek sayfalık PDF'e çevir.

## 🎨 Görünüm

- Açık / koyu tema, vurgu rengi ve açılış ekranında kendi fotoğrafın.
- Başlık çubuğu da temayla birlikte değişir.
- Sıkılınca küçük **"Oyun"** düğmesi: koşu ve nişan poligonu 🙂

---

## Ekran görüntüleri

| Paragraf düzenleme (Türkçe karakter) | Açık tema |
|---|---|
| ![düzenleme](docs/editing.png) | ![açık tema](docs/light-theme.png) |

| Açılış ekranı |
|---|
| ![açılış](docs/start.png) |

---

## Kullanılan teknolojiler

| Parça | Kütüphane |
|---|---|
| Uygulama | **Electron 45** |
| PDF motoru | **mupdf.js** (WebAssembly'ye derlenmiş MuPDF) |
| OCR | **tesseract.js 7** + `tessdata/tur`, `tessdata/eng` |
| Office çevirisi | **LibreOffice** arka planda (`vendor/lo` ya da kurulu olan) |
| Word okuma/yazma | **mammoth**, **docx** |
| UDF | **JSZip** + **@xmldom/xmldom** |
| Çevrimdışı çeviri | **@huggingface/transformers** (isteğe bağlı, `vendor/mt`) |

**Kod haritası:** `src/main.js` (ana süreç, her sekmeye ayrı motor) · `src/engine.js` (metin çıkarma, silme, yeniden yazma) · `src/paragraph.js` · `src/rules.js` (tablo çizgileri) · `src/annots.js` · `src/textsearch.js` · `src/udf.js` · `src/wordio.js` · `src/tools.js` · `src/renderer/*` (arayüz, her özellik kendi dosyasında).

## Çalıştırma

```bash
npm install
npm start
```

LibreOffice sadece Office dosyaları için gerekli: taşınabilir sürümü `vendor/lo` içine koy ya da normal kur. Exe yapmak için README.md'deki `@electron/packager` komutu. Testler: `node test/run.js` (`PS_PDF` = örnek PDF).

## Bilinen sınırlar

- Paragraf sınırı tahmine dayalı, bazen yanlış bölünebilir ya da birleşebilir.
- Uzayan paragraf alttaki yazıyla çakışabilir (uygulama uyarır).
- Paragraf bir sayfadan ötekine akmaz.
- PDF'e gömülü olmayan font en yakın Windows fontuyla değiştirilir.

## Lisans

**AGPL-3.0**, bkz. [LICENSE](LICENSE). Uygulama AGPL-3.0 lisanslı MuPDF motorunu (`mupdf` npm paketi) kullandığı için bütün uygulama da aynı lisansla. `tessdata` dosyaları Tesseract projesine ait (Apache-2.0).
