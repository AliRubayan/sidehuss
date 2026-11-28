import DabbirCore
import Foundation
import UserNotifications

/// Puts the planned reminders into iOS as local notifications. No server, no AI: the plan is
/// `ReminderPlanner` in DabbirCore. Re-planned every time something is saved and when the app opens.
@MainActor
enum ReminderScheduler {
    private static let sentKey = "dabbir.reminders.sent"
    private static let askedKey = "dabbir.reminders.asked"

    /// Ask once, right after the first thing is saved, so the question makes sense.
    static func askOnce() async {
        guard !UserDefaults.standard.bool(forKey: askedKey) else { return }
        UserDefaults.standard.set(true, forKey: askedKey)
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }

    static func refresh(entries: [Entry], prayers: [Date], isPro: Bool, now: Date = .now) async {
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .authorized else { return }

        let history = entries.map { LogEvent(kind: $0.kind, at: $0.createdAt) }
        let tasks = entries.compactMap(dueTask)
        let sent = loadSent()
        let muted = ReminderPlanner.muted(sent: sent, history: history, now: now)
        let plan = ReminderPlanner(calendar: .current)
            .plan(now: now, history: history, tasks: tasks, prayers: prayers, muted: muted, isPro: isPro)

        center.removeAllPendingNotificationRequests()
        for r in plan {
            let content = UNMutableNotificationContent()
            content.title = r.title
            content.body = r.body
            content.sound = .default
            let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: r.at)
            let request = UNNotificationRequest(identifier: r.id, content: content,
                                                trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false))
            try? await center.add(request)
        }
        // keep the last 30, so "ignored 3 times in a row" can be checked later
        let past = sent.filter { $0.at < now }
        saveSent(Array((past + plan.map { SentReminder(rule: $0.rule, at: $0.at) }).suffix(30)))
    }

    private static func dueTask(_ e: Entry) -> DueTask? {
        guard e.kind == .task, !e.done, let day = e.dueDay, let date = DayString.date(day) else { return nil }
        let title = e.title ?? "مهمة"
        guard let time = e.dueTime else { return DueTask(title: title, due: date, hasTime: false) }
        let hm = time.split(separator: ":").compactMap { Int($0) }
        guard hm.count == 2, let at = Calendar.current.date(bySettingHour: hm[0], minute: hm[1], second: 0, of: date) else {
            return DueTask(title: title, due: date, hasTime: false)
        }
        return DueTask(title: title, due: at, hasTime: true)
    }

    private static func loadSent() -> [SentReminder] {
        guard let data = UserDefaults.standard.data(forKey: sentKey) else { return [] }
        return (try? JSONDecoder().decode([SentReminder].self, from: data)) ?? []
    }

    private static func saveSent(_ list: [SentReminder]) {
        UserDefaults.standard.set(try? JSONEncoder().encode(list), forKey: sentKey)
    }
}
