import Foundation

/// What the widgets show, as the page last worked it out (`app/widget.js`): one small file in the folder the app
/// shares with its widgets. The app writes it (`WidgetStore.write`), the widgets only read. Nothing in it leaves
/// the phone, and nothing of money, weight or the Health app's numbers is in it.
///
/// This file and `WidgetViews.swift` are compiled into the app as well as into the widgets: the app writes the
/// file, and a test build can show the widgets' drawings on a screen of its own to be photographed.
struct WidgetSnapshot: Codable, Equatable {
    struct Prayer: Codable, Equatable {
        let at: Double   // milliseconds since 1970, as the page counts time
        let n: String    // «العصر»
        var date: Date { Date(timeIntervalSince1970: at / 1000) }
    }
    struct Now: Codable, Equatable {
        let at: Double
        let t: String    // the summary's «الحين» card: its title
        let s: String    // and the line under it, which may be empty
        var k: String? = nil    // which card it is
        // when that card is a question a notification's button can answer: the card that comes after it
        var a: String? = nil    // its title
        var b: String? = nil    // its line
        var ak: String? = nil   // and which card that one is
        var date: Date { Date(timeIntervalSince1970: at / 1000) }
    }
    struct Rings: Codable, Equatable {
        var gym: Double, study: Double, food: Double   // each 0...1
    }

    var v: Int
    var ready: Bool                  // the person has finished setup
    var day: String?                 // "2026-11-29": the day the rings and the lines are for
    var rings: Rings?
    var lines: [Now]?                // «الحين» for the rest of that day, each from its own moment on
    var gymDays: [Int]?              // the weekdays the person trains, 0 = Sunday
    var salah: Bool?                 // prayer times are switched on in the app
    var prayers: [Prayer]?
    /// The cards answered on a notification since the page last worked the day out (`WidgetStore.close`). The page
    /// never writes this: what it hands over next already knows the answers.
    var closed: [String]?

    // the names the page gives them (app/widget.js)
    enum CodingKeys: String, CodingKey { case v, ready = "set", day, rings, lines = "now", gymDays, salah, prayers, closed }
}

/// The next prayer, and the one before it (where the bar under it starts).
struct PrayerLook: Equatable {
    let name: String
    let at: Date
    let from: Date?
}

/// The day: the summary's three rings and its «الحين» card.
struct DayLook: Equatable {
    let gym: Double, study: Double, food: Double
    let title: String
    let sub: String
    /// The three rings as one number, for the ring on the lock screen.
    var percent: Int { Int(((gym + study + food) / 3 * 100).rounded()) }
}

enum WidgetDay {
    /// The page's days are Gregorian, in the phone's own time zone, whatever calendar the phone shows.
    static var calendar: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = .current; return c }

    /// "2026-11-29", in Latin digits
    static func key(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
        return "\(c.year ?? 0)-\(two(c.month ?? 0))-\(two(c.day ?? 0))"
    }

    /// "3:05 م", as the screens write a time
    static func clock(_ date: Date) -> String {
        let c = calendar.dateComponents([.hour, .minute], from: date)
        let h = c.hour ?? 0, m = c.minute ?? 0
        return "\(h % 12 == 0 ? 12 : h % 12):\(m < 10 ? "0" : "")\(m) \(h >= 12 ? "م" : "ص")"
    }

    static func midnight(after date: Date) -> Date {
        calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: date)) ?? date.addingTimeInterval(86400)
    }
}

extension WidgetSnapshot {
    /// The first prayer after `now`, or nil when the times have run out (the app was not opened for a fortnight).
    func prayer(at now: Date) -> PrayerLook? {
        let all = (prayers ?? []).sorted { $0.at < $1.at }
        guard let i = all.firstIndex(where: { $0.date > now }) else { return nil }
        return PrayerLook(name: all[i].n, at: all[i].date, from: i > 0 ? all[i - 1].date : nil)
    }

    /// The moments the prayer widget changes after `now`: each prayer's own time, when the next one takes its place.
    func prayerTimes(after now: Date, count: Int) -> [Date] {
        Array((prayers ?? []).map(\.date).filter { $0 > now }.sorted().prefix(count))
    }

