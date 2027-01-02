# Replik

**İzlerken Almanca öğren.** YouTube’da, bir film veya dizi sitesinde ya da bilgisayarındaki bir videoda altyazının üstüne gel. Replik, kelimenin o cümlede ne anlama geldiğini gösterir.

[**Filmi izle · 0:26**](https://perscopez.github.io/replik/tr.mp4) · [Kurulum](#kurulum) · [Özellik turu](TOUR.tr.md) · [English](README.md)

<a href="https://perscopez.github.io/replik/tr.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://perscopez.github.io/replik/replik-tr-still.webp">
    <img src="https://perscopez.github.io/replik/replik-tr.webp" width="100%" alt="Replik, altyazıdaki Ruf ve an parçalarını birlikte gösteriyor. Kaydedilen cümle Wortgarten’da alıştırmaya dönüşüyor. Türkçe filmi aç.">
  </picture>
</a>

Replik, **Safari ve Chrome** için bir tarayıcı uzantısı. Menüler Türkçe. Almanca altyazının altında Türkçe, İngilizce veya Fransızca çeviriyi açabilirsin.

## İki harf, başka bir anlam

**Ruf mich!** → “Bana seslen!” Peki cümlenin sonundaki **an** neyi değiştiriyor? **Ruf mich an!** → “Beni telefonla ara!”

| 1. **Ruf** üzerine gel | 2. **anrufen** fiilini kaydet | 3. Boşluğa **Ruf** yaz |
| :---: | :---: | :---: |
| ![Altyazıda Ruf ve an birlikte vurgulanıyor](https://perscopez.github.io/replik/film-tr.webp) | ![Kelime kartında çekimler ve filmdeki cümle](https://perscopez.github.io/replik/card-tr.webp) | ![Wortgarten aynı cümlede Ruf cevabını kabul ediyor](https://perscopez.github.io/replik/exercise-tr.webp) |

Replik fiilin iki parçasını birlikte gösterir. Kartı aç, telaffuzu dinle, çekimlere bak ve kelimeyi cümlesiyle kaydet. [Wortgarten](https://github.com/perscopez/wortgarten-showcase) bağlıysa aynı replik bu kez karşına bir soruyla çıkar: **___ mich an!**

## Nerede kullanabilirsin?

![Aynı Almanca replik YouTube’da, bir film sitesinde, dizi sitesinde ve bilgisayardan açılan videoda](https://perscopez.github.io/replik/where-tr.webp)

- **YouTube ve uyumlu film/dizi sitelerinde:** `S` ile repliği tekrarla, `Shift + S` ile yavaşlat, `P` ile konuşma metnini aç. Uzantının siteye ve oynatıcıya erişebilmesi gerekir. Filmdeki siteler örnek olarak tasarlandı.
- **Kendi videolarında:** **Film aç** ile dosyanı seç. Gömülü altyazıyı kullan ya da SRT veya VTT ekle. Hangi dosyaların oynatılacağı tarayıcının kodek desteğine bağlı.
- **Yazılarda ve konuşma metinlerinde:** sayfada bir kelimeye dokun ya da metni çevrimdışı okumak için sakla. İzlerken `B` tuşuyla repliği sahnesiyle birlikte [defterine](TOUR.tr.md#4-replik-defteri) ekleyebilirsin.

[Arayüzü ve kısayolları keşfet →](TOUR.tr.md) · [Klavye kısayolları](TOUR.tr.md#klavye-kısayolları)

## Kurulum

Komutları proje kökünde çalıştır. Uzantıya kullanmak istediğin sitelerde erişim izni ver.

| Tarayıcı | Kurulum |
| --- | --- |
| Chrome 123+ | `chrome/build.sh` çalıştır. `chrome://extensions` sayfasında **Geliştirici modu**nu aç. **Paketlenmemiş öğe yükle** ile `chrome/dist/` klasörünü seç. |
| Mac’te Safari | `app/build.sh` çalıştır, `~/Applications/Replik.app` uygulamasını bir kez aç, ardından **Safari → Ayarlar → Uzantılar** bölümünden etkinleştir. İmzasız derlemeler için [Safari yönergesine](REFERENCE.md#safari-mac) bak. |
| iPhone ve iPad’de Safari | İmzalama ve yükleme için [cihaz kurulumunu](REFERENCE.md#safari-iphone--ipad) izle. |

**İlk deneme:** Almanca bir video aç. Altyazıda bir kelimenin üstüne gel ya da kelimeye dokun. Kartı kaydet. Sözlük ve defter cihazında çalışır; internetten video izlemek için bağlantı gerekir.

### Wortgarten bağlantısı (isteğe bağlı)

[Wortgarten’ı açıp](https://wortgarten-beta.vercel.app) uzantısız da çalışabilirsin. Kaydettiğin Almanca kelimelerin aktarılması için **derlemeden önce** `extension/wortgarten.example.json` dosyasını örnek alarak `extension/wortgarten.json` oluştur. İki uygulamayı aynı Wortgarten sunucusuna bağla ve Replik araç çubuğundan aynı hesaba giriş yap. Senkronizasyon, seçtiğin kelimeleri ve çalışma bağlamını hesabına aktarır; video dosyanı göndermez.

[Teknik rehber](REFERENCE.md) · [Gizlilik ve veriler](REFERENCE.md#privacy--data) · [Kod lisansı: MIT](LICENSE) · [Sözlük lisansları](NOTICE) · [Kaynaklar](TOUR.tr.md#kaynaklar)
