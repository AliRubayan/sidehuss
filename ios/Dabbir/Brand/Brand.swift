import SwiftUI
import DabbirCore

/// The Dabbir design system v4: shadcn/ui, dark and neutral, with pill buttons and a saffron primary.
/// Same tokens as `brand/ds/dabbir-ds.css`, so the iPhone app and the prototype look the same.
/// Saffron is for the one main action and the selected choice. Choices are small pills, never big boxes.
enum Brand {
    // Base
    static let background = Color(hex: 0x0A0A0A)
    static let foreground = Color(hex: 0xFAFAFA)
    static let card = Color(hex: 0x171717)
    static let primary = Color(hex: 0xF5A524)
    static let primaryPressed = Color(hex: 0xE09612)
    static let primaryForeground = Color(hex: 0x171717)
    static let secondary = Color(hex: 0x262626)
    static let mutedBackground = Color(hex: 0x262626)
    static let mutedForeground = Color(hex: 0xA1A1A1)
    static let accent = Color(hex: 0x262626)
    static let destructive = Color(hex: 0xFF6467)
    static let border = Color.white.opacity(0.10)
    static let input = Color.white.opacity(0.15)
    static let inputFill = Color.white.opacity(0.045)
    static let ring = Color(hex: 0x737373)

    // Brand: saffron for the one important thing on screen, never decoration.
    static let brand = Color(hex: 0xF5A524)
    static let brandForeground = Color(hex: 0x171717)
    static let logoRing = Color(hex: 0xF2E6CC)

    // Categories
    static let gym = Color(hex: 0xFB7185)
    static let money = Color(hex: 0xFBBF24)
    static let task = Color(hex: 0x60A5FA)
    static let food = Color(hex: 0x34D399)
    static let prayer = Color(hex: 0xA78BFA)

    static func color(_ kind: EntryKind) -> Color {
        switch kind {
        case .gym: gym
        case .expense: money
        case .task: task
        case .food: food
        }
    }
}

/// Corner radii (shadcn: radius 10).
enum Radius {
    static let sm: CGFloat = 6
    static let md: CGFloat = 8
    static let lg: CGFloat = 10
    static let xl: CGFloat = 14
    static let sheet: CGFloat = 22
}

/// Spacing on a 4-point grid.
enum Space {
    static let s1: CGFloat = 4
    static let s2: CGFloat = 8
    static let s3: CGFloat = 12
    static let s4: CGFloat = 16
    static let s5: CGFloat = 20
    static let s6: CGFloat = 24
    static let s7: CGFloat = 32
    static let s8: CGFloat = 44
}

/// Control heights. 44 is Apple's smallest comfortable tap target.
enum ControlHeight {
    static let sm: CGFloat = 36
    static let regular: CGFloat = 44
    static let lg: CGFloat = 48
}
