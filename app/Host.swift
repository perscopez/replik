import SafariServices
import SwiftUI
import Translation

@main
enum Main {
  /// `Replik --state` only prints whether Safari has the extension switched on (build.sh asks); otherwise the window opens
  static func main() {
    guard CommandLine.arguments.contains("--state") else { return ReplikApp.main() }
    Task {
      do { print(try await SFSafariExtensionManager.stateOfSafariExtension(withIdentifier: Panel.ext).isEnabled ? "on" : "off") } catch { print("unknown: \(error.localizedDescription)") }
      exit(0)
    }
    dispatchMain()
  }
}

/// The app exists because Safari takes extensions only from an app. Its window says whether Replik is running, what to do next, and which parts of this Mac are missing.
struct ReplikApp: App {
  var body: some Scene {
    Window("Replik", id: "main") { Panel() }
      .windowResizability(.contentMinSize)
      .defaultSize(width: 540, height: 760)
  }
}

/// What the window knows. Empty text and nil mean: not asked yet.
struct Now {
  enum Safari { case asking, on, off, unknown }
  var safari = Safari.asking
  /// "installed", "supported" (not downloaded yet), "unsupported"
  var german = "", germanEn = "", germanFr = "", english = ""
  /// Ear.state: "installed", "here", "supported", "downloading", "unsupported"
  var speech = ""
  /// share of the speech model that has arrived, while this window downloads it
  var coming: Double?
  var speechFailed = false
  /// the pair ("de->tr", "de->en", "de->fr", "en->de") whose translation download did not finish
  var packFailed = ""
  /// Mender.state
  var mend = ""
  var adHoc = Signature.adHoc
}

enum Act { case safariSettings, youTube, germanPack, germanEnPack, germanFrPack, englishPack, speechModel, intelligenceSettings }

struct Panel: View {
  static let ext = (Bundle.main.bundleIdentifier ?? "") + ".Extension"

  @State private var now = Now()
  @State private var download: TranslationSession.Configuration?
  @State private var speechDownload: Progress?

  var body: some View {
    Sheet(now: now, act: act)
      .frame(minWidth: 420, idealWidth: 540, minHeight: 420, idealHeight: 760)
      .task {
        while !Task.isCancelled {
          await look()
          try? await Task.sleep(for: .seconds(speechDownload == nil ? 2 : 0.5))
        }
      }
      // the system shows its own sheet that asks before it downloads
      .translationTask(download) { session in
        let from = session.sourceLanguage?.languageCode?.identifier ?? ""
        let to = session.targetLanguage?.languageCode?.identifier ?? ""
        let asked = "\(from)->\(to)"
        do { try await session.prepareTranslation() } catch { now.packFailed = asked }
        await look()
      }
  }

  private func look() async {
    do { now.safari = try await SFSafariExtensionManager.stateOfSafariExtension(withIdentifier: Self.ext).isEnabled ? .on : .off }
    catch { now.safari = .unknown }
    now.german = await Translator.state(from: "de", to: "tr")
    now.germanEn = await Translator.state(from: "de", to: "en")
    now.germanFr = await Translator.state(from: "de", to: "fr")
    now.english = await Translator.state(from: "en", to: "de")
    now.speech = await Ear.state("de")
    now.mend = Mender.state
    if let p = speechDownload {
      if await Ear.coming("de") === p { now.coming = p.fractionCompleted }
      else { speechDownload = nil; now.coming = nil; now.speechFailed = now.speech != "installed" && now.speech != "here" }
    }
  }

  private func act(_ what: Act) {
    switch what {
    case .safariSettings: openSafariSettings()
    case .youTube: openYouTube()
    case .germanPack: fetchPack("de", "tr")
    case .germanEnPack: fetchPack("de", "en")
    case .germanFrPack: fetchPack("de", "fr")
    case .englishPack: fetchPack("en", "de")
    case .speechModel:
      now.speechFailed = false; now.coming = 0
      Task {
        speechDownload = await Ear.fetch("de")
        if speechDownload == nil { now.coming = nil; await look(); now.speechFailed = now.speech == "supported" }
      }
    case .intelligenceSettings:
      if let url = URL(string: "x-apple.systempreferences:com.apple.Siri-Settings.extension") { NSWorkspace.shared.open(url) }
    }
  }

