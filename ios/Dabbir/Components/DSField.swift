import SwiftUI

/// shadcn Input look for a text field: faint fill, 1pt border, and a 3pt grey ring while focused.
struct DSField: ViewModifier {
    var focused: Bool

    func body(content: Content) -> some View {
        content
            .font(.ds(.body))
            .foregroundStyle(Brand.foreground)
            .padding(.horizontal, Space.s3)
            .frame(minHeight: ControlHeight.regular)
            .background(Brand.inputFill, in: .rect(cornerRadius: Radius.md))
            .overlay {
                RoundedRectangle(cornerRadius: Radius.md).strokeBorder(focused ? Brand.ring : Brand.input, lineWidth: 1)
            }
            .overlay {
                RoundedRectangle(cornerRadius: Radius.md + 3)
                    .stroke(Brand.ring.opacity(focused ? 0.5 : 0), lineWidth: 3)
                    .padding(-2.5)
            }
            .animation(.easeOut(duration: 0.15), value: focused)
    }
}

extension View {
    func dsField(focused: Bool = false) -> some View { modifier(DSField(focused: focused)) }
}

#Preview {
    VStack(spacing: Space.s4) {
        TextField("أو اكتب هنا…", text: .constant("")).dsField()
        TextField("أو اكتب هنا…", text: .constant("قهوة ١٥")).dsField(focused: true)
    }
    .padding()
    .background(Brand.background)
}
