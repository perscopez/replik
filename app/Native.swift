import AVFoundation
import Foundation
import FoundationModels
import Speech
import Translation

/// What the extension may ask the device for. Nothing here uses the network: translation and language model are Apple's own and run on the device.
/// Every answer is {ok: true, …} or {ok: false, error, detail?}, and it comes within `limit(op)` seconds whatever the system does, a little before the extension stops waiting (background.js, tell).
/// error: "input" (the message makes no sense) · "op" (unknown) · "failed" (this time only; detail "timeout", "cancelled" or the system's word) · "busy" (mend: the model is
/// taken, ask again later) · translation "supported" (pack missing) / "unsupported" · model "deviceNotEligible" / "appleIntelligenceNotEnabled" / "modelNotReady" / "language" ·
/// speech "here" / "supported" / "downloading" / "unsupported".
enum Native {
  static let languages = ["tr", "en", "fr"]
  /// translation and speech can take long the first time or behind other work, and the extension waits 120 s for them; for the rest it gives up after 14 s or more
  static func limit(_ op: String?) -> Double { op == "translate" || op == "hear" ? 110 : 12 }
  /// more is not sent by the extension; a longer text is left without a result instead of holding up the others
  static let maxTexts = 400, maxChars = 5000

  static func validLang(_ s: String) -> Bool {
    s.range(of: #"^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$"#, options: .regularExpression) != nil
  }
  static func fail(_ error: String, _ detail: String? = nil) -> [String: Any] { detail.map { ["ok": false, "error": error, "detail": $0] } ?? ["ok": false, "error": error] }

  static func answer(_ message: [String: Any], seconds: Double? = nil) async -> [String: Any] {
    let op = message["op"] as? String, busy = op == "mend" ? "busy" : "failed"
    return await within(seconds ?? limit(op), fail(busy, "timeout")) { await work(message) }
  }

  private static func work(_ message: [String: Any]) async -> [String: Any] {
    switch message["op"] as? String {
    case "status":
      if let from = message["from"] as? String, let to = message["to"] as? String, validLang(from), validLang(to) {
        let s = await Translator.state(from: from, to: to)
        return ["ok": s == "installed", "state": s]
      }
      async let tr = Translator.state(from: "de", to: "tr"), deEn = Translator.state(from: "de", to: "en"), deFr = Translator.state(from: "de", to: "fr"), en = Translator.state(from: "en", to: "de"), de = Ear.state("de"), heardEn = Ear.state("en")
      let state = ["tr": await tr, "de_en": await deEn, "de_fr": await deFr, "en": await en]
      var hear = ["de": await de, "en": await heardEn]
      // a film may speak any language: the caller names it
      if let more = message["lang"] as? String, validLang(more), hear[more] == nil { hear[more] = await Ear.state(more) }
      return ["ok": state["tr"] == "installed" || state["de_en"] == "installed" || state["de_fr"] == "installed", "translate": state, "mend": Mender.state, "hear": hear]
    case "translate":
      let from = (message["from"] as? String) ?? "de"
      guard let texts = message["texts"] as? [String], texts.count <= maxTexts, let to = message["to"] as? String, validLang(from), validLang(to), from.lowercased() != to.lowercased() else { return fail("input") }
      guard texts.contains(where: worth) else { return ["ok": true, "texts": texts.map { _ in "" }] }
      let state = await Translator.state(from: from, to: to)
      guard state == "installed" else { return fail(state) }
      do { return ["ok": true, "texts": try await Translator.shared.translate(texts, from: from, to: to)] } catch { return fail(Translator.reason(error), detail(error)) }
    case "mend":
      guard let texts = message["texts"] as? [String], texts.count <= maxTexts else { return fail("input") }
      guard texts.contains(where: worth) else { return ["ok": true, "texts": texts.map { _ in "" }] }
      guard Mender.state == "available" else { return fail(Mender.state) }
      do { return ["ok": true, "texts": try await Mender.mend(texts)] } catch { return fail(Mender.reason(error, busy: "busy"), detail(error)) }
    case "choose":
      guard let text = message["text"] as? String, worth(text), text.count < 2000, let options = message["options"] as? [String], options.count > 1, options.count < 13,
            options.allSatisfy({ !$0.isEmpty && $0.count < 400 }) else { return fail("input") }
      guard Mender.state == "available" else { return fail(Mender.state) }
      do { return ["ok": true, "i": try await Chooser.choose(text, options)] } catch { return fail(Mender.reason(error, busy: "failed"), detail(error)) }
    case "hear":
      let lang = (message["lang"] as? String) ?? "de"
      guard validLang(lang), let text = message["pcm"] as? String, text.count < 3_000_000, let pcm = Data(base64Encoded: text), pcm.count > 3200, pcm.count <= 16000 * 2 * 60 else { return fail("input") }
      let state = await Ear.prepare(lang, seconds: 2)
      guard state == "installed" else { return fail(state) }
      do { return ["ok": true, "words": try await Ear.hear(pcm, lang)] } catch { return fail("failed", detail(error)) }
    case "prepare":
      let lang = (message["lang"] as? String) ?? "de"
      guard validLang(lang) else { return fail("input") }
      let state = await Ear.prepare(lang, seconds: 8)
      return ["ok": state == "installed", "state": state]
    default:
      return fail("op")
    }
  }

  /// a text with at least one letter, short enough to be worth asking for
  static func worth(_ text: String) -> Bool { text.count <= maxChars && text.contains(where: \.isLetter) }
  /// a short word for the log and the extension; never the text itself
  static func detail(_ error: Error) -> String {
    if error is CancellationError || Task.isCancelled { return "cancelled" }
    let e = error as NSError
    return "\(e.domain.split(separator: ".").last ?? "")\(e.code)"
  }

  /// The work gets `seconds`; after that `fallback` is answered at once and the work is told to stop. One answer only, even if both come at the same moment.
  static func within(_ seconds: Double, _ fallback: [String: Any], _ work: @escaping @Sendable () async -> [String: Any]) async -> [String: Any] {
    let race = Race(), no = Reply(fallback)
    let job = Task { Reply(await work()) }
    let timer = Task { try? await Task.sleep(for: .seconds(seconds)); if !Task.isCancelled { race.finish(no); job.cancel() } }
    Task { race.finish(await job.value); timer.cancel() }
    return await race.wait().value
  }
}

/// a dictionary may cross between tasks here: nobody changes it after it is made
struct Reply: @unchecked Sendable { let value: [String: Any]; init(_ value: [String: Any]) { self.value = value } }

/// The first of several answers wins; who waits gets it, even if it came first.
final class Race: @unchecked Sendable {
  private let lock = NSLock()
  private var result: Reply?
  private var waiter: CheckedContinuation<Reply, Never>?
  func finish(_ r: Reply) {
    lock.lock()
    guard result == nil else { lock.unlock(); return }
    result = r; let w = waiter; waiter = nil
    lock.unlock()
    w?.resume(returning: r)
  }
  func wait() async -> Reply {
    await withCheckedContinuation { c in
      lock.lock()
      if let r = result { lock.unlock(); c.resume(returning: r) } else { waiter = c; lock.unlock() }
    }
  }
}

actor Translator {
  static let shared = Translator()
  private var sessions: [String: TranslationSession] = [:]
  /// one request after the other per language pair: a session is not made for several at once
  private var line: [String: Task<Void, Never>] = [:]
  /// the request at work for a pair
  private var running: [String: UUID] = [:]
  /// The system goes on with what it was handed, even when the request is called off (measured: 40 sentences, over 30 s), and whoever comes next
  /// waits for it. So it is handed a few sentences at a time, which is as fast.
  private static let piece = 4

  /// "installed", "supported" (the language pack still has to be downloaded) or "unsupported"
  static func state(from: String = "de", to: String) async -> String {
    switch await LanguageAvailability().status(from: Locale.Language(identifier: from), to: Locale.Language(identifier: to)) {
    case .installed: "installed"
    case .supported: "supported"
    default: "unsupported"
    }
  }
  static func state(_ to: String) async -> String { await state(from: "de", to: to) }

  /// TranslationError has no cases to switch over, and as NSError all of them look alike (same domain, code 1): only `~=` tells them apart
  static func reason(_ error: Error) -> String {
    if TranslationError.unsupportedSourceLanguage ~= error || TranslationError.unsupportedTargetLanguage ~= error || TranslationError.unsupportedLanguagePairing ~= error { return "unsupported" }
    if TranslationError.notInstalled ~= error { return "supported" }
    return "failed"
  }

  /// One result per text, in the same order; "" where there is none (no letters, too long)
  func translate(_ texts: [String], from: String = "de", to: String) async throws -> [String] {
    let key = "\(from.lowercased())->\(to.lowercased())", before = line[key], id = UUID()
    let mine = Task { () throws -> [String] in
      await before?.value
      try Task.checkCancellation()
      return try await self.run(texts, id: id, key: key, from: from, to: to)
    }
    line[key] = Task { _ = try? await mine.value }
    return try await withTaskCancellationHandler { try await mine.value } onCancel: { mine.cancel(); Task { await self.drop(key, id) } }
  }

  /// A request called off while at work may be hanging: the next one gets a session of its own and does not wait behind it
  private func drop(_ key: String, _ id: UUID) {
    guard running[key] == id else { return }
    sessions[key]?.cancel(); sessions[key] = nil; line[key] = nil; running[key] = nil
  }

  private func run(_ texts: [String], id: UUID, key: String, from: String, to: String) async throws -> [String] {
    var out = [String](repeating: "", count: texts.count)
    let batch = texts.enumerated().filter { Native.worth($1) }.map { TranslationSession.Request(sourceText: $1, clientIdentifier: String($0)) }
    guard !batch.isEmpty else { return out }
    let session = sessions[key] ?? TranslationSession(installedSource: Locale.Language(identifier: from), target: Locale.Language(identifier: to))
    sessions[key] = session; running[key] = id
    defer { if running[key] == id { running[key] = nil } }
    for start in stride(from: 0, to: batch.count, by: Self.piece) {
      try Task.checkCancellation()
      do {
        for r in try await session.translations(from: Array(batch[start..<min(start + Self.piece, batch.count)])) {
          if let i = r.clientIdentifier.flatMap(Int.init), out.indices.contains(i) { out[i] = r.targetText }
        }
      } catch where TranslationError.nothingToTranslate ~= error {
      } catch {
        if sessions[key] === session { sessions[key] = nil }
        throw error
      }
    }
    return out
  }
}

/// Marks and capitals for captions that came without any, from the language model of Apple Intelligence.
/// It is asked for nothing else: left to repair misheard words it breaks more than it mends and now and then makes up a whole text.
enum Mender {
  fileprivate static let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
  private static let rule = "Setze in diesem Stück gesprochenem Deutsch die Satzzeichen (Punkt, Komma, Fragezeichen) und die richtige Groß- und Kleinschreibung. Ändere, ergänze und streiche kein einziges Wort, auch keine Wiederholungen und kein äh. Antworte nur mit dem Text."
  /// longer pieces do not fit into the answer (600 tokens) and would come back cut off
  static let maxChars = 1500

