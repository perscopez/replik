// The print sheet as it comes out of WebKit's printing, without a panel or a printer:
//   garden-print <sheet.html> <out.pdf>     writes the A4 PDF and one <out>-pN.png per page
// Silent: the page has no scripts or media, and no dialog is ever shown.
import AppKit
import PDFKit
import WebKit

final class Job: NSObject, WKNavigationDelegate {
    let out: URL
    let window = NSWindow(contentRect: NSRect(x: -4000, y: -4000, width: 794, height: 1123), styleMask: .borderless, backing: .buffered, defer: false)
    let web: WKWebView

    init(_ source: URL, _ out: URL) {
        self.out = out
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 794, height: 1123), configuration: config)
        super.init()
        web.appearance = NSAppearance(named: .aqua)
        window.contentView = web
        web.navigationDelegate = self
        web.loadFileURL(source, allowingReadAccessTo: source.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let info = NSPrintInfo(dictionary: [.jobDisposition: NSPrintInfo.JobDisposition.save, .jobSavingURL: out])
        info.paperSize = NSSize(width: 595.28, height: 841.89)
        // Safari keeps its own margins and ignores the ones in @page
        info.topMargin = 36; info.bottomMargin = 36; info.leftMargin = 36; info.rightMargin = 36
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = false
        info.isVerticallyCentered = false
        let op = web.printOperation(with: info)
        op.showsPrintPanel = false
        op.showsProgressPanel = false
        op.view?.frame = web.bounds
        op.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:context:)), contextInfo: nil)
    }

    @objc func printed(_ op: NSPrintOperation, success: Bool, context: UnsafeMutableRawPointer?) {
        guard success, let pdf = PDFDocument(url: out) else { print("BAD no PDF"); exit(1) }
        for i in 0..<min(pdf.pageCount, 12) {
            let page = pdf.page(at: i)!
            let image = page.thumbnail(of: NSSize(width: 1000, height: 1415), for: .mediaBox)
            let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
            // on white paper, not on transparency
            let flat = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: bitmap.pixelsWide, pixelsHigh: bitmap.pixelsHigh, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: flat)
            let rect = NSRect(x: 0, y: 0, width: flat.pixelsWide, height: flat.pixelsHigh)
            NSColor.white.setFill(); rect.fill()
            bitmap.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
            NSGraphicsContext.restoreGraphicsState()
            try? flat.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out.deletingPathExtension().path + "-p\(i + 1).png"))
        }
        print("pages \(pdf.pageCount)")
        exit(0)
    }
}

let args = CommandLine.arguments
guard args.count == 3 else { print("garden-print <sheet.html> <out.pdf>"); exit(2) }
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let job = Job(URL(fileURLWithPath: args[1]), URL(fileURLWithPath: args[2]))
DispatchQueue.main.asyncAfter(deadline: .now() + 60) { print("BAD timeout"); exit(1) }
app.run()
_ = job
