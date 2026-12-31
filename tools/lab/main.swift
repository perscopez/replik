// lab: runs an unpacked web extension in WebKit's own extension engine (the one
// Safari uses) inside a private, muted, off-screen window, and takes commands
// over a Unix socket. Nothing here touches the user's Safari or its data, and nothing here can be heard (see Silence).
//
//   lab --ext <folder> --sock <path> [--size 1280x800] [--store <uuid>] [--dark]
//       [--rules <file>]   Safari content-blocker rules (JSON) for every page, the extension's own ones included
//       [--grant <a,b>]    further website patterns that are allowed, the way Safari's own permission window adds them
//       [--no-autoplay]    videos wait for a click
//       [--offline]        no network from the start; the command `offline` (body on|off) switches it while everything runs
//       [--agent <text>]   whole user agent, e.g. an iPhone's: websites then send their mobile pages
//   curl --unix-socket <path> http://lab/<command>?t=<tab> --data-binary @-
//   files: paths, one per line, that the next file window of a page hands over
import AppKit
import AVFoundation
import Network
import WebKit

func arg(_ name: String) -> String? {
  let a = CommandLine.arguments
  guard let i = a.firstIndex(of: name), i + 1 < a.count else { return nil }
  return a[i + 1]
}
func log(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }

/// Whatever a page or a test does, this process makes no sound: pages are muted one by one (`pageMuted`), spoken text ends here before a voice starts, unhandled keys do not beep.
/// A silent copy of the extension that acts out the speech events is the job of the test, not of this block.
enum Silence {
  nonisolated(unsafe) static var blocked = 0
  static func install() {
    let av: @convention(block) (AnyObject, AnyObject) -> Void = { _, _ in Silence.blocked += 1; log("speech blocked") }
    let ns: @convention(block) (AnyObject, AnyObject) -> Bool = { _, _ in Silence.blocked += 1; log("speech blocked"); return true }
    guard let a = class_getInstanceMethod(AVSpeechSynthesizer.self, NSSelectorFromString("speakUtterance:")),
          let n = class_getInstanceMethod(NSSpeechSynthesizer.self, NSSelectorFromString("startSpeakingString:")) else { log("cannot block speech, stopping"); exit(1) }
    method_setImplementation(a, imp_implementationWithBlock(av)); method_setImplementation(n, imp_implementationWithBlock(ns))
  }
}
Silence.install()

let SAFARI_SUFFIX = arg("--ua") ?? "Version/27.2 Safari/605.1.15"
let size: NSSize = {
  let p = (arg("--size") ?? "1280x800").split(separator: "x").compactMap { Double($0) }
  return p.count == 2 ? NSSize(width: p[0], height: p[1]) : NSSize(width: 1280, height: 800)
}()

/// WebKit only delivers hover events to an active window. This one says it is active without ever taking the focus.
final class LabWindow: NSWindow {
  override var isKeyWindow: Bool { true }
  override var isMainWindow: Bool { true }
  override var canBecomeKey: Bool { false }
  override func noResponder(for eventSelector: Selector) {}
  func pretendActive() { NotificationCenter.default.post(name: NSWindow.didBecomeKeyNotification, object: self) }
}