  /// "available", or the reason why not: "deviceNotEligible", "appleIntelligenceNotEnabled", "modelNotReady", "language"
  static var state: String {
    switch model.availability {
    case .available: model.supportsLocale(Locale(identifier: "de")) ? "available" : "language"
    case .unavailable(let why): "\(why)"
    }
  }

  /// What a model error means for the extension: worth asking again (`busy`), wait for the model, or give up on this one
  static func reason(_ error: Error, busy: String) -> String {
#if compiler(>=6.4)   // built with the 27 SDK: that system throws other errors
    if #available(iOS 27.0, macOS 27.0, *) {
      switch error {
      case LanguageModelError.rateLimited, LanguageModelSession.Error.concurrentRequests: return busy
      case SystemLanguageModel.Error.assetsUnavailable: return "modelNotReady"
      case LanguageModelError.unsupportedLanguageOrLocale: return "language"
      default: break
      }
    }
#endif
    guard let e = error as? LanguageModelSession.GenerationError else { return "failed" }
    switch e {
    case .rateLimited, .concurrentRequests: return busy
    case .assetsUnavailable: return "modelNotReady"
    case .unsupportedLanguageOrLocale: return "language"
    default: return "failed"
    }
  }

  /// One result per text; "" where the model gives none (too long, refused). Throws if the model is busy or gone: then it is worth asking again later.
  static func mend(_ texts: [String]) async throws -> [String] {
    var out: [String] = []
    for text in texts {
      try Task.checkCancellation()
      guard Native.worth(text), text.count <= maxChars else { out.append(""); continue }
      do {
        let session = LanguageModelSession(model: model, instructions: rule)
        out.append(try await session.respond(to: text, options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 600)).content)
      } catch {
        if error is CancellationError || reason(error, busy: "busy") != "failed" { throw error }
        out.append("")
      }
    }
    return out
  }
}

