import Foundation

// Smart reminders, all on the phone and all code (no AI, no server).
// They come from: what you logged before (the usual time you eat, train, log money), your tasks, and
// prayer times. Rules agreed with ali: at most 4 a day, never during a prayer, quiet 11 pm to 6 am,
// a reminder you ignore 3 times in a row stops, and every text is a fixed Arabic template.

/// Something the user logged, and when.
public struct LogEvent: Sendable, Equatable {
    public let kind: EntryKind
    public let at: Date
    public init(kind: EntryKind, at: Date) { self.kind = kind; self.at = at }
}

/// An open task with a due date. `hasTime` is false when only the day was said.
public struct DueTask: Sendable, Equatable {
    public let title: String
    public let due: Date
    public let hasTime: Bool
    public init(title: String, due: Date, hasTime: Bool) { self.title = title; self.due = due; self.hasTime = hasTime }
}

public struct Reminder: Sendable, Equatable, Identifiable {
    public enum Rule: String, Sendable, CaseIterable, Codable {
        case task, breakfast, lunch, dinner, gym, money

        /// What logging answers this reminder. Tasks are answered by ticking the task, not by a log.
        public var kind: EntryKind? {
            switch self {
            case .breakfast, .lunch, .dinner: .food
            case .gym: .gym
            case .money: .expense
            case .task: nil
            }
        }
    }

    public let id: String
    public let rule: Rule
    public let at: Date
    public let title: String
    public let body: String
}

/// A reminder that was scheduled, kept so we can tell later whether it was answered.
public struct SentReminder: Sendable, Equatable, Codable {
    public let rule: Reminder.Rule
    public let at: Date
    public init(rule: Reminder.Rule, at: Date) { self.rule = rule; self.at = at }
}

public struct ReminderPlanner: Sendable {
    public var calendar: Calendar
    public var maxPerDay = 4
    /// Quiet from 23:00 to 06:00, in minutes after midnight.
    public var quietFrom = 23 * 60
    public var quietUntil = 6 * 60
    /// "During a prayer" = from 5 minutes before the adhan to 20 minutes after it.
    public var prayerBefore: TimeInterval = 5 * 60
    public var prayerAfter: TimeInterval = 20 * 60

    public init(calendar: Calendar) { self.calendar = calendar }

    // Meal windows in minutes after midnight, and how long after your usual time we ask.
    static let meals: [(rule: Reminder.Rule, from: Int, to: Int)] = [
        (.breakfast, 4 * 60, 11 * 60), (.lunch, 11 * 60, 16 * 60), (.dinner, 16 * 60, 24 * 60),
    ]
    static let nudgeAfter = 45          // minutes after the usual time
    static let learnDays = 21           // look back this many days
    static let minDays = 3              // a habit needs at least this many days

