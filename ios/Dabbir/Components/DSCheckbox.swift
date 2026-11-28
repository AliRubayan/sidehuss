import SwiftUI

/// shadcn Checkbox with its label. The whole row is the tap target.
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
        RoundedRectangle(cornerRadius: 5)
            .fill(isOn ? Brand.primary : Brand.inputFill)
            .overlay { RoundedRectangle(cornerRadius: 5).strokeBorder(isOn ? Brand.primary : Brand.input, lineWidth: 1) }
            .frame(width: 20, height: 20)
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
