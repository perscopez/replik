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
  var german = "", english = ""
  /// Ear.state: "installed", "here", "supported", "downloading", "unsupported"
  var speech = ""
  /// share of the speech model that has arrived, while this screen downloads it
  var coming: Double?
  var speechFailed = false
  /// the language ("de" or "en") whose translation download did not finish
  var packFailed = ""
  /// Mender.state
  var mend = ""
}

enum Act { case safariSettings, youTube, germanPack, englishPack, speechModel }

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
        let asked = session.sourceLanguage?.languageCode?.identifier ?? ""
        do { try await session.prepareTranslation() } catch { now.packFailed = asked }
        await look()
      }
  }

  private func look() async {
    now.german = await Translator.state(from: "de", to: "tr")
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
private let amber = dynamic((0.910, 0.651, 0.137), (0.941, 0.706, 0.231))
/// amber dark enough to be read as text on a light screen
private let amberText = dynamic((0.541, 0.353, 0.031), (0.949, 0.725, 0.278))
private let okText = dynamic((0.082, 0.451, 0.220), (0.345, 0.824, 0.522))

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
        Text("Replik").font(.system(.largeTitle, design: .serif).weight(.bold)).accessibilityAddTraits(.isHeader)
      }
      Text("Almanca videoda, filmde ve metinde her kelimeye dokun: anlamını gör, cümlesiyle sakla.")
        .font(.body).foregroundStyle(.secondary).wraps()
    }
  }

  // MARK: Safari: is it on, and the one next step

  private var safari: some View {
    Card {
      Heading(title: Text(headline).font(.system(.title2, design: .serif).weight(.semibold))) {
        if now.safari == .on { Badge("Açık", "checkmark.circle.fill", okText) }
        if now.safari == .off { Badge("Kapalı", "exclamationmark.circle.fill", amberText) }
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
              Text("\(i + 1).").monospacedDigit().foregroundStyle(amberText).fontWeight(.semibold)
              Text(text).wraps()
            }
            .accessibilityElement(children: .combine)
          }
        }
        if now.canAsk {
          Button("Safari ayarını aç") { act(.safariSettings) }.buttonStyle(AmberButton()).keyboardShortcut(.defaultAction)
          note("Ayar sayfası açılmazsa: \(System.path) › Replik")
          if now.safari == .unknown { Button("YouTube’u Safari’de aç") { act(.youTube) }.buttonStyle(.bordered).controlSize(.large).tint(amberText) }
        } else {
          note("Bu iOS sürümünde uygulama, Replik’in açık olup olmadığını göremez. Açtıysan hazırsın.")
          primaryYouTube
        }
      }
      note("Replik yalnızca Safari’de çalışır, YouTube uygulamasında çalışmaz.")
    }
  }

  private var primaryYouTube: some View {
    Button { act(.youTube) } label: { Label("YouTube’u Safari’de aç", systemImage: "safari") }.buttonStyle(AmberButton()).keyboardShortcut(.defaultAction)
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
        translation(now.german, "de", "Almanca → Türkçe çeviri", .germanPack,
                    ready: "Türkçe altyazısı olmayan videolar \(onDevice) çevrilir; metin dışarı gönderilmez.",
                    missing: "Bu paket olmadan yalnız videonun kendi Türkçe altyazısı görünür.")
        Divider()
        translation(now.english, "en", "İngilizce → Almanca çeviri", .englishPack,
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
  private func translation(_ state: String, _ from: String, _ name: String, _ fetch: Act, ready: String, missing: String) -> some View {
    switch state {
    case "": Part(name, .asking, "")
    case "installed": Part(name, .ready, ready)
    case "supported":
      Part(name, .missing("İndirilmedi"), now.packFailed == from ? "İndirme tamamlanmadı. İnternet bağlantısını kontrol edip yeniden dene." : missing, button: "Dilleri indir") { act(fetch) }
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
      .tint(amberText)
      if !Self.version.isEmpty { Text("Sürüm \(Self.version)").font(.footnote).foregroundStyle(.secondary) }
    }
  }

  private func tip(_ symbol: String, _ text: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Image(systemName: symbol).frame(minWidth: 24).foregroundStyle(amberText).accessibilityHidden(true)
      Text(text).font(.callout).foregroundStyle(.secondary).wraps()
    }
  }

  private func title(_ text: String) -> some View {
    Text(text).font(.system(.headline, design: .serif)).foregroundStyle(Color.secondary).accessibilityAddTraits(.isHeader)
  }

  private func note(_ text: String) -> some View { Text(text).font(.footnote).foregroundStyle(.secondary).wraps() }
}

private extension View {
  /// long German and Turkish words go to the next line, nothing is cut off
  func wraps() -> some View { fixedSize(horizontal: false, vertical: true) }
}

/// The app icon, drawn (the one in the asset catalog cannot be loaded as a picture)
private struct Mark: View {
  private let brass = Color(red: 0.690, green: 0.592, blue: 0.427)

  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color(red: 0.078, green: 0.067, blue: 0.055))
      Path { p in
        p.move(to: CGPoint(x: 11, y: 21)); p.addLine(to: CGPoint(x: 11, y: 11)); p.addLine(to: CGPoint(x: 21, y: 11))
        p.move(to: CGPoint(x: 53, y: 63)); p.addLine(to: CGPoint(x: 63, y: 63)); p.addLine(to: CGPoint(x: 63, y: 53))
      }
      .stroke(brass, style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
      Circle().fill(Color(red: 0.851, green: 0.365, blue: 0.259)).frame(width: 5.5, height: 5.5).position(x: 60, y: 13.5)
      VStack(spacing: 4) {
        // part of a picture, so a fixed size whatever text size is set
        Text("R").font(.system(size: 37, weight: .bold, design: .serif)).foregroundStyle(Color(red: 0.953, green: 0.937, blue: 0.902)).frame(height: 35)
        Capsule().fill(Color(red: 0.941, green: 0.706, blue: 0.231)).frame(width: 34, height: 6)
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
        case .missing(let word): Badge(word, "arrow.down.circle", amberText)
        case .off(let word): Badge(word, "exclamationmark.circle", amberText)
        case .busy(let word): Badge(word, "clock", .secondary)
        case .never(let word): Badge(word, "minus.circle", .secondary)
        }
      }
      if !text.isEmpty { Text(text).font(.subheadline).foregroundStyle(.secondary).wraps() }
      if let progress { ProgressView(value: min(max(progress, 0), 1)).tint(amber).accessibilityLabel("\(name) indiriliyor") }
      if let button { Button(button, action: action).buttonStyle(.bordered).controlSize(.large).tint(amberText).padding(.top, 4).accessibilityLabel("\(button): \(name)") }
    }
  }
}

/// The one thing to press: dark ink on amber, which stays readable in both appearances
private struct AmberButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.headline)
      .foregroundStyle(Color(red: 0.082, green: 0.071, blue: 0.051))
      .multilineTextAlignment(.center)
      .frame(maxWidth: .infinity, minHeight: 50)
      .padding(.horizontal, 12)
      .background(amber, in: .rect(cornerRadius: 14, style: .continuous))
      .opacity(configuration.isPressed ? 0.8 : 1)
      .contentShape(.rect)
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