@MainActor final class Tab: NSObject, WKWebExtensionTab, WKUIDelegate {
  let view: WKWebView
  let window: LabWindow
  unowned let lab: Lab
  init(lab: Lab, config: WKWebViewConfiguration, size: NSSize) {
    self.lab = lab
    config.mediaTypesRequiringUserActionForPlayback = CommandLine.arguments.contains("--no-autoplay") ? .all : []
    config.preferences.isElementFullscreenEnabled = true
    view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
    view.isInspectable = true
    view.customUserAgent = arg("--agent")
    // Off-screen windows count as hidden, which would throttle timers and video.
    view.setValue(false, forKey: "windowOcclusionDetectionEnabled")
    view.setValue(1, forKey: "pageMuted")
    window = LabWindow(contentRect: NSRect(x: -9000, y: -9000, width: size.width, height: size.height),
                      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = view
    super.init()
    view.uiDelegate = self
    window.orderBack(nil)
    window.pretendActive()
  }
  /// Questions a page asks: always yes, noted in `native`
  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
    lab.nativeLog.append(["confirm": message]); completionHandler(true)
  }
  /// A page's file window never opens: it gets what the command `files` named before
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
    lab.nativeLog.append(["files": lab.files.map(\.path), "folders": parameters.allowsDirectories, "many": parameters.allowsMultipleSelection])
    completionHandler(lab.files.isEmpty ? nil : lab.files)
  }
  func webView(for context: WKWebExtensionContext) -> WKWebView? { view }
  func window(for context: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { lab }
  func indexInWindow(for context: WKWebExtensionContext) -> Int { lab.tabs.firstIndex { $0 === self } ?? 0 }
  func activate(for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
    lab.activate(self); completionHandler(nil)
  }
  func close(for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
    lab.close(self); completionHandler(nil)
  }
  func loadURL(_ url: URL, for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
    view.load(URLRequest(url: url)); completionHandler(nil)
  }
  func shouldGrantPermissionsOnUserGesture(for context: WKWebExtensionContext) -> Bool { true }
}

@MainActor final class Lab: NSObject, WKWebExtensionWindow, WKWebExtensionControllerDelegate {
  var tabs: [Tab] = []
  var active: Tab?
  var controller: WKWebExtensionController!
  var context: WKWebExtensionContext!
  var ext: WKWebExtension!
  var popup: WKWebView?
  var popupWindow: NSWindow?
  var nativeLog: [Any] = []
  var files: [URL] = []
  let webStore: WKWebsiteDataStore = .nonPersistent()
  var rules: WKContentRuleList?

  /// Every request goes to a door nobody opens: what a page or the extension asks of the network fails at once, its own files keep working.
  func offline(_ on: Bool) { // extension pages live in a store of their own
    for store in [webStore, context.webViewConfiguration!.websiteDataStore] { store.proxyConfigurations = on ? [ProxyConfiguration(httpCONNECTProxy: .hostPort(host: "127.0.0.1", port: 9))] : [] }
  }

  func start(extFolder: URL) async throws {
    if let f = arg("--rules") {
      let store = WKContentRuleListStore(url: URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("lab-rules-\(getpid())", isDirectory: true))!
      rules = try await store.compileContentRuleList(forIdentifier: "lab", encodedContentRuleList: String(contentsOfFile: f, encoding: .utf8))
    }
    let conf: WKWebExtensionController.Configuration
    if let s = arg("--store"), let id = UUID(uuidString: s) { conf = .init(identifier: id) } else { conf = .nonPersistent() }
    conf.defaultWebsiteDataStore = webStore
    conf.webViewConfiguration.applicationNameForUserAgent = SAFARI_SUFFIX
    if let rules { conf.webViewConfiguration.userContentController.add(rules) }
    controller = WKWebExtensionController(configuration: conf)
    controller.delegate = self
    try await load(extFolder)
    controller.didOpenWindow(self)
    controller.didFocusWindow(self)
  }
  /// also used for "reload": like Safari after an update, with the pages still open
  func load(_ extFolder: URL) async throws {
    ext = try await WKWebExtension(resourceBaseURL: extFolder)
    context = WKWebExtensionContext(for: ext)
    context.isInspectable = true
    context.hasAccessToPrivateData = true // the lab's tabs use a throwaway (private) data store
    context.uniqueIdentifier = "lab-extension"
    for p in ext.requestedPermissions { context.setPermissionStatus(.grantedExplicitly, for: p) }
    if arg("--deny-hosts") == nil {
      for m in ext.allRequestedMatchPatterns { context.setPermissionStatus(.grantedExplicitly, for: m) }
      for s in (arg("--grant") ?? "").split(separator: ",") { try grant(String(s)) }
    }
    try controller.load(context)
    if CommandLine.arguments.contains("--offline") { offline(true) }
  }
  func grant(_ s: String) throws { context.setPermissionStatus(.grantedExplicitly, for: try WKWebExtension.MatchPattern(string: s)) }

