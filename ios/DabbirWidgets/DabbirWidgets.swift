import SwiftUI
import WidgetKit

/// Dabbir's widgets: «الصلاة الجاية» and «يومك». They read the one file the app keeps for them (`WidgetStore`) and
/// nothing else: no network, no account, no Health. The app asks for them to be drawn again whenever that file
/// changes; between two openings of the app they go on by its timetable (the prayer times for a fortnight ahead,
/// the day's lines hour by hour).
@main
struct DabbirWidgetBundle: WidgetBundle {
    var body: some Widget {
        PrayerWidget()
        DayWidget()
    }
}

/// What a widget is drawn from: the person's own file, or, in the phone's gallery of widgets before there is one,
/// an example that looks like a day.
private func held(preview: Bool) -> WidgetSnapshot? {
    let own = WidgetStore.read()
    if preview, own?.ready != true { return WidgetSnapshot.sample() }
    return own
}

// MARK: «الصلاة الجاية»

struct PrayerEntry: TimelineEntry {
    let date: Date
    let look: PrayerLook?
    let hint: String
}

struct PrayerProvider: TimelineProvider {
    func placeholder(in context: Context) -> PrayerEntry { entry(WidgetSnapshot.sample(), at: Date()) }

    func getSnapshot(in context: Context, completion: @escaping (PrayerEntry) -> Void) {
        completion(entry(held(preview: context.isPreview), at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PrayerEntry>) -> Void) {
        let now = Date(), snap = WidgetStore.read()
        // each prayer's own time is the moment the one after it takes its place
        var times: [Date] = []
        if let snap, snap.ready, snap.salah != false { times = snap.prayerTimes(after: now, count: 10) }
        // with nothing ahead there is nothing to wait for: the app asks for a new timetable when it has one
        completion(Timeline(entries: ([now] + times).map { entry(snap, at: $0) }, policy: times.isEmpty ? .never : .atEnd))
    }

    private func entry(_ snap: WidgetSnapshot?, at date: Date) -> PrayerEntry {
        guard let snap, snap.ready else { return PrayerEntry(date: date, look: nil, hint: "افتح دبّر وكمّل إعدادك") }
        guard snap.salah != false else { return PrayerEntry(date: date, look: nil, hint: "أوقات الصلاة مطفّاة. شغّلها من ملفك في دبّر") }
        let look = snap.prayer(at: date)
        return PrayerEntry(date: date, look: look, hint: look == nil ? "افتح دبّر عشان نحدّث الأوقات" : "")
    }
}

struct PrayerWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: PrayerEntry

    var body: some View {
        Group {
            switch family {
            case .accessoryInline: PrayerInlineView(look: entry.look)
            case .accessoryRectangular: PrayerRectView(look: entry.look, hint: entry.hint)
            default: PrayerSmallView(look: entry.look, hint: entry.hint)
            }
        }
        // A prayer's time on a locked phone is the person's to hide. Marked as private, it follows the phone's own
        // switch (Settings, Face ID & Passcode, Allow Access When Locked, Lock Screen Widgets): with that switch off
        // the phone draws a placeholder in its place until it is unlocked. With it on, nothing changes.
        .privacySensitive()
        .dabbirWidget()
        .widgetURL(WidgetLook.opens)
        .containerBackground(for: .widget) { family == .systemSmall ? WidgetLook.card : Color.clear }
    }
}

struct PrayerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.kinds.prayer, provider: PrayerProvider()) { entry in
            PrayerWidgetView(entry: entry)
        }
        .configurationDisplayName("الصلاة الجاية")
        .description("اسم الصلاة الجاية ووقتها وكم باقي عليها.")
        .supportedFamilies([.systemSmall, .accessoryInline, .accessoryRectangular])
    }
}

// MARK: «يومك»

struct DayEntry: TimelineEntry {
    let date: Date
    let look: DayLook?
    let hint: String
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { entry(WidgetSnapshot.sample(), at: Date()) }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(entry(held(preview: context.isPreview), at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let now = Date(), own = WidgetStore.read()
        guard let snap = own, snap.ready else { completion(Timeline(entries: [entry(own, at: now)], policy: .never)); return }
        // each new line of today, then each midnight for a week: a day the app is not opened on starts empty
        completion(Timeline(entries: ([now] + snap.dayTimes(after: now)).map { entry(snap, at: $0) }, policy: .atEnd))
    }

    private func entry(_ snap: WidgetSnapshot?, at date: Date) -> DayEntry {
        guard let snap, snap.ready else { return DayEntry(date: date, look: nil, hint: "افتح دبّر وكمّل إعدادك") }
        return DayEntry(date: date, look: snap.dayLook(at: date), hint: "")
    }
}

struct DayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View {
        Group {
            switch family {
            case .accessoryCircular: DayCircleView(look: entry.look)
            case .systemMedium: DayMediumView(look: entry.look, hint: entry.hint)
            default: DaySmallView(look: entry.look, hint: entry.hint)
            }
        }
        .privacySensitive() // the same for the day's rings and its question: see the prayer widget above
        .dabbirWidget()
        .widgetURL(WidgetLook.opens)
        .containerBackground(for: .widget) { family == .accessoryCircular ? Color.clear : WidgetLook.card }
    }
}

struct DayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.kinds.day, provider: DayProvider()) { entry in
            DayWidgetView(entry: entry)
        }
        .configurationDisplayName("يومك")
        .description("حلقات يومك الثلاث: النادي والمذاكرة والأكل، وأهم شي تسويه الحين.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}