  private func fetchPack(_ from: String, _ to: String) {
    now.packFailed = ""
    let source = Locale.Language(identifier: from), target = Locale.Language(identifier: to)
    // asked a second time for the same pair (the sheet was closed), the same configuration has to be marked as new
    if download?.source == source, download?.target == target { download?.invalidate() } else { download = .init(source: source, target: target) }
  }

  /// Safari opens its settings at Replik; while it does not list Replik yet, only Safari itself can be brought to the front
  private func openSafariSettings() {
    SFSafariApplication.showPreferencesForExtension(withIdentifier: Self.ext) { error in
      guard error != nil, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari") else { return }
      NSWorkspace.shared.openApplication(at: url, configuration: .init())
    }
  }

  /// Opens YouTube in Safari whatever the default browser is
  private func openYouTube() {
    guard let url = URL(string: "https://www.youtube.com") else { return }
    if let safari = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari") {
      NSWorkspace.shared.open([url], withApplicationAt: safari, configuration: NSWorkspace.OpenConfiguration())
    } else {
      NSWorkspace.shared.open(url)
    }
  }
}

/// The names Safari and the system show, in the language they are likely to show them
private struct Names {
  let settings, extensions, developer, advanced, webFeatures, allowUnsigned, websites, otherSites, allow, intelligence: String
  static let here: Names = {
    switch Locale.preferredLanguages.first?.prefix(2) {
    case "tr": Names(settings: "Ayarlar", extensions: "Genişletmeler", developer: "Geliştirici", advanced: "İleri Düzey",
                     webFeatures: "Web geliştiriciler için özellikleri göster", allowUnsigned: "İmzalanmamış genişletmelere izin ver",
                     websites: "Web Siteleri", otherSites: "Diğer web sitelerine giderken", allow: "İzin Ver", intelligence: "Apple Intelligence ve Siri")
    case "de": Names(settings: "Einstellungen", extensions: "Erweiterungen", developer: "Entwickler", advanced: "Erweitert",
                     webFeatures: "Funktionen für Web-Entwickler anzeigen", allowUnsigned: "Nicht signierte Erweiterungen erlauben",
                     websites: "Websites", otherSites: "Beim Besuch anderer Websites", allow: "Erlauben", intelligence: "Apple Intelligence & Siri")
    default: Names(settings: "Settings", extensions: "Extensions", developer: "Developer", advanced: "Advanced",
                   webFeatures: "Show features for web developers", allowUnsigned: "Allow unsigned extensions",
                   websites: "Websites", otherSites: "When visiting other websites", allow: "Allow", intelligence: "Apple Intelligence & Siri")
    }
  }()
}

/// semantic warning color readable on light and dark macOS windows
private let warnText = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(srgbRed: 0.961, green: 0.773, blue: 0.259, alpha: 1) : NSColor(srgbRed: 0.620, green: 0.400, blue: 0.000, alpha: 1) })
private let okText = Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(srgbRed: 0.373, green: 0.816, blue: 0.616, alpha: 1) : NSColor(srgbRed: 0.082, green: 0.451, blue: 0.278, alpha: 1) })

