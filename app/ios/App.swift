import SafariServices
import SwiftUI
import Translation

/// Replik on iPhone and iPad. Safari takes extensions only from an app, so this one screen says whether Replik is running, what to do next, and which parts of this device are missing.
@main
struct ReplikApp: App {
  var body: some Scene { WindowGroup { Start() } }
}

/// What the screen knows. Empty text and nil mean: not asked yet.
struct Now {
  enum Safari { case asking, on, off, unknown }
  var safari = Safari.asking
  /// iOS 26.2 and later tell an app whether its extension is on, and open its page in Settings
  var canAsk = true
  var pad = false
  /// "installed", "supported" (not downloaded yet), "unsupported"
  var german = "", germanEn = "", germanFr = "", english = ""
  /// Ear.state: "installed", "here", "supported", "downloading", "unsupported"
  var speech = ""
  /// share of the speech model that has arrived, while this screen downloads it
  var coming: Double?
  var speechFailed = false
  /// the pair ("de->tr", "de->en", "de->fr", "en->de") whose translation download did not finish
  var packFailed = ""
  /// Mender.state
  var mend = ""
}

enum Act { case safariSettings, youTube, germanPack, germanEnPack, germanFrPack, englishPack, speechModel }

struct Start: View {
  private static let ext = (Bundle.main.bundleIdentifier ?? "") + ".Extension"

  @Environment(\.scenePhase) private var phase
  @Environment(\.openURL) private var openURL
  @State private var now = Start.first()
  @State private var download: TranslationSession.Configuration?
  @State private var speechDownload: Progress?

  private static func first() -> Now {
    var now = Now(pad: UIDevice.current.userInterfaceIdiom == .pad)
    if #unavailable(iOS 26.2) { now.canAsk = false }
    return now
  }