  func newTab(url: URL?) -> Tab {
    let isExt = url.map { $0.scheme == context.baseURL.scheme } ?? false
    let config: WKWebViewConfiguration
    if isExt { config = context.webViewConfiguration! } else {
      config = WKWebViewConfiguration()
      config.websiteDataStore = webStore
      config.webExtensionController = controller
      config.applicationNameForUserAgent = SAFARI_SUFFIX
      if let rules { config.userContentController.add(rules) }
    }
    let tab = Tab(lab: self, config: config, size: size)
    let previous = active
    tabs.append(tab); active = tab
    controller.didOpenTab(tab)
    controller.didActivateTab(tab, previousActiveTab: previous)
    if let url { tab.view.load(URLRequest(url: url)) }
    return tab
  }
  func activate(_ t: Tab) { let p = active; active = t; controller.didActivateTab(t, previousActiveTab: p) }
  func close(_ t: Tab) {
    tabs.removeAll { $0 === t }; if active === t { active = tabs.last }
    controller.didCloseTab(t, windowIsClosing: false); t.window.orderOut(nil)
  }

  // WKWebExtensionWindow
  func tabs(for context: WKWebExtensionContext) -> [any WKWebExtensionTab] { tabs }
  func activeTab(for context: WKWebExtensionContext) -> (any WKWebExtensionTab)? { active }
  func windowType(for context: WKWebExtensionContext) -> WKWebExtension.WindowType { .normal }
  func windowState(for context: WKWebExtensionContext) -> WKWebExtension.WindowState { .normal }
  func isPrivate(for context: WKWebExtensionContext) -> Bool { false }

