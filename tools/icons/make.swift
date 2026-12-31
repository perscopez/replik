// Draws Replik's icons: warm obsidian cinema tile, editorial serif "R" framed by asymmetric
// champagne-brass aperture corners and resting on a luminous projector-amber cue line.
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

func serifFont(_ size: CGFloat) -> CTFont {
    for name in ["NewYorkLarge-Bold", "NewYorkMedium-Bold", "NewYork-Bold", "Georgia-Bold", "Baskerville-Bold"] {
        let f = CTFontCreateWithName(name as CFString, size, nil)
        if (CTFontCopyPostScriptName(f) as String).lowercased().contains(name.split(separator: "-")[0].lowercased()) {
            return f
        }
    }
    return CTFontCreateUIFontForLanguage(.system, size, nil)!
}

func glyph(_ c: CGContext, _ s: String, _ size: CGFloat, center: CGPoint, _ col: CGColor) {
    let f = serifFont(size)
    let attr: [NSAttributedString.Key: Any] = [
        .font: f,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): col
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: attr))
    let b = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
    c.textPosition = CGPoint(x: center.x - b.midX, y: center.y - b.midY)
    CTLineDraw(line, c)
}

func corner(_ c: CGContext, x: CGFloat, y: CGFloat, dx: CGFloat, dy: CGFloat, arm: CGFloat, stroke: CGFloat, col: CGColor) {
    c.saveGState()
    c.setStrokeColor(col)
    c.setLineWidth(stroke)
    c.setLineCap(.round)
    c.setLineJoin(.round)
    c.beginPath()
    c.move(to: CGPoint(x: x + dx * arm, y: y))
    c.addLine(to: CGPoint(x: x, y: y))
    c.addLine(to: CGPoint(x: x, y: y + dy * arm))
    c.strokePath()
    c.restoreGState()
}

func pill(_ c: CGContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ col: CGColor) {
    let r = min(w, h) / 2
    c.setFillColor(col)
    c.addPath(CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerWidth: r, cornerHeight: r, transform: nil))
    c.fillPath()
}

func drawMark(_ c: CGContext, in r: CGRect) {
    let s = r.width, ox = r.minX, oy = r.minY
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!

    // Deep warm obsidian cinema backdrop with subtle upper studio radiance
    let bg = CGGradient(colorsSpace: cs, colors: [rgb(0x28221B), rgb(0x16130F), rgb(0x0E0C0A)] as CFArray, locations: [0, 0.56, 1])!
    c.drawRadialGradient(bg, startCenter: CGPoint(x: ox + s * 0.42, y: oy + s * 0.85), startRadius: 0,
                         endCenter: CGPoint(x: ox + s * 0.5, y: oy + s * 0.45), endRadius: s * 0.82, options: [.drawsAfterEndLocation])

    // Subtle warm tungsten projector halo behind the amber cue bar
    let glow = CGGradient(colorsSpace: cs, colors: [rgb(0xF0B43B, 0.24), rgb(0xF0B43B, 0.05), rgb(0xF0B43B, 0)] as CFArray, locations: [0, 0.45, 1])!
    c.drawRadialGradient(glow, startCenter: CGPoint(x: ox + s * 0.5, y: oy + s * 0.24), startRadius: 0,
                         endCenter: CGPoint(x: ox + s * 0.5, y: oy + s * 0.24), endRadius: s * 0.44, options: [])

    // Asymmetric cinema viewfinder aperture brackets (top-left & bottom-right) in champagne brass
    let inset = s * 0.145
    let arm = s * 0.135
    let sw = max(1.2, s * 0.026)
    corner(c, x: ox + inset, y: oy + s - inset, dx: 1, dy: -1, arm: arm, stroke: sw, col: rgb(0xDFC186, 0.72))
    corner(c, x: ox + s - inset, y: oy + inset, dx: -1, dy: 1, arm: arm, stroke: sw, col: rgb(0xDFC186, 0.72))

    // Delicate terracotta cinema cue dot at top-right
    let dotR = s * 0.026
    c.setFillColor(rgb(0xE0624A, 0.92))
    c.fillEllipse(in: CGRect(x: ox + s - inset - dotR * 2, y: oy + s - inset - dotR * 2, width: dotR * 2, height: dotR * 2))

    // Editorial serif "R" in warm archival ivory
    glyph(c, "R", s * 0.58, center: CGPoint(x: ox + s * 0.51, y: oy + s * 0.56), rgb(0xF5F0E6, 0.97))

    // Luminous projector-amber subtitle cue ribbon with gentle gradient
    let barW = s * 0.48, barH = s * 0.068, barX = ox + (s - barW) / 2, barY = oy + s * 0.195
    pill(c, barX - s * 0.012, barY - s * 0.012, barW + s * 0.024, barH + s * 0.024, rgb(0xF0B43B, 0.20))
    c.saveGState()
    let barRect = CGRect(x: barX, y: barY, width: barW, height: barH)
    c.addPath(CGPath(roundedRect: barRect, cornerWidth: barH / 2, cornerHeight: barH / 2, transform: nil))
    c.clip()
    let gold = CGGradient(colorsSpace: cs, colors: [rgb(0xFAD273), rgb(0xE89F22)] as CFArray, locations: [0, 1])!
    c.drawLinearGradient(gold, start: CGPoint(x: barRect.minX, y: barRect.maxY), end: CGPoint(x: barRect.maxX, y: barRect.minY), options: [])
    c.restoreGState()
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

    // Subtle warm brass hairline rim
    c.saveGState()
    let rimInset = max(0.75, s * 0.008)
    let rim = r.insetBy(dx: rimInset, dy: rimInset)
    c.addPath(CGPath(roundedRect: rim, cornerWidth: max(1, cr - rimInset), cornerHeight: max(1, cr - rimInset), transform: nil))
    c.setStrokeColor(rgb(0xF3D492, 0.24))
    c.setLineWidth(max(1.0, s * 0.014))
    c.strokePath()
    c.restoreGState()
}

// iPhone & iPad full-bleed 1024px icon
func full(_ c: CGContext, _ s: CGFloat) {
    drawMark(c, in: CGRect(x: 0, y: 0, width: s, height: s))
}

// Safari toolbar icon: crisp editorial "R" over warm projector-amber cue line, legible on light & dark toolbars
func tool(_ c: CGContext, _ s: CGFloat) {
    glyph(c, "R", s * 0.86, center: CGPoint(x: s * 0.51, y: s * 0.61), rgb(0x747068, 0.98))
    pill(c, s * 0.14, s * 0.06, s * 0.72, s * 0.15, rgb(0xEA9F1A, 1.0))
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