/// Which of the numbered answers is right? The model can only give one of the numbers, never a text of its own.
enum Chooser {
  private static let rule = "Du bekommst einen deutschen Satz und nummerierte Bedeutungen eines Wortes daraus. Wähle die Nummer der Bedeutung, die das Wort in genau diesem Satz hat."

  /// The index of the answer, -1 for none of them
  static func choose(_ text: String, _ options: [String]) async throws -> Int {
    let numbers = (1...options.count).map(String.init)
    let schema = try GenerationSchema(root: DynamicGenerationSchema(name: "Nummer", anyOf: numbers), dependencies: [])
    let list = options.enumerated().map { "\($0 + 1). \($1)" }.joined(separator: "\n")
    let session = LanguageModelSession(model: Mender.model, instructions: rule)
    let answer = try await session.respond(to: "\(text)\n\n\(list)", schema: schema, options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 12))
    let i = (Int(try answer.content.value(String.self)) ?? 0) - 1
    return options.indices.contains(i) ? i : -1
  }
}

/// Apple's speech recognition on the device: sound → words with their times. It listens to what it is given, never to the microphone, and plays nothing.
enum Ear {
  /// The system knows several kinds of a language; these are the ones most films speak.
  private static let kinds = ["de": "de-DE", "en": "en-US", "es": "es-ES", "fr": "fr-FR", "it": "it-IT", "pt": "pt-BR", "zh": "zh-CN"]
  private static func module(_ lang: String) async -> SpeechTranscriber? {
    guard SpeechTranscriber.isAvailable, let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: kinds[lang.lowercased()] ?? lang)) else { return nil }
    return SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [.audioTimeRange, .transcriptionConfidence])
  }
  private static func code(_ locale: Locale) -> String? { locale.language.languageCode?.identifier }

  /// "installed" · "here" (the system has the model, this app has not used it yet) · "supported" (it still has to be downloaded) · "downloading" · "unsupported"
  static func state(_ lang: String) async -> String {
    guard let ear = await module(lang) else { return "unsupported" }
    switch await AssetInventory.status(forModules: [ear]) {
    case .installed: return "installed"
    case .downloading: return "downloading"
    case .supported:
      let own = code(Locale(identifier: lang))
      return await SpeechTranscriber.installedLocales.contains { code($0) == own } ? "here" : "supported"
    default: return "unsupported"
    }
  }

  /// Downloads in flight, so that a second request does not start a second download
  private actor Fetching {
    private var langs: [String: Progress] = [:]
    func start(_ lang: String, _ request: AssetInstallationRequest) -> Bool { guard langs[lang] == nil else { return false }; langs[lang] = request.progress; return true }
    func end(_ lang: String) { langs[lang] = nil }
    func progress(_ lang: String) -> Progress? { langs[lang] }
  }
  private static let fetching = Fetching()
  /// The download in flight, if any; unlike fetch() it starts none
  static func coming(_ lang: String) async -> Progress? { await fetching.progress(lang.lowercased()) }

  /// Takes the model into use and lets the system download it if it is missing (once, however often it is asked). → its progress while it comes, nil when there is nothing to fetch.
  @discardableResult
  static func fetch(_ lang: String) async -> Progress? {
    let key = lang.lowercased()
    if let running = await fetching.progress(key) { return running }
    guard let ear = await module(lang) else { return nil }
    // An app may hold a handful of languages. German stays, the others make room.
    let held = await AssetInventory.reservedLocales
    if held.count >= AssetInventory.maximumReservedLocales, let old = held.first(where: { code($0) != "de" && code($0) != code(Locale(identifier: lang)) }) { _ = await AssetInventory.release(reservedLocale: old) }
    guard let request = try? await AssetInventory.assetInstallationRequest(supporting: [ear]), await fetching.start(key, request) else { return await fetching.progress(key) }
    Task { try? await request.downloadAndInstall(); await fetching.end(key) }
    return request.progress
  }

  /// fetch(), then waits a few seconds at most: Safari does not wait long for an answer, and the system goes on by itself.
  static func prepare(_ lang: String, seconds: Double = 8) async -> String {
    var now = await state(lang)
    guard now != "installed", now != "unsupported" else { return now }
    await fetch(lang)
    let end = Date().addingTimeInterval(seconds)
    while Date() < end, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(150)); now = await state(lang); if now == "installed" { break } }
    return now
  }

  /// 16 kHz mono, 16 bit → [[from, to, word, confidence]], in seconds from the beginning of the piece. Stops at once when the request is called off.
  static func hear(_ pcm: Data, _ lang: String) async throws -> [[Any]] {
    let count = pcm.count / 2
    guard count > 0, let ear = await module(lang), let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true),
          let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)), let samples = buffer.int16ChannelData?[0] else { return [] }
    buffer.frameLength = AVAudioFrameCount(count)
    pcm.withUnsafeBytes { raw in if let base = raw.baseAddress { _ = memcpy(samples, base, count * 2) } }
    try Task.checkCancellation()
    let analyzer = SpeechAnalyzer(modules: [ear], options: .init(priority: .userInitiated, modelRetention: .processLifetime))
    let reader = Task { () -> [[Any]] in
      var words: [[Any]] = []
      for try await result in ear.results {
        for run in result.text.runs {
          let word = String(result.text[run.range].characters).trimmingCharacters(in: .whitespacesAndNewlines)
          guard !word.isEmpty, let range = run.audioTimeRange else { continue }
          words.append([round(range.start.seconds * 100) / 100, round(range.end.seconds * 100) / 100, word, round((run.transcriptionConfidence ?? 1) * 100) / 100])
        }
      }
      return words
    }
    let input = AsyncStream<AnalyzerInput> { $0.yield(AnalyzerInput(buffer: buffer)); $0.finish() }
    return try await withTaskCancellationHandler {
      do {
        if let last = try await analyzer.analyzeSequence(input) { try await analyzer.finalizeAndFinish(through: last) } else { await analyzer.cancelAndFinishNow() }
      } catch { reader.cancel(); await analyzer.cancelAndFinishNow(); throw error }
      try Task.checkCancellation()
      return try await reader.value
    } onCancel: {
      reader.cancel()
      Task { await analyzer.cancelAndFinishNow() }
    }
  }
}
