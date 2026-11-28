import SwiftUI

/// shadcn Card: card fill, 1pt border, 14pt corners, small shadow. Use with `.dsCard()`.
struct DSCard: ViewModifier {
    var padding: CGFloat = Space.s4
    var dashed = false

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(Brand.card, in: .rect(cornerRadius: Radius.xl))
            .overlay {
                RoundedRectangle(cornerRadius: Radius.xl)
                    .strokeBorder(dashed ? Brand.input : Brand.border,
                                  style: StrokeStyle(lineWidth: 1, dash: dashed ? [5, 4] : []))
            }
            .shadow(color: .black.opacity(0.3), radius: 1.5, y: 1)
    }
}

extension View {
    /// Puts the view on a design-system card. `dashed` marks a draft that is not saved yet.
    func dsCard(padding: CGFloat = Space.s4, dashed: Bool = false) -> some View {
        modifier(DSCard(padding: padding, dashed: dashed))
    }
}

#Preview {
    VStack(spacing: Space.s3) {
        Text("بطاقة").font(.ds(.headline)).foregroundStyle(Brand.foreground)
            .frame(maxWidth: .infinity, alignment: .leading).dsCard()
        Text("مسودة").font(.ds(.headline)).foregroundStyle(Brand.foreground)
            .frame(maxWidth: .infinity, alignment: .leading).dsCard(dashed: true)
    }
    .padding()
    .background(Brand.background)
}