    /// The reminders for the rest of today and for tomorrow, at most `maxPerDay` a day, sorted by time.
    public func plan(now: Date, history: [LogEvent], tasks: [DueTask], prayers: [Date],
                     muted: Set<Reminder.Rule> = [], isPro: Bool) -> [Reminder] {
        let today = calendar.startOfDay(for: now)
        var out: [Reminder] = []
        // tasks due today, tomorrow or the day after (a midnight deadline is said the evening before)
        let taskPicks = (0..<3).flatMap { offset -> [Reminder] in
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { return [] }
            return taskReminders(day: day, tasks: tasks).compactMap { place($0, prayers: prayers, day: day) }
        }
        for offset in 0..<2 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { continue }
            var picks = taskPicks.filter { calendar.isDate($0.at, inSameDayAs: day) }
            picks += habitReminders(day: day, history: history, muted: muted, isPro: isPro).compactMap { place($0, prayers: prayers, day: day) }
            let fixed = picks.filter { $0.at > now.addingTimeInterval(60) }
            // tasks first, then the order of Rule.allCases; then by time
            let order = Dictionary(uniqueKeysWithValues: Reminder.Rule.allCases.enumerated().map { ($1, $0) })
            let kept = fixed.sorted { (order[$0.rule]!, $0.at) < (order[$1.rule]!, $1.at) }.prefix(maxPerDay)
            out += kept
        }
        return out.sorted { $0.at < $1.at }
    }

    /// Rules the user ignored the last 3 times: no log of that kind within 3 hours after the reminder.
    public static func muted(sent: [SentReminder], history: [LogEvent], now: Date) -> Set<Reminder.Rule> {
        var out: Set<Reminder.Rule> = []
        for rule in Reminder.Rule.allCases {
            guard let kind = rule.kind else { continue }
            let past = sent.filter { $0.rule == rule && $0.at.addingTimeInterval(3 * 3600) <= now }
                .sorted { $0.at > $1.at }.prefix(3)
            guard past.count == 3 else { continue }
            let ignored = past.allSatisfy { s in
                !history.contains { $0.kind == kind && $0.at >= s.at && $0.at <= s.at.addingTimeInterval(3 * 3600) }
            }
            if ignored { out.insert(rule) }
        }
        return out
    }

    // MARK: rules

    private func taskReminders(day: Date, tasks: [DueTask]) -> [Reminder] {
        tasks.compactMap { t in
            guard calendar.isDate(t.due, inSameDayAs: day) else { return nil }
            let when = t.hasTime ? t.due.addingTimeInterval(-3600) : self.at(day, minute: 9 * 60)
            return Reminder(id: "task-\(Self.key(day, calendar))-\(t.title)", rule: .task, at: when,
                            title: t.title, body: t.hasTime ? "بعد ساعة" : "اليوم")
        }
    }

    private func habitReminders(day: Date, history: [LogEvent], muted: Set<Reminder.Rule>, isPro: Bool) -> [Reminder] {
        let past = history.filter { $0.at < day && $0.at >= day.addingTimeInterval(-Double(Self.learnDays) * 86400) }
        let onDay = history.filter { calendar.isDate($0.at, inSameDayAs: day) }
        var out: [Reminder] = []

        for meal in Self.meals where !muted.contains(meal.rule) {
            let inWindow: (LogEvent) -> Bool = { e in
                let m = self.minute(e.at)
                return e.kind == .food && m >= meal.from && m < meal.to
            }
            if onDay.contains(where: inWindow) { continue }
            guard let usual = usualMinute(past.filter(inWindow)) else { continue }
            out.append(make(meal.rule, day: day, minute: min(usual + Self.nudgeAfter, meal.to - 1)))
        }

        if !muted.contains(.gym), !onDay.contains(where: { $0.kind == .gym }) {
            let gym = past.filter { $0.kind == .gym }
            let weekday = calendar.component(.weekday, from: day)
            let daysOnThisWeekday = Set(gym.filter { calendar.component(.weekday, from: $0.at) == weekday }
                .map { calendar.startOfDay(for: $0.at) })
            if daysOnThisWeekday.count >= 2, let usual = usualMinute(gym) {
                out.append(make(.gym, day: day, minute: usual + 60))
            }
        }

        if isPro, !muted.contains(.money), !onDay.contains(where: { $0.kind == .expense }) {
            let lastWeek = history.filter { $0.kind == .expense && $0.at < day && $0.at >= day.addingTimeInterval(-7 * 86400) }
            if Set(lastWeek.map { calendar.startOfDay(for: $0.at) }).count >= Self.minDays {
                out.append(make(.money, day: day, minute: 21 * 60 + 30))
            }
        }
        return out
    }

    /// The usual minute of the day: the median of the first log on each day, if there are enough days.
    func usualMinute(_ events: [LogEvent]) -> Int? {
        let firstPerDay = Dictionary(grouping: events) { calendar.startOfDay(for: $0.at) }
            .values.compactMap { $0.map(\.at).min() }.map(minute).sorted()
        guard firstPerDay.count >= Self.minDays else { return nil }
        let n = firstPerDay.count
        return n % 2 == 1 ? firstPerDay[n / 2] : (firstPerDay[n / 2 - 1] + firstPerDay[n / 2]) / 2
    }

    /// Move a reminder out of a prayer (to just after it) and drop it if it lands in quiet hours.
    func place(_ r: Reminder, prayers: [Date], day: Date) -> Reminder? {
        var at = r.at
        for _ in 0..<3 {
            guard let p = prayers.first(where: { at >= $0.addingTimeInterval(-prayerBefore) && at < $0.addingTimeInterval(prayerAfter) }) else { break }
            at = p.addingTimeInterval(prayerAfter)
        }
        let m = minute(at)
        if m >= quietFrom || m < quietUntil {
            guard r.rule == .task else { return nil }
            let due = r.at.addingTimeInterval(3600)
            // a task due early in the morning: say it at 6:00, if that is still before it is due;
            // otherwise (a midnight deadline) at 22:30 the evening before
            let six = self.at(calendar.startOfDay(for: at), minute: quietUntil)
            if m < quietUntil && six < due {
                at = six
            } else {
                let evening = m >= quietFrom ? calendar.startOfDay(for: at)
                    : calendar.date(byAdding: .day, value: -1, to: calendar.startOfDay(for: at)) ?? at
                at = self.at(evening, minute: quietFrom - 30)
            }
        }
        return Reminder(id: r.id, rule: r.rule, at: at, title: r.title, body: r.body)
    }

    // MARK: helpers

    private func make(_ rule: Reminder.Rule, day: Date, minute m: Int) -> Reminder {
        let text = Self.text[rule]!
        return Reminder(id: "\(rule.rawValue)-\(Self.key(day, calendar))", rule: rule, at: at(day, minute: m), title: text.0, body: text.1)
    }

    /// Fixed Arabic wording for every reminder.
    static let text: [Reminder.Rule: (String, String)] = [
        .breakfast: ("فطرت؟", "قلها بصوتك وأحسبها لك"),
        .lunch: ("تغدّيت؟", "قلها بصوتك وأحسبها لك"),
        .dinner: ("تعشّيت؟", "قلها بصوتك وأحسبها لك"),
        .gym: ("اليوم يوم نادي", "تمرّنت؟ قل وش لعبت"),
        .money: ("صرفت شي اليوم؟", "قلها بصوتك قبل تنساها"),
        .task: ("", ""),
    ]

    func minute(_ d: Date) -> Int {
        let c = calendar.dateComponents([.hour, .minute], from: d)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }

    private func at(_ day: Date, minute m: Int) -> Date {
        calendar.date(byAdding: .minute, value: m, to: calendar.startOfDay(for: day)) ?? day
    }

    static func key(_ day: Date, _ cal: Calendar) -> String {
        let c = cal.dateComponents([.year, .month, .day], from: day)
        return String(format: "%04d%02d%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

/// Totals that must be exact.
public enum Totals {
    /// Money is summed in halalas, so 0.1 + 0.2 is exactly 0.3.
    public static func money(_ amounts: [Double]) -> Double {
        Double(amounts.reduce(0) { $0 + Int(($1 * 100).rounded()) }) / 100
    }
}
