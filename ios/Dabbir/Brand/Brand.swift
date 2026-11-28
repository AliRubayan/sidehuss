import SwiftUI
import UIKit
import DabbirCore

/// ليل الفجر ورمل نجد. Night is the default; light mode is sand. Four type sizes only: 34 / 22 / 17 / 13.
/// Saffron is only for "done" and the one important thing on screen, never decoration.
enum Brand {
    static let night = Color(hex: 0x0F1A3C)
    static let sand = Color(hex: 0xF2E6CC)
    static let saffron = Color(hex: 0xF5A524)
    static let surfaceNight = Color(hex: 0x18265A)

    // Tokens from brand/dabbir-design-system.html (locked 28 Nov 2026)
    static let background = dynamic(dark: 0x0F1A3C, light: 0xF2E6CC)   // night / sand
    static let surface = dynamic(dark: 0x18265A, light: 0xFBF5E8)      // bars, prayer strip
    static let card = dynamic(dark: 0x142048, light: 0xFBF5E8)         // cards
    static let line = dynamic(dark: 0x26336A, light: 0xDCCBA6)
    static let ink = dynamic(dark: 0xF2E6CC, light: 0x0F1A3C)
    static let soft = dynamic(dark: 0xA9B0CC, light: 0x5B6280)         // muted
    static let error = Color(hex: 0xFF8A7A)
    static let prayer = Color(hex: 0xC9B8FF)

    static let cardRadius: CGFloat = 14
    static let sheetRadius: CGFloat = 22

    /// Chip colours per kind, from the brand sheet.
    static func chip(_ kind: EntryKind) -> Color {
        switch kind {
        case .gym: return sand
        case .expense: return saffron
        case .task: return Color(hex: 0x8FB3FF)
        case .food: return Color(hex: 0x9FE0B8)
        }
    }

    private static func dynamic(dark: UInt32, light: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .light ? UIColor(hex: light) : UIColor(hex: dark) })
    }
}

extension Font {
    /// Readex Pro, one family for Arabic and Latin. Falls back to the system font if it is missing.
    static func readex(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        let name: String
        switch weight {
        case .bold, .heavy, .black: name = "ReadexPro-Bold"
        case .semibold, .medium: name = "ReadexPro-SemiBold"
        default: name = "ReadexPro-Regular"
        }
        return UIFont(name: name, size: size) != nil ? .custom(name, size: size, relativeTo: style) : .system(size: size, weight: weight)
    }
}

extension Color {
    init(hex: UInt32) { self.init(uiColor: UIColor(hex: hex)) }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