  var body: some View {
    Sheet(now: now, act: act)
      // asks again while the screen is in front: the switches are thrown in Settings, and downloads finish on their own
      .task(id: phase) {
        while phase == .active, !Task.isCancelled {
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
    guard #available(iOS 26.2, *) else { now.safari = .unknown; return }
    do { now.safari = try await SFSafariExtensionManager.stateOfExtension(withIdentifier: Self.ext).isEnabled ? .on : .off } catch { now.safari = .unknown }
  }

  private func act(_ what: Act) {
    switch what {
    case .safariSettings:
      if #available(iOS 26.2, *) { SFSafariSettings.openExtensionsSettings(forIdentifiers: [Self.ext]) { _ in } }
    case .youTube:
      // an ordinary link would open the YouTube app, where Replik cannot run
      openURL(URL(string: "x-safari-https://m.youtube.com/")!) { done in if !done { openURL(URL(string: "https://m.youtube.com/")!) } }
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
    }
  }

  private func fetchPack(_ from: String, _ to: String) {
    now.packFailed = ""
    let source = Locale.Language(identifier: from), target = Locale.Language(identifier: to)
    // asked a second time for the same pair (the sheet was closed), the same configuration has to be marked as new
    if download?.source == source, download?.target == target { download?.invalidate() } else { download = .init(source: source, target: target) }
  }
}

private func dynamic(_ light: (CGFloat, CGFloat, CGFloat), _ dark: (CGFloat, CGFloat, CGFloat)) -> Color {
  Color(uiColor: UIColor { let c = $0.userInterfaceStyle == .dark ? dark : light; return UIColor(red: c.0, green: c.1, blue: c.2, alpha: 1) })
}
/// semantic warning color readable on light and dark iOS screens
private let warnText = dynamic((0.620, 0.400, 0.000), (0.961, 0.773, 0.259))
private let okText = dynamic((0.082, 0.451, 0.278), (0.373, 0.816, 0.616))

/// The screen's content; it shows what it is told and reports which button was pressed
struct Sheet: View {
  let now: Now
  let act: (Act) -> Void

  private static let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
  private var device: String { now.pad ? "iPad" : "iPhone" }
  private var onDevice: String { now.pad ? "bu iPad’de" : "bu iPhone’da" }

  var body: some View {
    ScrollView { page }
      .background(Color(.systemGroupedBackground))
  }

  var page: some View {
    VStack(alignment: .leading, spacing: 22) {
      header
      safari
      parts
      tips
    }
    .frame(maxWidth: 560, alignment: .leading)
    .padding(20)
    .frame(maxWidth: .infinity)
  }

  private var header: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 14) {
        Mark()
        Text("Replik").font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
      }
      Text("Almanca videoda, filmde ve metinde her kelimeye dokun: anlamını gör, cümlesiyle sakla.")
        .font(.body).foregroundStyle(.secondary).wraps()
    }
  }

  // MARK: Safari: is it on, and the one next step

  private var safari: some View {
    Card {
      Heading(title: Text(headline).font(.title2.weight(.semibold))) {
        if now.safari == .on { Badge("Açık", "checkmark.circle.fill", okText) }
        if now.safari == .off { Badge("Kapalı", "exclamationmark.circle.fill", warnText) }
      }
      switch now.safari {
      case .asking:
        ProgressView().accessibilityLabel("Safari’ye soruluyor")
      case .on:
        Text("Safari’de bir video aç. Kelimelerin, sahnelerin ve ayarların adres çubuğundaki sayfa menüsünde, Replik’in altında.").wraps()
        note("Safari ilk seferde izin sorarsa “\(System.always)” de.")
        primaryYouTube
      case .off, .unknown:
        VStack(alignment: .leading, spacing: 10) {
          ForEach(Array(steps.enumerated()), id: \.offset) { i, text in
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Text("\(i + 1).").monospacedDigit().foregroundStyle(.secondary).fontWeight(.semibold)
              Text(text).wraps()
            }
            .accessibilityElement(children: .combine)
          }
        }
        if now.canAsk {
          Button { act(.safariSettings) } label: { Text("Safari ayarını aç").frame(maxWidth: .infinity) }
            .buttonStyle(.borderedProminent).controlSize(.large).keyboardShortcut(.defaultAction)
          note("Ayar sayfası açılmazsa: \(System.path) › Replik")
          if now.safari == .unknown { Button("YouTube’u Safari’de aç") { act(.youTube) }.buttonStyle(.bordered).controlSize(.large) }
        } else {
          note("Bu iOS sürümünde uygulama, Replik’in açık olup olmadığını göremez. Açtıysan hazırsın.")
          primaryYouTube
        }
      }
      note("Replik yalnızca Safari’de çalışır, YouTube uygulamasında çalışmaz.")
    }
  }

  private var primaryYouTube: some View {
    Button { act(.youTube) } label: { Label("YouTube’u Safari’de aç", systemImage: "safari").frame(maxWidth: .infinity) }
      .buttonStyle(.borderedProminent).controlSize(.large).keyboardShortcut(.defaultAction)
  }

  private var headline: String {
    switch now.safari {
    case .asking: "Safari’ye soruluyor…"
    case .on: "Replik Safari’de açık"
    case .off: "Replik’i Safari’de aç"
    case .unknown: now.canAsk ? "Safari’deki durum okunamadı" : "Replik’i Safari’de aç"
    }
  }

  private var steps: [String] {
    let open = now.canAsk ? "Aşağıdaki düğmeyle Replik’in Safari ayarını aç." : "\(System.path) › Replik sayfasını aç."
    return [open, "“\(System.allowExtension)” anahtarını aç.", "Altındaki listede video siteleri için “\(System.allow)” seç."]
  }

  // MARK: parts of this device

  private var parts: some View {
    VStack(alignment: .leading, spacing: 8) {
      title(now.pad ? "Bu iPad’de" : "Bu iPhone’da")
      Card {
        translation(now.german, "de->tr", "Almanca → Türkçe çeviri", .germanPack,
                    ready: "Türkçe altyazısı olmayan videolar \(onDevice) çevrilir; metin dışarı gönderilmez.",
                    missing: "Bu paket olmadan yalnız videonun kendi Türkçe altyazısı görünür.")
        Divider()
        translation(now.germanEn, "de->en", "Almanca → İngilizce çeviri", .germanEnPack,
                    ready: "Çeviri dili İngilizce seçildiğinde videolar ve metinler \(onDevice) çevrilir; metin dışarı gönderilmez.",
                    missing: "Ayarlar’da çeviri dili İngilizce seçiliyse gerekir.")
        Divider()
        translation(now.germanFr, "de->fr", "Almanca → Fransızca çeviri", .germanFrPack,
                    ready: "Çeviri dili Fransızca seçildiğinde videolar ve metinler \(onDevice) çevrilir; metin dışarı gönderilmez.",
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
    default: Part(name, .never("Desteklenmiyor"), "Bu \(device) bu çeviriyi yapamıyor. Videonun kendi altyazıları yine görünür.")
    }
  }

  @ViewBuilder
  private var speech: some View {
    let name = "Almanca konuşma tanıma"
    let use = "Altyazısı olmayan film dosyanın repliklerini bu \(device) yazar."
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
      default: Part(name, .never("Desteklenmiyor"), "Bu \(device) konuşma tanıyamıyor. \(without)")
      }
    }
  }

  /// no button: iOS gives an app no way to open the Apple Intelligence page of Settings
  @ViewBuilder
  private var intelligence: some View {
    let name = "Apple Intelligence"
    let use = "YouTube’un noktasız otomatik altyazısına noktalama ve büyük harf ekler."
    let without = "Onsuz altyazı olduğu gibi görünür."
    switch now.mend {
    case "": Part(name, .asking, "")
    case "available": Part(name, .ready, use)
    case "appleIntelligenceNotEnabled": Part(name, .off("Kapalı"), "\(use) \(without) Açmak için: \(System.intelligence).")
    case "modelNotReady": Part(name, .busy("Hazırlanıyor"), "Model iniyor; bitince kendiliğinden kullanılır. \(without)")
    case "language": Part(name, .never("Almanca yok"), "Bu cihazdaki model Almanca bilmiyor. \(without)")
    default: Part(name, .never("Desteklenmiyor"), "Bu cihazda Apple Intelligence yok. \(without)")
    }
  }

  // MARK: how to use it

  private var tips: some View {
    VStack(alignment: .leading, spacing: 12) {
      DisclosureGroup {
        VStack(alignment: .leading, spacing: 10) {
          tip("hand.tap", "Videoda bir kelimeye dokun: anlamı ve dilbilgisi açılır.")
          tip("doc.text", "Almanca bir sayfada sayfa menüsünden Replik’i açıp “Sayfayı oku”ya dokun.")
          tip("bookmark", "Beğendiğin cümleyi Replik Defteri’ne kaydet.")
          tip("keyboard", "\(now.pad ? "Klavyeyle" : "Harici klavyede"): A S D satır, ⇧S yavaş, L döngü, B kaydet.")
        }
        .padding(.top, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
      } label: {
        title("Safari’de kullanım").frame(minHeight: 44)
      }
      if !Self.version.isEmpty { Text("Sürüm \(Self.version)").font(.footnote).foregroundStyle(.secondary) }
    }
  }

  private func tip(_ symbol: String, _ text: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Image(systemName: symbol).frame(minWidth: 24).foregroundStyle(.secondary).accessibilityHidden(true)
      Text(text).font(.callout).foregroundStyle(.secondary).wraps()
    }
  }

  private func title(_ text: String) -> some View {
    Text(text).font(.headline).foregroundStyle(Color.secondary).accessibilityAddTraits(.isHeader)
  }

  private func note(_ text: String) -> some View { Text(text).font(.footnote).foregroundStyle(.secondary).wraps() }
}

