import SwiftUI

/// One option of a segmented control.
struct DSOption<Value: Hashable>: Identifiable {
    let value: Value
    let title: String
    var id: Value { value }
}

/// Two or three options in one pill track; the selected one slides in saffron.
struct DSSegmented<Value: Hashable>: View {
    @Binding var selection: Value
    let options: [DSOption<Value>]
    @Namespace private var thumb

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options) { option in
                Button { select(option.value) } label: {
                    Text(option.title)
                        .font(.ds(.label))
                        .foregroundStyle(option.value == selection ? Brand.primaryForeground : Brand.mutedForeground)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background {
                            if option.value == selection {
                                Capsule().fill(Brand.primary).matchedGeometryEffect(id: "thumb", in: thumb)
                            }
                        }
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(option.value == selection ? [.isSelected] : [])
            }
        }
        .padding(4)
        .background(Brand.mutedBackground, in: .capsule)
        .sensoryFeedback(.selection, trigger: selection)
    }

    private func select(_ value: Value) {
        withAnimation(.snappy(duration: 0.28)) { selection = value }
    }
}

#Preview {
    DSSegmented(selection: .constant("m"), options: [DSOption(value: "m", title: "ذكر"), DSOption(value: "f", title: "أنثى")])
        .padding()
        .background(Brand.background)
}
