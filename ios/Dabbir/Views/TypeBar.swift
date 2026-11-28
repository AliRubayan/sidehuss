import SwiftUI

/// The text field at the bottom, for when talking isn't an option.
struct TypeBar: View {
    @Binding var text: String
    var focused: FocusState<Bool>.Binding
    let onSend: () -> Void

    var body: some View {
        HStack(spacing: Space.s2) {
            TextField("أو اكتب هنا…", text: $text)
                .focused(focused)
                .submitLabel(.send)
                .onSubmit(onSend)
                .dsField(focused: focused.wrappedValue)
            if !text.isEmpty {
                Button(action: onSend) {
                    Image(systemName: "arrow.up").font(.body.weight(.bold))
                        .frame(width: ControlHeight.regular - Space.s4 * 2)
                }
                .buttonStyle(.ds(.primary))
                .accessibilityLabel("أرسل")
                .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(.snappy(duration: 0.2), value: text.isEmpty)
        .padding(.horizontal, Space.s4).padding(.vertical, Space.s2)
        .background(Brand.background.opacity(0.96))
    }
}
