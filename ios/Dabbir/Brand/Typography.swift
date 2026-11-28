import SwiftUI
import UIKit

/// Type roles. Readex Pro for Arabic and Latin, scaled with Dynamic Type.
enum TypeRole {
    case display    // 30 bold: screen titles
    case title      // 24 semibold: section heads, big numbers
    case headline   // 18 semibold: card titles
    case body       // 16 regular
    case label      // 14 medium: buttons, chips
    case caption    // 12 regular: hints, units

    var size: CGFloat {
        switch self {
        case .display: 30
        case .title: 24
        case .headline: 18
        case .body: 16
        case .label: 14
        case .caption: 12
        }
    }

    var weight: Font.Weight {
        switch self {
        case .display: .bold
        case .title, .headline: .semibold
        case .label: .medium
        case .body, .caption: .regular
        }
    }

    var textStyle: Font.TextStyle {
        switch self {
        case .display: .largeTitle
        case .title: .title2
        case .headline: .headline
        case .body: .body
        case .label: .subheadline
        case .caption: .caption
        }
    }
}

extension Font {
    /// A design-system font, e.g. `.font(.ds(.body))`.
    static func ds(_ role: TypeRole) -> Font { readex(role.size, role.weight, relativeTo: role.textStyle) }

    /// Readex Pro at a size that follows Dynamic Type. Falls back to the system font if it is missing.
    static func readex(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        let name: String
        switch weight {
        case .bold, .heavy, .black: name = "ReadexPro-Bold"
        case .semibold, .medium: name = "ReadexPro-SemiBold"
        default: name = "ReadexPro-Regular"
        }
        if UIFont(name: name, size: size) != nil { return .custom(name, size: size, relativeTo: style) }
        return .system(style, weight: weight)
    }
}
