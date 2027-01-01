import Foundation

/// Chrome native messaging. Keep stdout exclusively for framed JSON.
@main
enum HostBridge {
  static func read(_ length: Int) throws -> Data? {
    var bytes = Data()
    while bytes.count < length {
      guard let part = try FileHandle.standardInput.read(upToCount: length - bytes.count), !part.isEmpty else { return nil }
      bytes.append(part)
    }
    return bytes
  }

  static func send(_ answer: [String: Any]) throws {
    var bytes = try JSONSerialization.data(withJSONObject: answer)
    if bytes.count > 1_048_576 { bytes = try JSONSerialization.data(withJSONObject: Native.fail("size")) }
    var length = UInt32(bytes.count).littleEndian
    try FileHandle.standardOutput.write(contentsOf: Data(bytes: &length, count: 4))
    try FileHandle.standardOutput.write(contentsOf: bytes)
  }

  static func main() async throws {
    while let prefix = try read(4) {
      let size = Int(UInt32(littleEndian: prefix.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) }))
      // Large enough for a full escaped text batch and a minute of 16 kHz PCM.
      guard size > 0, size <= 16 * 1024 * 1024, let data = try read(size) else { return }
      guard let request = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
        try send(Native.fail("input"))
        continue
      }
      try send(await Native.answer(request))
    }
  }
}