  // WKWebExtensionControllerDelegate
  func webExtensionController(_ c: WKWebExtensionController, openWindowsFor x: WKWebExtensionContext) -> [any WKWebExtensionWindow] { [self] }
  func webExtensionController(_ c: WKWebExtensionController, focusedWindowFor x: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { self }
  func webExtensionController(_ c: WKWebExtensionController, openNewTabUsing conf: WKWebExtension.TabConfiguration, for x: WKWebExtensionContext, completionHandler: @escaping ((any WKWebExtensionTab)?, (any Error)?) -> Void) {
    completionHandler(newTab(url: conf.url), nil)
  }
  func webExtensionController(_ c: WKWebExtensionController, openOptionsPageFor x: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
    _ = newTab(url: x.optionsPageURL); completionHandler(nil)
  }
  func webExtensionController(_ c: WKWebExtensionController, promptForPermissions p: Set<WKWebExtension.Permission>, in tab: (any WKWebExtensionTab)?, for x: WKWebExtensionContext, completionHandler: @escaping (Set<WKWebExtension.Permission>, Date?) -> Void) { completionHandler(p, nil) }
  func webExtensionController(_ c: WKWebExtensionController, promptForPermissionMatchPatterns m: Set<WKWebExtension.MatchPattern>, in tab: (any WKWebExtensionTab)?, for x: WKWebExtensionContext, completionHandler: @escaping (Set<WKWebExtension.MatchPattern>, Date?) -> Void) { completionHandler(m, nil) }
  func webExtensionController(_ c: WKWebExtensionController, promptForPermissionToAccess u: Set<URL>, in tab: (any WKWebExtensionTab)?, for x: WKWebExtensionContext, completionHandler: @escaping (Set<URL>, Date?) -> Void) { completionHandler(u, nil) }
  func webExtensionController(_ c: WKWebExtensionController, presentActionPopup action: WKWebExtension.Action, for x: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
    popup = action.popupWebView
    completionHandler(nil)
  }
  func webExtensionController(_ c: WKWebExtensionController, sendMessage message: Any, toApplicationWithIdentifier id: String?, for x: WKWebExtensionContext, replyHandler: @escaping (Any?, (any Error)?) -> Void) {
    nativeLog.append(message)
    // --native: the same code that Zeile.app gives to Safari (app/Native.swift)
    guard CommandLine.arguments.contains("--native"), let m = message as? [String: Any] else { return replyHandler(nil, NSError(domain: "lab", code: 1, userInfo: [NSLocalizedDescriptionKey: "no native host in lab"])) }
    Task { replyHandler(await Native.answer(m), nil) }
  }

  // ---- commands ----
  func target(_ q: [String: String]) throws -> WKWebView {
    if q["t"] == "popup" { if let p = popup { return p }; throw NSError(domain: "no popup", code: 0) }
    let i = Int(q["t"] ?? "0") ?? 0
    guard tabs.indices.contains(i) else { throw NSError(domain: "no tab \(i)", code: 0) }
    return tabs[i].view
  }
  func json(_ v: Any?) -> String {
    guard let v else { return "null" }
    if let n = v as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() { return n.boolValue ? "true" : "false" }
    if JSONSerialization.isValidJSONObject(v), let d = try? JSONSerialization.data(withJSONObject: v, options: [.prettyPrinted, .withoutEscapingSlashes, .sortedKeys]) { return String(decoding: d, as: UTF8.self) }
    return "\(v)"
  }
  func run(_ cmd: String, _ q: [String: String], _ body: String) async throws -> String {
    switch cmd {
    case "info":
      return json(["name": ext.displayName ?? "", "version": ext.version ?? "", "base": context.baseURL.absoluteString,
                   "loaded": context.isLoaded, "manifestErrors": ext.errors.map { "\($0.localizedDescription)" },
                   "errors": context.errors.map { "\($0.localizedDescription)" },
                   "permissions": context.currentPermissions.map { $0.rawValue }.sorted(),
                   "hosts": context.currentPermissionMatchPatterns.map { $0.string }.sorted()])
    case "errors": return json((ext.errors + context.errors).map { "\($0.localizedDescription) | \(($0 as NSError).userInfo)" })
    case "tabs": return json(tabs.enumerated().map { ["i": $0.offset, "url": $0.element.view.url?.absoluteString ?? "", "title": $0.element.view.title ?? "", "active": $0.element === active] as [String: Any] })
    case "open":
      let u = body.trimmingCharacters(in: .whitespacesAndNewlines)
      let url = u.contains("://") ? URL(string: u) : URL(string: u, relativeTo: context.baseURL)?.absoluteURL
      _ = newTab(url: url); return "tab \(tabs.count - 1)"
    case "goto": try target(q).load(URLRequest(url: URL(string: body.trimmingCharacters(in: .whitespacesAndNewlines))!)); return "ok"
    case "activate", "close":
      let i = Int(q["t"] ?? "0") ?? 0
      guard tabs.indices.contains(i) else { return "no tab \(i)" }
      if cmd == "activate" { activate(tabs[i]) } else { close(tabs[i]) }
      return "ok"
    case "html":
      try target(q).loadHTMLString(body, baseURL: URL(string: q["base"] ?? "https://example.com/")); return "ok"
    case "eval": return json(try await target(q).callAsyncJavaScript(body, arguments: [:], in: nil, contentWorld: .page))
    case "shot":
      let v = try target(q); let c = WKSnapshotConfiguration(); c.afterScreenUpdates = true
      let img = try await v.takeSnapshot(configuration: c)
      let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
      try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: body.trimmingCharacters(in: .whitespacesAndNewlines)))
      return "\(rep.pixelsWide)x\(rep.pixelsHigh)"
    case "size":
      let p = body.split(separator: "x").compactMap { Double($0.trimmingCharacters(in: .whitespacesAndNewlines)) }
      let i = Int(q["t"] ?? "0") ?? 0
      guard p.count == 2, tabs.indices.contains(i) else { return "size needs WxH and a tab" }
      tabs[i].window.setContentSize(NSSize(width: p[0], height: p[1])); return "ok"
    case "mouse":
      // x,y are CSS pixels from the top left; real (trusted) events
      let v = try target(q); let w = v.window!
      guard let x = Double(q["x"] ?? ""), let y = Double(q["y"] ?? "") else { return "mouse needs x and y" }
      let pt = v.convert(NSPoint(x: x, y: v.isFlipped ? y : v.bounds.height - y), to: nil)
      var held: NSEvent.ModifierFlags = []
      for m in (q["mod"] ?? "").split(separator: "+") { if m == "alt" { held.insert(.option) }; if m == "shift" { held.insert(.shift) }; if m == "cmd" { held.insert(.command) } }
      func ev(_ t: NSEvent.EventType, _ n: Int) -> NSEvent { NSEvent.mouseEvent(with: t, location: pt, modifierFlags: held, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: n, pressure: 1)! }
      // newer WebKit listens for movement through the owner of its tracking area, not through the view itself
      let sel = #selector(NSResponder.mouseMoved(with:)), e0 = ev(.mouseMoved, 0)
      let owners = v.trackingAreas.compactMap { $0.owner as? NSObject }.filter { $0 !== v && $0.responds(to: sel) }
      if !NSRect(origin: .zero, size: v.bounds.size).contains(NSPoint(x: x, y: y)) {
        // outside the page: the window reports that the pointer has left
        let out = #selector(NSResponder.mouseExited(with:))
        let e = NSEvent.enterExitEvent(with: .mouseExited, location: pt, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil)!
        if let o = owners.first(where: { $0.responds(to: out) }) { _ = o.perform(out, with: e) } else { v.mouseExited(with: e) }
        return "left"
      }
      if let o = owners.first { _ = o.perform(sel, with: e0) } else { v.mouseMoved(with: e0) }
      if q["do"] != "move" {
        let n = Int(q["n"] ?? "1")!
        for k in 1...n { v.mouseDown(with: ev(.leftMouseDown, k)); v.mouseUp(with: ev(.leftMouseUp, k)) }
      }
      return "ok"
    case "key":
      let v = try target(q); let w = v.window!; w.makeFirstResponder(v)
      var f: NSEvent.ModifierFlags = []
      for m in (q["mod"] ?? "").split(separator: "+") { if m == "alt" { f.insert(.option) }; if m == "shift" { f.insert(.shift) }; if m == "cmd" { f.insert(.command) }; if m == "ctrl" { f.insert(.control) } }
      let chars = q["chars"] ?? "", code = UInt16(q["code"] ?? "0")!
      for t in [NSEvent.EventType.keyDown, .keyUp] {
        let e = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: f, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, characters: chars, charactersIgnoringModifiers: q["raw"] ?? chars, isARepeat: false, keyCode: code)!
        if t == .keyDown { v.keyDown(with: e) } else { v.keyUp(with: e) }
      }
      return "ok"
    case "popup":
      popup = nil; context.performAction(for: active)
      for _ in 0..<50 { if popup != nil { break }; try await Task.sleep(for: .milliseconds(100)) }
      guard let p = popup else { return "no popup" }
      p.setValue(1, forKey: "pageMuted")
      if p.window == nil {
        let w = LabWindow(contentRect: NSRect(x: -9000, y: -7000, width: Int(q["w"] ?? "") ?? 360, height: Int(q["h"] ?? "") ?? 640), styleMask: [.borderless], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false; w.contentView = p; w.orderBack(nil); w.pretendActive(); popupWindow = w
      }
      return "ok \(p.url?.absoluteString ?? "")"
    case "command":
      let id = body.trimmingCharacters(in: .whitespacesAndNewlines)
      guard let c = context.commands.first(where: { $0.id == id }) else { return "no command; have " + context.commands.map(\.id).joined(separator: ",") }
      context.performCommand(c); return "ok"
    case "native": return json(nativeLog)
    case "hush": return "\(Silence.blocked)"
    case "files": files = body.split(separator: "\n").map { URL(fileURLWithPath: String($0)) }; return "\(files.count)"
    case "reload":
      try controller.unload(context)
      try await load(URL(fileURLWithPath: body.isEmpty ? arg("--ext")! : body.trimmingCharacters(in: .whitespacesAndNewlines), isDirectory: true)); return "ok"
    case "grant": try grant(body.trimmingCharacters(in: .whitespacesAndNewlines)); return "ok"
    case "offline": offline(!body.hasPrefix("off")); return "ok"
    case "zoom": try target(q).pageZoom = CGFloat(Double(body.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 1); return "ok"
    case "quit": DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { exit(0) }; return "bye"
    default: return "unknown command \(cmd)"
    }
  }
}

