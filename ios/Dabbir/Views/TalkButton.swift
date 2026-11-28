import SwiftUI

/// The one big button, and the one saffron thing on the screen. Tap to talk, tap again when you're done.
struct TalkButton: View {
    let listening: Bool
    let level: Float
    let action: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var breathe = false

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(Brand.brand.opacity(0.06)).frame(width: 176, height: 176)
                    .scaleEffect(listening ? 1 + CGFloat(level) * 0.25 : (breathe ? 1.06 : 1))
                Circle().fill(Brand.brand.opacity(0.14)).frame(width: 148, height: 148)
                    .scaleEffect(listening ? 1 + CGFloat(level) * 0.12 : 1)
                Circle().fill(Brand.brand).frame(width: 120, height: 120)
                    .shadow(color: Brand.brand.opacity(0.35), radius: 16, y: 6)
                Image(systemName: listening ? "stop.fill" : "mic.fill")
                    .font(.system(size: listening ? 34 : 42, weight: .semibold))
                    .foregroundStyle(Brand.brandForeground)
                    .contentTransition(.symbolEffect(.replace))
            }
            .animation(.easeOut(duration: 0.12), value: level)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(listening ? "وقّف التسجيل" : "اضغط وتكلّم")
        .sensoryFeedback(.impact(weight: .medium), trigger: listening)
        .onAppear(perform: startBreathing)
    }

    private func startBreathing() {
        guard !reduceMotion else { return }
        withAnimation(.easeInOut(duration: 2.4).repeatForever(autoreverses: true)) { breathe = true }
    }
}

#Preview {
    TalkButton(listening: false, level: 0) {}
        .padding()
        .background(Brand.background)
}
