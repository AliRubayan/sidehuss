import SwiftUI

/// Pill button. primary (saffron, the one main action), secondary, outline, ghost, destructive.
/// Use with `.buttonStyle(.ds(.primary))`.
struct DSButtonStyle: ButtonStyle {
    enum Variant { case primary, secondary, outline, ghost, destructive }
    enum Size { case sm, regular, lg }

    var variant: Variant = .primary
    var size: Size = .regular
    var fullWidth = false

    func makeBody(configuration: Configuration) -> some View {
        DSButtonBody(configuration: configuration, variant: variant, size: size, fullWidth: fullWidth)
    }
}

struct DSButtonBody: View {
    let configuration: ButtonStyle.Configuration
    let variant: DSButtonStyle.Variant
    let size: DSButtonStyle.Size
    let fullWidth: Bool
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        configuration.label
            .font(size == .sm ? .ds(.label) : .readex(16, .semibold, relativeTo: .body))
            .foregroundStyle(foreground)
            .padding(.horizontal, size == .sm ? Space.s3 : Space.s4)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: height)
            .background(fill(pressed: configuration.isPressed), in: .capsule)
            .overlay {
                if variant == .outline {
                    Capsule().strokeBorder(Brand.input, lineWidth: 1)
                }
            }
            .contentShape(.capsule)
            .shadow(color: variant == .primary && isEnabled ? Brand.primary.opacity(0.35) : .clear, radius: 12, y: 6)
            .opacity(isEnabled ? 1 : 0.5)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }

    private var height: CGFloat {
        switch size {
        case .sm: ControlHeight.sm
        case .regular: ControlHeight.regular
        case .lg: 52
        }
    }

    private var foreground: Color {
        switch variant {
        case .primary: Brand.primaryForeground
        case .destructive: .white
        case .secondary, .outline, .ghost: Brand.foreground
        }
    }

    private func fill(pressed: Bool) -> Color {
        switch variant {
        case .primary: pressed ? Brand.primaryPressed : Brand.primary
        case .secondary: Brand.secondary.opacity(pressed ? 0.8 : 1)
        case .destructive: Brand.destructive.opacity(pressed ? 0.9 : 1)
        case .outline: pressed ? Brand.accent : Brand.inputFill
        case .ghost: pressed ? Brand.accent : .clear
        }
    }
}

extension ButtonStyle where Self == DSButtonStyle {
    static func ds(_ variant: DSButtonStyle.Variant = .primary, size: DSButtonStyle.Size = .regular, fullWidth: Bool = false) -> DSButtonStyle {
        DSButtonStyle(variant: variant, size: size, fullWidth: fullWidth)
    }
}

#Preview {
    VStack(spacing: Space.s3) {
        Button("تمّ") {}.buttonStyle(.ds(.primary, size: .lg, fullWidth: true))
        Button("ثانوي") {}.buttonStyle(.ds(.secondary))
        Button("إطار") {}.buttonStyle(.ds(.outline))
        Button("شفاف") {}.buttonStyle(.ds(.ghost))
        Button("احذف") {}.buttonStyle(.ds(.destructive))
        Button("معطّل") {}.buttonStyle(.ds(.primary)).disabled(true)
    }
    .padding()
    .background(Brand.background)
}
