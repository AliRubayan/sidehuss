#if DEBUG
import SwiftUI
import WidgetKit

/// Test builds only (`-dabbirWidgetGallery YES`): the widgets' own drawings on one screen, at the sizes an iPhone
/// gives them, for a simulator pass to photograph. A simulator has no way to be told to put a widget on its home
/// screen, so this is where their look is checked: the same views the widget extension draws (`WidgetViews.swift`),
/// from the person's own file when the page has written one and from the example otherwise
/// (`-dabbirWidgetGallery example` draws the example whatever the file says).
///
/// What it cannot show is the phone's own part: the box a widget is given, its tinted and see-through modes, and
/// the lock screen's rendering. Those are seen on a real iPhone.
struct WidgetGallery: View {
    private static var said: String { UserDefaults.standard.string(forKey: "dabbirWidgetGallery") ?? "" }
    static var asked: Bool { !said.isEmpty && said != "NO" }

    private let now = Date()
    private let snap: WidgetSnapshot
    private let own: Bool

    init() {
        let held = WidgetStore.read()
        if Self.said != "example", let held, held.ready { snap = held; own = true } else { snap = WidgetSnapshot.sample(); own = false }
    }

    var body: some View {
        let prayer = snap.prayer(at: now), day = snap.dayLook(at: now)
        let later = snap.dayLook(at: WidgetDay.midnight(after: now).addingTimeInterval(9 * 3600))
        ZStack {
            LinearGradient(colors: [Color(red: 0.23, green: 0.26, blue: 0.34), Color(red: 0.10, green: 0.11, blue: 0.15)], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            VStack(spacing: 14) {
                HStack(spacing: 16) {
                    box(158) { PrayerSmallView(look: prayer, hint: "افتح دبّر عشان نحدّث الأوقات") }
                    box(158) { DaySmallView(look: day, hint: "") }
                }
                box(338) { DayMediumView(look: day, hint: "") }
                // the lock screen: the line beside the date, the rectangle and the ring
                VStack(spacing: 10) {
                    PrayerInlineView(look: prayer).font(.system(size: 15, weight: .semibold))
                    HStack(spacing: 14) {
                        PrayerRectView(look: prayer, hint: "").frame(width: 160, height: 72)
                        DayCircleView(look: day, backed: false).frame(width: 72, height: 72).background(Circle().fill(Color.black.opacity(0.28)))
                    }
                }
                .foregroundStyle(Color.white)
                .padding(.vertical, 14)
                .frame(width: 338)
                .background(LinearGradient(colors: [Color(red: 0.11, green: 0.17, blue: 0.29), Color(red: 0.42, green: 0.25, blue: 0.31)], startPoint: .topLeading, endPoint: .bottomTrailing),
                            in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                // the other things they say: before setup, and on a day the app has not been opened yet
                HStack(spacing: 16) {
                    box(158) { PrayerSmallView(look: nil, hint: "افتح دبّر وكمّل إعدادك") }
                    box(158) { DaySmallView(look: later, hint: "") }
                }
                Text(own ? "the person's own file" : Self.said == "example" ? "the example" : "the example (no file from the page on this build)")
                    .font(.system(size: 11)).foregroundStyle(Color.white.opacity(0.6))
                    .environment(\.layoutDirection, .leftToRight)
            }
            .padding(.vertical, 8)
        }
        .dabbirWidget()
        .preferredColorScheme(.dark)
    }

    /// A home-screen widget's box: the card colour, the phone's rounding, and the margin the phone leaves inside.
    private func box<Content: View>(_ width: CGFloat, @ViewBuilder _ content: () -> Content) -> some View {
        content()
            .padding(16)
            .frame(width: width, height: 158)
            .background(WidgetLook.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}
#endif