/// The window's content; it shows what it is told and reports which button was pressed
struct Sheet: View {
  let now: Now
  let act: (Act) -> Void
  private let names = Names.here

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 22) {
        header
        safari
        parts
        shortcuts
      }
      .frame(maxWidth: 560, alignment: .leading)
      .padding(28)
      .frame(maxWidth: .infinity)
    }
    .background(Color(nsColor: .windowBackgroundColor))
  }

  private var header: some View {
    HStack(alignment: .top, spacing: 16) {
      Image(nsImage: NSApp.applicationIconImage)
        .resizable().interpolation(.high)
        .frame(width: 64, height: 64)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        Text("Replik").font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
        Text("Almanca videoda, filmde ve metinde her kelimeye tıkla: anlamını gör, cümlesiyle sakla.")
          .font(.body).foregroundStyle(.secondary).wraps()
      }
    }
  }

  // MARK: Safari: is it on, and the one next step

  private var safari: some View {
    Card {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        Text(headline).font(.title2.weight(.semibold)).wraps().accessibilityAddTraits(.isHeader)
        Spacer(minLength: 0)
        if now.safari == .on { Badge("Açık", "checkmark.circle.fill", okText) }
        if now.safari == .off { Badge("Kapalı", "exclamationmark.circle.fill", warnText) }
      }
      switch now.safari {
      case .asking:
        ProgressView().controlSize(.small).accessibilityLabel("Safari’ye soruluyor")
      case .on:
        Text("Safari’de bir video aç. Kelimelerin, sahnelerin ve ayarların Safari araç çubuğundaki Replik düğmesinde (⌥⇧X).").wraps()
        note("Safari ilk seferde izin sorarsa “her zaman” olan seçeneği seç.")
        Text("YouTube dışındaki sitelerde de kendiliğinden çalışsın istersen: Safari › \(names.settings) › \(names.websites) › Replik › “\(names.otherSites): \(names.allow)”.")
          .font(.callout).foregroundStyle(.secondary).wraps()
        if now.adHoc { note("Safari’yi kapatıp açınca Replik görünmezse \(names.settings) › \(names.developer) › “\(names.allowUnsigned)” kutusunu yeniden işaretle.") }
        buttons {
          Button("YouTube’u Safari’de aç") { act(.youTube) }.buttonStyle(.borderedProminent).controlSize(.large).keyboardShortcut(.defaultAction)
          Button("Safari ayarlarını aç") { act(.safariSettings) }.controlSize(.large)
        }
      case .off, .unknown:
        VStack(alignment: .leading, spacing: 8) {
          ForEach(Array(steps.enumerated()), id: \.offset) { i, text in
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Text("\(i + 1).").monospacedDigit().foregroundStyle(.secondary).fontWeight(.semibold)
              Text(text).wraps()
            }
            .accessibilityElement(children: .combine)
          }
        }
        if now.adHoc { note("Bu kurulumda Apple sertifikası yok: Safari tamamen kapanınca 2. adım yeniden gerekir.") }
        buttons { Button("Safari ayarlarını aç") { act(.safariSettings) }.buttonStyle(.borderedProminent).controlSize(.large).keyboardShortcut(.defaultAction) }
      }
    }
  }

  private var headline: String {
    switch now.safari {
    case .asking: "Safari’ye soruluyor…"
    case .on: "Replik Safari’de açık"
    case .off: "Replik’i Safari’de aç"
    case .unknown: "Safari’deki durum okunamadı"
    }
  }

  private var steps: [String] {
    let open = "Safari › \(names.settings)"
    return now.adHoc
      ? ["\(open) › \(names.advanced): “\(names.webFeatures)” kutusunu işaretle (bir kez yeter).",
         "\(names.developer) sekmesinde “\(names.allowUnsigned)” kutusunu işaretle.",
         "\(names.extensions) sekmesinde Replik’i işaretle."]
      : ["\(open) › \(names.extensions) bölümünü aç.", "Replik’in kutusunu işaretle."]
  }

  // MARK: parts of this Mac

  private var parts: some View {
    VStack(alignment: .leading, spacing: 8) {
      title("Bu Mac’te")
      Card {
        translation(now.german, "de->tr", "Almanca → Türkçe çeviri", .germanPack,
                    ready: "Türkçe altyazısı olmayan videolar bu Mac’te çevrilir; metin dışarı gönderilmez.",
                    missing: "Bu paket olmadan yalnız videonun kendi Türkçe altyazısı görünür.")
        Divider()
        translation(now.germanEn, "de->en", "Almanca → İngilizce çeviri", .germanEnPack,
                    ready: "Çeviri dili İngilizce seçildiğinde videolar ve metinler bu Mac’te çevrilir; metin dışarı gönderilmez.",
                    missing: "Ayarlar’da çeviri dili İngilizce seçiliyse gerekir.")
        Divider()
        translation(now.germanFr, "de->fr", "Almanca → Fransızca çeviri", .germanFrPack,
                    ready: "Çeviri dili Fransızca seçildiğinde videolar ve metinler bu Mac’te çevrilir; metin dışarı gönderilmez.",
                    missing: "Ayarlar’da çeviri dili Fransızca seçiliyse gerekir.")
        Divider()
        translation(now.english, "en->de", "İngilizce → Almanca çeviri", .englishPack,
                    ready: "İngilizce videolara Almanca satır eklenir.",
                    missing: "Yalnız İngilizce videolarda Almanca satır görmek için gerekir.")
        Divider()
        speech
        Divider()
        intelligence
      }
    }
  }

  @ViewBuilder
  private func translation(_ state: String, _ pair: String, _ name: String, _ fetch: Act, ready: String, missing: String) -> some View {
    switch state {
    case "": Part(name, .asking, "")
    case "installed": Part(name, .ready, ready)
    case "supported":
      Part(name, .missing("İndirilmedi"), now.packFailed == pair ? "İndirme tamamlanmadı. İnternet bağlantısını kontrol edip yeniden dene." : missing, button: "Dilleri indir") { act(fetch) }
    default: Part(name, .never("Desteklenmiyor"), "Bu Mac bu çeviriyi yapamıyor. Videonun kendi altyazıları yine görünür.")
    }
  }

  @ViewBuilder
  private var speech: some View {
    let name = "Almanca konuşma tanıma"
    let use = "Altyazısı olmayan film dosyanın repliklerini bu Mac yazar."
    let without = "Altyazısı olan videolar ve filmler onsuz da çalışır."
    if let share = now.coming {
      Part(name, .busy("İndiriliyor"), use, progress: share)
    } else {
      switch now.speech {
      case "": Part(name, .asking, "")
      case "installed", "here": Part(name, .ready, use)
      case "downloading": Part(name, .busy("İndiriliyor"), use)
      case "supported":
        Part(name, .missing("İndirilmedi"), now.speechFailed ? "İndirme tamamlanmadı. İnternet bağlantısını kontrol edip yeniden dene." : "\(use) \(without)", button: "Modeli indir") { act(.speechModel) }
      default: Part(name, .never("Desteklenmiyor"), "Bu Mac konuşma tanıyamıyor. \(without)")
      }
    }
  }

  @ViewBuilder
  private var intelligence: some View {
    let name = "Apple Intelligence"
    let use = "YouTube’un noktasız otomatik altyazısına noktalama ve büyük harf ekler."
    let without = "Onsuz altyazı olduğu gibi görünür."
    switch now.mend {
    case "": Part(name, .asking, "")
    case "available": Part(name, .ready, use)
    case "appleIntelligenceNotEnabled":
      Part(name, .off("Kapalı"), "\(use) \(without) Sistem Ayarları › \(names.intelligence) bölümünden açılır.", button: "Ayarları aç") { act(.intelligenceSettings) }
    case "modelNotReady": Part(name, .busy("Hazırlanıyor"), "macOS modeli indiriyor; bitince kendiliğinden kullanılır. \(without)")
    case "language": Part(name, .never("Almanca yok"), "Bu Mac’teki model Almanca bilmiyor. \(without)")
    default: Part(name, .never("Desteklenmiyor"), "Bu Mac’te Apple Intelligence yok. \(without)")
    }
  }

  // MARK: shortcuts

  private var shortcuts: some View {
    DisclosureGroup {
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 230), spacing: 16, alignment: .topLeading)], alignment: .leading, spacing: 8) {
        ForEach([("⌥⇧X", "Replik penceresi"), ("⌥⇧Z", "Açık sayfayı oku"), ("A  S  D", "Önceki, tekrar, sonraki satır"), ("⇧S", "Satırı yavaş tekrarla"),
                 ("L", "Satırı döngüye al"), ("Q", "Her satırın sonunda dur"), ("B", "Cümleyi deftere kaydet"), ("?", "Tüm kısayollar")], id: \.0) { key, what in
          HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(key).font(.callout.monospaced().weight(.semibold)).frame(minWidth: 48, alignment: .leading)
            Text(what).font(.callout).foregroundStyle(.secondary).wraps()
          }
          .accessibilityElement(children: .combine)
        }
      }
      .padding(.top, 10)
      .frame(maxWidth: .infinity, alignment: .leading)
    } label: {
      title("Safari’de kısayollar")
    }
  }

  private func title(_ text: String) -> some View {
    Text(text).font(.headline).foregroundStyle(Color.secondary).accessibilityAddTraits(.isHeader)
  }

  private func note(_ text: String) -> some View { Text(text).font(.footnote).foregroundStyle(.secondary).wraps() }

  /// side by side while the window is wide enough for both, else one under the other
  private func buttons<V: View>(@ViewBuilder _ content: () -> V) -> some View {
    let inner = content()
    return ViewThatFits(in: .horizontal) {
      HStack(spacing: 10) { inner }
      VStack(alignment: .leading, spacing: 8) { inner }
    }
    .padding(.top, 2)
  }
}

