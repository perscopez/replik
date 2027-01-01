# Replik · Chrome MV3

Depo kökünde `chrome/build.sh` çalıştır. Chrome 123 veya daha yenisinde
`chrome://extensions` → **Geliştirici modu** → **Paketlenmemiş öğe yükle**
ile `chrome/dist/` klasörünü seç. Kaynak değişince yeniden derleyip uzantıyı yenile.

Arayüz ve iş mantığı Safari ile aynı `extension/` kaynaklarından gelir.
Derleme sözlük dosyalarına aynı diskte sabit bağlantı (hard link) kurar;
`dist/` altını elle düzenleme. Chrome ve Safari kullanıcı verileri ayrıdır.
Wortgarten ayarı boş olarak paketlenir.

## Cihazda çeviri

- **macOS 26+** ve uyumlu Xcode araçları: `chrome/install-host.sh`, Safari’nin
  kullandığı `app/Native.swift` kodunu derler. Yalnız geçerli kullanıcı için
  Google Chrome’a kaydeder; eski kurulum varsa önce yedekler. Chrome'u
  yeniden başlatıp **Replik → Ayarlar → Çeviri ve çevrimdışı** listesini kontrol et.
  Apple çevirisi, konuşma tanıma ve Apple Intelligence özellikleri cihazda
  kullanılabilen modellere bağlıdır.
- **Köprü yoksa** Replik, Chrome’un yerel Translator API’sini dener.
  Desteklenen dil çiftlerinde aynı ekranda **Dil paketini indir** düğmesi görünür.
  Paket veya API yoksa sözlük çalışmaya devam eder; metin çevrimiçi bir çeviri
  hizmetine gönderilmez. Konuşma tanıma ve Apple Intelligence için köprü gerekir.

Köprü `~/Library/Application Support/Replik/Chrome/HostBridge`, kayıt dosyası
`~/Library/Application Support/Google/Chrome/NativeMessagingHosts/local.replik.json`
konumundadır. Manifestteki açık anahtar, uzantı kimliğini sabit tutar.
Kurulum kayıt dosyasında yalnız bu kimliğe izin verir.
