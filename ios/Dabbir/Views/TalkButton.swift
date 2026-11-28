import SwiftUI

/// The one big button. Tap to talk, tap again when you're done.
struct TalkButton: View {
    let listening: Bool
    let level: Float
    let action: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var breathe = false

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(Brand.saffron.opacity(0.07)).frame(width: 176, height: 176)
                    .scaleEffect(listening ? 1 + CGFloat(level) * 0.25 : (breathe ? 1.06 : 1))
                Circle().fill(Brand.saffron.opacity(0.16)).frame(width: 148, height: 148)
                    .scaleEffect(listening ? 1 + CGFloat(level) * 0.12 : 1)
                Circle().fill(Brand.saffron).frame(width: 120, height: 120)
                Image(systemName: listening ? "stop.fill" : "mic.fill")
                    .font(.system(size: listening ? 34 : 42, weight: .semibold))
                    .foregroundStyle(Brand.night)
            }
            .animation(.easeOut(duration: 0.12), value: level)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(listening ? "وقّف التسجيل" : "اضغط وتكلّم")
        .sensoryFeedback(.impact(weight: .medium), trigger: listening)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 2.4).repeatForever(autoreverses: true)) { breathe = true }
        }
    }
}
