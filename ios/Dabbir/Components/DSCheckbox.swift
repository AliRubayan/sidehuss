import SwiftUI

/// Agree/tick row: a round tick that fills saffron, with its label. The whole row is the tap target.
/// Used instead of switches for consent.
struct DSCheckbox: View {
    @Binding var isOn: Bool
    let label: String

    var body: some View {
        Button(action: toggle) {
            HStack(alignment: .top, spacing: Space.s3) {
                box.padding(.top, 2)
                Text(label)
                    .font(.ds(.body)).foregroundStyle(Brand.foreground)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .frame(minHeight: ControlHeight.regular)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? [.isSelected] : [])
        .sensoryFeedback(.selection, trigger: isOn)
    }

    private var box: some View {
        Circle()
            .fill(isOn ? Brand.primary : .clear)
            .overlay { Circle().strokeBorder(isOn ? Brand.primary : Brand.input, lineWidth: 1.5) }
            .frame(width: 24, height: 24)
            .overlay {
                if isOn {
                    Image(systemName: "checkmark").font(.caption.weight(.bold)).foregroundStyle(Brand.primaryForeground)
                }
            }
            .animation(.easeOut(duration: 0.15), value: isOn)
    }

    private func toggle() { isOn.toggle() }
}

#Preview {
    DSCheckbox(isOn: .constant(true), label: "أوافق على سياسة الخصوصية")
        .padding()
        .background(Brand.background)
}