private extension View {
  /// long German and Turkish words go to the next line, nothing is cut off
  func wraps() -> some View { fixedSize(horizontal: false, vertical: true) }
}

/// App mark matching the app icon (asset catalog icons cannot be loaded as UIImage).
private struct Mark: View {
  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color(red: 0.086, green: 0.094, blue: 0.114))
      VStack(spacing: 5) {
        // part of a picture, so a fixed size whatever text size is set
        Text("R").font(.system(size: 38, weight: .bold)).foregroundStyle(Color(red: 0.961, green: 0.965, blue: 0.973)).frame(height: 35)
        Capsule().fill(Color(red: 0.961, green: 0.773, blue: 0.259)).frame(width: 34, height: 6)
      }
      .offset(y: 1)
    }
    .frame(width: 74, height: 74)
    .accessibilityHidden(true)
  }
}

private struct Card<Content: View>: View {
  @ViewBuilder let content: Content
  var body: some View {
    VStack(alignment: .leading, spacing: 12) { content }
      .padding(18)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 18, style: .continuous))
  }
}

/// A name with its state at the right; the state goes under the name when both do not fit side by side (large text)
private struct Heading<Trailing: View>: View {
  let title: Text
  @ViewBuilder let trailing: Trailing
  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 10) { title.accessibilityAddTraits(.isHeader); Spacer(minLength: 0); trailing }
      VStack(alignment: .leading, spacing: 5) { title.wraps().accessibilityAddTraits(.isHeader); trailing }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct Badge: View {
  let text, symbol: String
  let color: Color
  init(_ text: String, _ symbol: String, _ color: Color) { (self.text, self.symbol, self.color) = (text, symbol, color) }
  var body: some View {
    Label(text, systemImage: symbol).font(.subheadline.weight(.semibold)).foregroundStyle(color).fixedSize()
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
    VStack(alignment: .leading, spacing: 6) {
      Heading(title: Text(name).font(.headline)) {
        switch state {
        case .asking: ProgressView().accessibilityLabel("Kontrol ediliyor")
        case .ready: Badge("Hazır", "checkmark.circle.fill", okText)
        case .missing(let word): Badge(word, "arrow.down.circle", warnText)
        case .off(let word): Badge(word, "exclamationmark.circle", warnText)
        case .busy(let word): Badge(word, "clock", .secondary)
        case .never(let word): Badge(word, "minus.circle", .secondary)
        }
      }
      if !text.isEmpty { Text(text).font(.subheadline).foregroundStyle(.secondary).wraps() }
      if let progress { ProgressView(value: min(max(progress, 0), 1)).accessibilityLabel("\(name) indiriliyor") }
      if let button { Button(button, action: action).buttonStyle(.bordered).controlSize(.large).padding(.top, 4).accessibilityLabel("\(button): \(name)") }
    }
  }
}

/// What the switches are called on a device set to Turkish, German or English
enum System {
  private static let language = Bundle.preferredLocalizations(from: ["en", "tr", "de"], forPreferences: Locale.preferredLanguages).first ?? "en"
  private static func name(_ en: String, _ tr: String, _ de: String) -> String { language == "tr" ? tr : language == "de" ? de : en }
  static let allowExtension = name("Allow Extension", "Genişletmeye İzin Ver", "Erweiterung erlauben")
  static let allow = name("Allow", "İzin Ver", "Erlauben")
  static let always = name("Always Allow", "Her Zaman İzin Ver", "Immer erlauben")
  static let path = name("Settings › Apps › Safari › Extensions", "Ayarlar › Uygulamalar › Safari › Genişletmeler", "Einstellungen › Apps › Safari › Erweiterungen")
  static let intelligence = name("Settings › Apple Intelligence & Siri", "Ayarlar › Apple Intelligence ve Siri", "Einstellungen › Apple Intelligence & Siri")
}
