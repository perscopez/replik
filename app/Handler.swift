import SafariServices
import os

/// Safari hands every browser.runtime.sendNativeMessage() of the extension to this class.
@objc(ZeileHandler)
final class ZeileHandler: NSObject, NSExtensionRequestHandling {
  /// how long an answer took and why there was none; never what was asked
  private static let log = Logger(subsystem: "local.zeile", category: "native")

  func beginRequest(with context: NSExtensionContext) {
    let message = (context.inputItems.first as? NSExtensionItem)?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
    Task {
      let start = Date(), answer = await Native.answer(message), reply = NSExtensionItem()
      let op = message["op"] as? String ?? "?", count = (message["texts"] as? [String])?.count ?? 0, ms = Int(Date().timeIntervalSince(start) * 1000)
      let end = answer["ok"] as? Bool == false ? "\(answer["error"] ?? "?") \("\(answer["detail"] ?? "")".prefix { $0.isLetter })" : "ok"
      Self.log.notice("\(op, privacy: .public) \(count) \(ms) ms \(end, privacy: .public)")
      reply.userInfo = [SFExtensionMessageKey: answer]
      context.completeRequest(returningItems: [reply])
    }
  }
}