private extension View {
  /// long German and Turkish words go to the next line, nothing is cut off
  func wraps() -> some View { fixedSize(horizontal: false, vertical: true) }
}

private struct Card<Content: View>: View {
  @ViewBuilder let content: Content
  var body: some View {
    VStack(alignment: .leading, spacing: 12) { content }
      .padding(18)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(Color(nsColor: .controlBackgroundColor), in: .rect(cornerRadius: 14, style: .continuous))
      .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color(nsColor: .separatorColor)))
  }
}

private struct Badge: View {
  let text, symbol: String
  let color: Color
  init(_ text: String, _ symbol: String, _ color: Color) { (self.text, self.symbol, self.color) = (text, symbol, color) }
  var body: some View {
    Label(text, systemImage: symbol).font(.callout.weight(.semibold)).foregroundStyle(color).fixedSize()
      .accessibilityElement(children: .ignore).accessibilityLabel("Durum: \(text)")
  }
}

/// One part of the system that Replik uses: its state, what it is good for, and at most one button that gets it
private struct Part: View {
  enum State { case asking, ready, missing(String), off(String), busy(String), never(String) }
  let name: String, state: State, text: String
  var button: String?, progress: Double?
  var action: () -> Void = {}

  init(_ name: String, _ state: State, _ text: String, button: String? = nil, progress: Double? = nil, action: @escaping () -> Void = {}) {
    (self.name, self.state, self.text, self.button, self.progress, self.action) = (name, state, text, button, progress, action)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        Text(name).font(.headline).wraps()
        Spacer(minLength: 0)
        switch state {
        case .asking: ProgressView().controlSize(.small).accessibilityLabel("Kontrol ediliyor")
        case .ready: Badge("Hazır", "checkmark.circle.fill", okText)
        case .missing(let word): Badge(word, "arrow.down.circle", warnText)
        case .off(let word): Badge(word, "exclamationmark.circle", warnText)
        case .busy(let word): Badge(word, "clock", .secondary)
        case .never(let word): Badge(word, "minus.circle", .secondary)
        }
      }
      if !text.isEmpty { Text(text).font(.callout).foregroundStyle(.secondary).wraps() }
      if let progress { ProgressView(value: min(max(progress, 0), 1)).accessibilityLabel("\(name) indiriliyor") }
      if let button { Button(button, action: action).padding(.top, 3).accessibilityLabel("\(button): \(name)") }
    }
  }
}

enum Signature {
  /// Signed without a certificate: Safari then runs the extension only while unsigned extensions are allowed
  static let adHoc: Bool = {
    var code: SecCode?, still: SecStaticCode?, info: CFDictionary?
    guard SecCodeCopySelf([], &code) == errSecSuccess, let code, SecCodeCopyStaticCode(code, [], &still) == errSecSuccess, let still,
          SecCodeCopySigningInformation(still, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess else { return true }
    return (info as? [String: Any])?[kSecCodeInfoTeamIdentifier as String] == nil
  }()
}
