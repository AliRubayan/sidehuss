import Foundation
import UserNotifications
import WidgetKit

/// The reminders the screens ask for, as the phone's own local notifications.
///
/// The page plans them (`app/proto.js` section 8, `phonePlan` in `app/reminders.js`): it knows the prayer times,
/// the gym days, the tasks, a running focus session, and what it asks about by itself (`app/ask.js`). Each time
/// that plan changes it hands over the whole list for the week ahead, and the phone replaces what it held. The
/// phone only rings: no server, no account.
///
/// A question («تغدّيت؟», «تمرّنت اليوم؟», «صرفت شي اليوم؟») and a task's reminder carry buttons, two at most. A
/// button's answer is kept here (`Answers`) without the app being opened, the widgets stop asking that question,
/// and the page takes the answers the next time it is on the screen. Nothing of it leaves the phone.
final class PageReminders: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PageReminders()

    /// «بعد ساعة» on a task's reminder: the second ring carries the first one's name with this after it.
    private static let again = "#later"
    private static func base(_ id: String) -> String { id.hasSuffix(again) ? String(id.dropLast(again.count)) : id }

    // All three are touched on the main thread only.
    private var hear: ((String, String?) -> Void)?
    private var waiting: (tab: String, ask: String?)?
    private var hearAnswers: (() -> Void)?

    /// Called as the app starts (also when the phone starts it unseen, for a button pressed on a notification), so
    /// a reminder that was touched to open the app is not missed and the buttons are known.
    func start() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.setNotificationCategories(Self.categories)
    }

    /// The buttons, under the name the page gives a reminder (`cat`, in `app/reminders.js`). Their words are the
    /// summary card's own (`TWO` in `app/ask.js`), and `dev/ui/ask.cjs` holds the two files to the same words.
    /// None of them opens the app: «اكتب وش أكلت» and «اكتب المبلغ» take a line typed on the notification itself.
    private static var categories: Set<UNNotificationCategory> {
        func button(_ id: String, _ title: String) -> UNNotificationAction {
            UNNotificationAction(identifier: id, title: title, options: [])
        }
        func line(_ id: String, _ title: String, hint: String) -> UNNotificationAction {
            UNTextInputNotificationAction(identifier: id, title: title, options: [], textInputButtonTitle: "سجّل", textInputPlaceholder: hint)
        }
        func category(_ id: String, _ actions: [UNNotificationAction]) -> UNNotificationCategory {
            UNNotificationCategory(identifier: id, actions: actions, intentIdentifiers: [], options: [])
        }
        let write = line("write", "اكتب وش أكلت", hint: "مثل: كبسة دجاج ولبن")
        return [
            category("dabbir.meal.same", [button("same", "نفس المعتاد"), write]),
            category("dabbir.meal", [write]),
            category("dabbir.gym", [button("trained", "تمرّنت"), button("rest", "اليوم راحة")]),
            category("dabbir.money", [button("none", "ما صرفت"), line("amount", "اكتب المبلغ", hint: "مثل: 45 قهوة")]),
            category("dabbir.task", [button("done", "خلّصتها"), button("later", "بعد ساعة")]),
        ]
    }

    /// The page is drawn and can be told which tab to open (and, for a question's reminder, which question), and
    /// that answers are waiting for it. A reminder touched before that is told now.
    @MainActor func listen(_ hear: @escaping (String, String?) -> Void, answers: @escaping () -> Void) {
        self.hear = hear
        self.hearAnswers = answers
        if let was = waiting { waiting = nil; hear(was.tab, was.ask) }
    }

    /// A widget was touched: the app opens on its tab, by the same path a touched reminder takes.
    @MainActor func open(_ tab: String) {
        if let hear { hear(tab, nil) } else { waiting = (tab, nil) }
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

    /// Replaces what the phone holds with the page's list: `[{ id, at (milliseconds), title, body, go, cat, ask }]`.
    /// `cat` names the buttons, `ask` is what an answer is about (strings only; it comes back with the answer).
    /// `open`: the reminders with buttons that are still unanswered. Answers `{ state, count }`: how many the phone took.
    func set(_ list: [[String: Any]], open: [String]) async -> [String: Any] {
        let now = await state()
        guard now == "on" else { return ["state": now, "count": 0] }
        let center = UNUserNotificationCenter.current()
        // «بعد ساعة», pressed since the page last took the answers: the page's list does not know of that second
        // ring yet, so it stays the phone's own until the page has the answer
        let held = Set(Answers.all().filter { ($0["a"] as? String) == "later" }.compactMap { ($0["id"] as? String).map { $0 + Self.again } })
        if held.isEmpty {
            center.removeAllPendingNotificationRequests()
        } else {
            let pending = await center.pendingNotificationRequests().map(\.identifier)
            center.removePendingNotificationRequests(withIdentifiers: pending.filter { !held.contains($0) })
        }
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
            if let cat = item["cat"] as? String { content.categoryIdentifier = cat }
            var info: [String: Any] = [:]
            if let go = item["go"] as? String { info["go"] = go }
            if let ask = item["ask"] as? [String: Any] { info["ask"] = ask.compactMapValues { $0 as? String } }
            content.userInfo = info
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
            if (try? await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))) != nil { count += 1 }
        }
        // A reminder with buttons that is no longer unanswered (it was answered in the app, or its day is over)
        // leaves the phone's list of delivered notifications: nothing asks about what is already known.
        let unanswered = Set(open)
        let stale = await center.deliveredNotifications().map(\.request)
            .filter { $0.content.categoryIdentifier.hasPrefix("dabbir.") && !unanswered.contains(Self.base($0.identifier)) }
            .map(\.identifier)
        if !stale.isEmpty { center.removeDeliveredNotifications(withIdentifiers: stale) }
        return ["state": now, "count": count]
    }

    // MARK: what the phone tells the app

    /// A reminder that comes due while the app is open is shown too. The end of a focus session is not: the
    /// screen itself says that one.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler(notification.request.identifier == "focus" ? [] : [.banner, .list, .sound])
    }

    /// A reminder was touched: the app opens on its tab (the gym's on the workout, a task's on the calendar, a
    /// question's on the summary with that question in front). One of its buttons was pressed: the answer is kept
    /// and the app stays closed.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let request = response.notification.request
        let info = request.content.userInfo
        let tab = info["go"] as? String
        let ask = info["ask"] as? [String: String]
        let pressed = response.actionIdentifier
        if pressed == UNNotificationDefaultActionIdentifier {
            DispatchQueue.main.async {
                if let tab {
                    if let hear = self.hear { hear(tab, ask?["q"]) } else { self.waiting = (tab, ask?["q"]) }
                }
                completionHandler()
            }
            return
        }
        guard pressed != UNNotificationDismissActionIdentifier else { completionHandler(); return }
        var answer: [String: Any] = ["key": UUID().uuidString, "id": Self.base(request.identifier), "a": pressed,
                                     "at": (Date().timeIntervalSince1970 * 1000).rounded()]
        if let ask { answer["ask"] = ask }
        if let typed = (response as? UNTextInputNotificationResponse)?.userText { answer["text"] = String(typed.prefix(300)) }
        Answers.add(answer)
        let done = {
            DispatchQueue.main.async { self.hearAnswers?(); completionHandler() }
        }
        if pressed == "later" {
            // the same reminder, once more, in an hour
            let content = (request.content.mutableCopy() as? UNMutableNotificationContent) ?? UNMutableNotificationContent()
            if let words = ask?["again"], !words.isEmpty { content.body = words }
            let next = UNNotificationRequest(identifier: Self.base(request.identifier) + Self.again, content: content,
                                             trigger: UNTimeIntervalNotificationTrigger(timeInterval: 3600, repeats: false))
            center.add(next) { _ in done() }
            return
        }
        // the widgets stop asking it at once; the page works the day out again the next time it is open
        if let keys = ask?["ks"], WidgetStore.close(keys.split(separator: ",").map(String.init), trained: pressed == "trained") {
            WidgetCenter.shared.reloadAllTimelines()
        }
        done()
    }
}

/// What was pressed or typed on a notification, until the page has it: `{ key, id, a, at, ask, text }`. Kept in
/// the app's own settings on the phone. It is the person's own answer about their own day, and it goes nowhere
/// else: the page takes it (`remindAnswers`), writes it into the day, and says so (`remindAnswered`).
enum Answers {
    private static let name = "dabbirAnswers"

    static func all() -> [[String: Any]] {
        (UserDefaults.standard.array(forKey: name) as? [[String: Any]]) ?? []
    }

    static func add(_ one: [String: Any]) {
        UserDefaults.standard.set(Array((all() + [one]).suffix(40)), forKey: name)
    }

    /// The page has these. "*": all of them (no person is set up on this phone, so they are nobody's).
    static func forget(_ keys: [String]) {
        if keys.contains("*") { UserDefaults.standard.removeObject(forKey: name); return }
        let gone = Set(keys)
        UserDefaults.standard.set(all().filter { !gone.contains(($0["key"] as? String) ?? "") }, forKey: name)
    }
}
