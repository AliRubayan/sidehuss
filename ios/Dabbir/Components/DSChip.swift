import SwiftUI

/// A choice as a small pill. Selected = saffron fill. Use for three or more options.
struct DSChip: View {
    let title: String
    var detail: String? = nil
    let isOn: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(title).font(.ds(.label))
                if let detail {
                    Text(detail).font(.ds(.caption)).opacity(isOn ? 0.65 : 1)
                        .foregroundStyle(isOn ? Brand.primaryForeground : Brand.mutedForeground)
                }
            }
            .foregroundStyle(isOn ? Brand.primaryForeground : Brand.foreground)
            .padding(.horizontal, Space.s4)
            .frame(minHeight: 40)
            .background(isOn ? Brand.primary : .clear, in: .capsule)
            .overlay { Capsule().strokeBorder(isOn ? Brand.primary : Brand.input, lineWidth: 1) }
            .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? [.isSelected] : [])
        .sensoryFeedback(.selection, trigger: isOn)
        .animation(.easeOut(duration: 0.15), value: isOn)
    }
}

#Preview {
    HStack {
        DSChip(title: "مبتدئ", detail: "أقل من سنة", isOn: false) {}
        DSChip(title: "متوسط", detail: "١–٣ سنين", isOn: true) {}
    }
    .padding()
    .background(Brand.background)
}