// ---- tiny HTTP server on a Unix socket ----
func serve(_ path: String, _ handler: @escaping (String, [String: String], String) async -> (Int, String)) {
  unlink(path)
  let fd = socket(AF_UNIX, SOCK_STREAM, 0)
  var addr = sockaddr_un(); addr.sun_family = sa_family_t(AF_UNIX)
  let cap = MemoryLayout.size(ofValue: addr.sun_path)
  guard path.utf8.count < cap else { log("socket path too long (\(path.utf8.count) >= \(cap))"); exit(2) }
  withUnsafeMutablePointer(to: &addr.sun_path) { p in
    p.withMemoryRebound(to: CChar.self, capacity: cap) { _ = strlcpy($0, path, cap) }
  }
  let ok = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
  guard ok == 0, listen(fd, 16) == 0 else { log("cannot bind \(path): \(String(cString: strerror(errno)))"); exit(2) }
  chmod(path, 0o600)
  Thread.detachNewThread {
    while true {
      let c = accept(fd, nil, nil); if c < 0 { continue }
      Thread.detachNewThread {
        var data = Data(); var buf = [UInt8](repeating: 0, count: 65536)
        var headEnd: Range<Data.Index>? = nil, need = 0
        while true {
          let n = read(c, &buf, buf.count); if n <= 0 { break }
          data.append(contentsOf: buf[0..<n])
          if headEnd == nil, let r = data.range(of: Data("\r\n\r\n".utf8)) {
            headEnd = r
            let head = String(decoding: data[..<r.lowerBound], as: UTF8.self)
            if head.lowercased().contains("expect: 100-continue") { _ = "HTTP/1.1 100 Continue\r\n\r\n".withCString { write(c, $0, strlen($0)) } }
            for l in head.split(separator: "\r\n") where l.lowercased().hasPrefix("content-length:") { need = Int(l.split(separator: ":")[1].trimmingCharacters(in: .whitespaces)) ?? 0 }
          }
          if let r = headEnd, data.count - r.upperBound >= need { break }
        }
        guard let r = headEnd else { close(c); return }
        let line = String(decoding: data[..<r.lowerBound], as: UTF8.self).split(separator: "\r\n").first ?? ""
        let target = line.split(separator: " ").dropFirst().first.map(String.init) ?? "/"
        let comps = URLComponents(string: target)
        var q: [String: String] = [:]; for i in comps?.queryItems ?? [] { q[i.name] = i.value ?? "" }
        let cmd = String((comps?.path ?? "/").dropFirst()), body = String(decoding: data[r.upperBound...], as: UTF8.self)
        let query = q
        Task {
          let (code, text) = await handler(cmd, query, body)
          let out = Array((text + "\n").utf8)
          let head = Array("HTTP/1.1 \(code) X\r\nContent-Length: \(out.count)\r\nConnection: close\r\n\r\n".utf8)
          (head + out).withUnsafeBytes { p in var o = 0; while o < p.count { let n = write(c, p.baseAddress! + o, p.count - o); if n <= 0 { break }; o += n } }
          close(c)
        }
      }
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
if CommandLine.arguments.contains("--dark") { app.appearance = NSAppearance(named: .darkAqua) }
if CommandLine.arguments.contains("--light") { app.appearance = NSAppearance(named: .aqua) }
let lab = MainActor.assumeIsolated { Lab() }
Task { @MainActor in
  do {
    try await lab.start(extFolder: URL(fileURLWithPath: arg("--ext")!, isDirectory: true))
    serve(arg("--sock")!) { cmd, q, body in
      do { return (200, try await lab.run(cmd, q, body)) } catch { return (500, "ERROR \(error.localizedDescription) \((error as NSError).userInfo)") }
    }
    log("ready: \(lab.ext.displayName ?? "?")")
  } catch { log("FAILED: \(error)"); exit(1) }
}
app.run()