    /// The day as it stands at `now`. On the day the page worked out, its rings and the line for this hour. On a
    /// later day the app has not been opened yet: nothing is logged, a rest day's ring is whole as the summary
    /// draws it, and the line asks for the day to be started.
    func dayLook(at now: Date) -> DayLook {
        if let day, day == WidgetDay.key(now), let rings {
            let all = (lines ?? []).sorted { $0.at < $1.at }
            let line = all.last(where: { $0.date <= now }) ?? all.first
            var title = line?.t ?? "يومك تمام", sub = line?.s ?? ""
            // a question answered on its notification is not asked again here: the card that comes after it shows
            if let line, let k = line.k, let closed, closed.contains(k) {
                if let next = line.a, !(line.ak.map { closed.contains($0) } ?? false) { title = next; sub = line.b ?? "" }
                else { title = "يومك تمام"; sub = "ما فيه شي مستعجل الحين" }
            }
            return DayLook(gym: rings.gym, study: rings.study, food: rings.food, title: title, sub: sub)
        }
        let weekday = WidgetDay.calendar.component(.weekday, from: now) - 1   // 0 = Sunday, as the page counts
        let rest = !(gymDays ?? []).contains(weekday)
        return DayLook(gym: rest ? 1 : 0, study: 0, food: 0, title: "يوم جديد", sub: "افتح دبّر وشوف خطة يومك")
    }

    /// The moments the day widget changes after `now`: each new line today, and each midnight for a week.
    func dayTimes(after now: Date) -> [Date] {
        var out: [Date] = []
        if let day, day == WidgetDay.key(now) {
            let end = WidgetDay.midnight(after: now)
            out += (lines ?? []).map(\.date).filter { $0 > now && $0 < end }.sorted()
        }
        var night = WidgetDay.midnight(after: now)
        for _ in 0..<7 { out.append(night); night = WidgetDay.midnight(after: night) }
        return out
    }

    /// What the widgets show before a person's own numbers exist: in the widget gallery, and as the placeholder.
    static func sample(at now: Date = Date()) -> WidgetSnapshot {
        let cal = WidgetDay.calendar, start = cal.startOfDay(for: now)
        func at(_ day: Int, _ h: Int, _ m: Int) -> Double {
            ((cal.date(byAdding: .day, value: day, to: start) ?? start).addingTimeInterval(Double(h * 3600 + m * 60))).timeIntervalSince1970 * 1000
        }
        var prayers: [Prayer] = []
        for day in -1...2 {
            for (name, h, m) in [("الفجر", 4, 57), ("الظهر", 11, 42), ("العصر", 14, 43), ("المغرب", 17, 4), ("العشاء", 18, 34)] {
                prayers.append(Prayer(at: at(day, h, m), n: name))
            }
        }
        return WidgetSnapshot(v: 1, ready: true, day: WidgetDay.key(now), rings: Rings(gym: 1, study: 0.52, food: 0.31),
                              lines: [Now(at: at(0, 0, 0), t: "تغدّيت؟", s: "باقي 107 غ بروتين اليوم")],
                              gymDays: [0, 1, 3, 4], salah: true, prayers: prayers)
    }
}

/// The folder the app shares with its widgets, and the one file in it.
enum WidgetStore {
    static let group = "group.com.dabbir.app"
    static let kinds = (prayer: "dabbir.prayer", day: "dabbir.day")

    static var url: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("widgets.json")
    }

    static func read() -> WidgetSnapshot? {
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
    }

    /// A question was answered on its notification (`PageReminders`): until the page hands the day over again,
    /// the widgets stop asking it, and a day said to be trained has its ring whole. False when nothing was kept.
    static func close(_ keys: [String], trained: Bool) -> Bool {
        guard let url, var snap = read(), !keys.isEmpty else { return false }
        snap.closed = Array(Set((snap.closed ?? []) + keys)).sorted()
        if trained { snap.rings?.gym = 1 }
        guard let json = try? JSONEncoder().encode(snap) else { return false }
        return (try? json.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil
    }

    /// Keeps what the page handed over. False when there is nothing to redraw: the file already says the same, the
    /// page handed over something the widgets could not read, or this build has no shared folder.
    static func write(_ json: Data) -> Bool {
        guard let url, (try? JSONDecoder().decode(WidgetSnapshot.self, from: json)) != nil else { return false }
        if let held = try? Data(contentsOf: url), held == json { return false }
        // readable while the phone is locked (after its first unlock): the lock screen's widgets are drawn then
        return (try? json.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil
    }
}
