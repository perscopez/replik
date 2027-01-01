// Generates Replik app and Safari toolbar icons: bold sans-serif "R" over a clean subtitle cue bar.
// swift tools/icons/make.swift extension/icons [app/Replik.iconset [app/ios/Assets.xcassets/AppIcon.appiconset/icon.png]]
import AppKit
import CoreGraphics
import CoreText

func png(_ px: Int, alpha: Bool = true, _ draw: (CGContext, CGFloat) -> Void) -> Data {
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    let info = (alpha ? CGImageAlphaInfo.premultipliedLast : .noneSkipLast).rawValue
    let ctx = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: info)!
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)
    ctx.setAllowsFontSmoothing(true)
    ctx.interpolationQuality = .high
    draw(ctx, CGFloat(px))
    return NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!
}

func rgb(_ h: Int, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: a)
}

func boldFont(_ size: CGFloat) -> CTFont {
    NSFont.systemFont(ofSize: size, weight: .bold) as CTFont
}

func glyph(_ c: CGContext, _ s: String, _ size: CGFloat, center: CGPoint, _ col: CGColor) {
    let f = boldFont(size)
    let attr: [NSAttributedString.Key: Any] = [
        .font: f,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): col
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: attr))
    let b = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
    c.textPosition = CGPoint(x: center.x - b.midX, y: center.y - b.midY)
    CTLineDraw(line, c)
}

func pill(_ c: CGContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ col: CGColor) {
    let r = min(w, h) / 2
    c.setFillColor(col)
    c.addPath(CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerWidth: r, cornerHeight: r, transform: nil))
    c.fillPath()
}

func drawMark(_ c: CGContext, in r: CGRect) {
    let s = r.width, ox = r.minX, oy = r.minY

    // Flat neutral dark surface
    c.setFillColor(rgb(0x16181D))
    c.fill(r)

    // Bold sans "R"
    glyph(c, "R", s * 0.56, center: CGPoint(x: ox + s * 0.51, y: oy + s * 0.57), rgb(0xF5F6F8))

    // Clean subtitle cue bar
    let barW = s * 0.48, barH = s * 0.085, barX = ox + (s - barW) / 2, barY = oy + s * 0.175
    pill(c, barX, barY, barW, barH, rgb(0xF5C542))
}

func icon(_ c: CGContext, _ s: CGFloat) {
    let m = s * 0.055
    let r = CGRect(x: m, y: m, width: s - 2 * m, height: s - 2 * m)
    let cr = r.width * 0.225
    let path = CGPath(roundedRect: r, cornerWidth: cr, cornerHeight: cr, transform: nil)

    c.saveGState()
    c.addPath(path)
    c.clip()
    drawMark(c, in: r)
    c.restoreGState()
}

// iPhone & iPad full-bleed 1024px icon
func full(_ c: CGContext, _ s: CGFloat) {
    drawMark(c, in: CGRect(x: 0, y: 0, width: s, height: s))
}

// Safari toolbar icon: crisp "R" over subtitle bar
func tool(_ c: CGContext, _ s: CGFloat) {
    glyph(c, "R", s * 0.82, center: CGPoint(x: s * 0.51, y: s * 0.62), rgb(0x6E737D))
    pill(c, s * 0.14, s * 0.07, s * 0.72, s * 0.16, rgb(0xE0A800))
}

let out = CommandLine.arguments[1]
try! FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
for n in [48, 96, 128, 256, 512] {
    try! png(n, icon).write(to: URL(fileURLWithPath: "\(out)/icon-\(n).png"))
}
for n in [16, 19, 32, 38] {
    try! png(n, tool).write(to: URL(fileURLWithPath: "\(out)/bar-\(n).png"))
}
if CommandLine.arguments.count > 2 {
    let set = CommandLine.arguments[2]
    try! FileManager.default.createDirectory(atPath: set, withIntermediateDirectories: true)
    for n in [16, 32, 128, 256, 512] {
        try! png(n, icon).write(to: URL(fileURLWithPath: "\(set)/icon_\(n)x\(n).png"))
        try! png(n * 2, icon).write(to: URL(fileURLWithPath: "\(set)/icon_\(n)x\(n)@2x.png"))
    }
}
if CommandLine.arguments.count > 3 {
    try! png(1024, alpha: false, full).write(to: URL(fileURLWithPath: CommandLine.arguments[3]))
}
