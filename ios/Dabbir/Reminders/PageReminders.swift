import Foundation
import UserNotifications

/// The reminders the screens ask for, as the phone's own local notifications.
///
/// The page plans them (`app/proto.js` section 8, `phoneReminders` in `app/reminders.js`): it knows the prayer
/// times, the gym days, the tasks and a running focus session. Each time that plan changes it hands over the whole
/// list for the week ahead, and the phone replaces what it held. The phone only rings: no server, no account.
final class PageReminders: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PageReminders()

    // Both are touched on the main thread only.
    private var hear: ((String) -> Void)?
    private var waiting: String?

    /// Called as the app starts, so a reminder that was touched to open the app is not missed.
    func start() { UNUserNotificationCenter.current().delegate = self }

    /// The page is drawn and can be told which tab to open. A reminder touched before that is told now.
    @MainActor func listen(_ hear: @escaping (String) -> Void) {
        self.hear = hear
        if let tab = waiting { waiting = nil; hear(tab) }
    }

    /// A widget was touched: the app opens on its tab, by the same path a touched reminder takes.
    @MainActor func open(_ tab: String) {
        if let hear { hear(tab) } else { waiting = tab }
    }

    /// "on": the phone lets reminders through. "off": refused, at the question or later in Settings.
    /// "ask": the person has not been asked yet.
    func state() async -> String {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: return "on"
        case .notDetermined: return "ask"
        default: return "off"
        }
    }

    /// The phone's own question. iOS shows it once; after that this only answers with what was decided.
    func ask() async -> String {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
        return await state()
    }

    /// Replaces what the phone holds with the page's list: `[{ id, at (milliseconds), title, body, go }]`.
    /// Answers `{ state, count }`: how many the phone took.
    func set(_ list: [[String: Any]]) async -> [String: Any] {
        let now = await state()
        guard now == "on" else { return ["state": now, "count": 0] }
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        var count = 0
        for item in list.prefix(60) { // the phone holds 64 at most
            guard let id = item["id"] as? String, let at = item["at"] as? Double, let title = item["title"] as? String else { continue }
            // a moment, not a date on a calendar: the phone may be set to the Hijri calendar, and a moment is the same on all of them
            let wait = at / 1000 - Date().timeIntervalSince1970
            guard wait > 1 else { continue }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = (item["body"] as? String) ?? ""
            content.sound = .default
            if let go = item["go"] as? String { content.userInfo = ["go": go] }
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
            if (try? await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))) != nil { count += 1 }
        }
        return ["state": now, "count": count]
    }

    // MARK: what the phone tells the app

    /// A reminder that comes due while the app is open is shown too. The end of a focus session is not: the
    /// screen itself says that one.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler(notification.request.identifier == "focus" ? [] : [.banner, .list, .sound])
    }

    /// A reminder was touched: the app opens on its tab (the gym's on the workout, a task's on the calendar).
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let tab = response.notification.request.content.userInfo["go"] as? String
        DispatchQueue.main.async {
            if let tab {
                if let hear = self.hear { hear(tab) } else { self.waiting = tab }
            }
            completionHandler()
        }
    }
}
