import SafariServices
import SwiftUI
import UIKit
import UserNotifications
import WebKit
import WidgetKit

/// The app's screens are the approved prototype: the files in `Web/` (built by `app/build.py`, the same files the
/// artifact shows), drawn full screen. The phone gives them what a page can't have by itself: the live server for
/// AI calls, dictation on the device, haptics, the Settings page, a screen that stays on during a focus session,
/// a second copy of what the person logged (`Kept`), and reminders that ring when the app is closed (`PageReminders`).
struct WebAppView: UIViewRepresentable {
    func makeCoordinator() -> WebBridge { WebBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let bridge = context.coordinator
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebFiles(), forURLScheme: WebFiles.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "dabbir")
        #if DEBUG
        // test builds only: the store's photographs are taken with the page's clock at a moment of the walk's choosing (first, so every later script reads that clock)
        if let clock = WebBridge.clock { config.userContentController.addUserScript(WKUserScript(source: clock, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        #endif
        // what the screens must know before their first line runs: whose data this is, and the app's version
        config.userContentController.addUserScript(WKUserScript(source: WebBridge.facts, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // a person's own data: the page's storage is filled from the phone's copy if that is the later one (Kept.swift)
        if AppMode.real { config.userContentController.addUserScript(WKUserScript(source: Kept.script, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        config.websiteDataStore = .default() // what the person logged stays between launches
        config.allowsInlineMediaPlayback = true

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = WebBridge.background
        web.scrollView.backgroundColor = WebBridge.background
        web.underPageBackgroundColor = WebBridge.background
        web.tintColor = WebBridge.tint // the handles and the wash of a selection (the cursor's colour is in ds/polish.css)
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page keeps clear of the clock and the home bar itself
        web.scrollView.showsHorizontalScrollIndicator = false
        web.scrollView.alwaysBounceHorizontal = false
        web.allowsBackForwardNavigationGestures = false
        web.allowsLinkPreview = false
        web.navigationDelegate = bridge
        web.uiDelegate = bridge
        web.alpha = 0 // shown once the first screen is drawn, so there is no flash while it loads
        #if DEBUG
        web.isInspectable = true
        #endif
        bridge.web = web
        _ = UnderKeyboard(over: web)
        web.load(URLRequest(url: WebFiles.home))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// What the keyboard covers is plain. Since iOS 26 the keyboard and the bar above it are glass, and the page went
/// on under them: a saffron button read as a lit row of keys, and lines of the page stood beside the "done"
/// capsule. This is a piece of the app's own background laid over the page exactly where the keyboard is, rising
/// and leaving with it. The page cannot do this itself: once the phone has slid the page up for a field, WebKit
/// draws nothing pinned below the page's own frame, which is where the keyboard then is.
///
/// It follows any keyboard docked over the page, whoever it belongs to (under a sheet shown over the app the
/// piece is simply not seen), and not one that floats or is undocked (an iPad), nor the strip a hardware
/// keyboard leaves. It goes by the keyboard's own notices, which every system sends, not by
/// `keyboardLayoutGuide`, which on iOS 17 can stay where a keyboard was after a sheet closes.
///
/// The bar over the keys (the "done" capsule and the arrows) is the page's view's own, and the keyboard's notice
/// usually counts it in. Not always: on iOS 27 the notice has been seen to leave the bar out a third of a second
/// after the keyboard came up, with the bar still drawn where it was (twenty-third pass: the keyboard's top went
/// from 478 to 546 points, and the page showed through the bar's glass again). So the bar is asked where it is,
/// and if it sits on top of the frame the keyboard gave, the piece starts at the bar's top. The touch tests make
/// that notice happen on purpose (`sayBarLeftOut`, test builds only).
final class UnderKeyboard: UIView {
    private weak var web: WKWebView?
    /// The keyboard's frame in its last notice, on the screen: looked at once more a moment after it stops.
    private var lastEnd: CGRect?
    /// How many notices have come: the second look is not taken if the keyboard has said something new by then.
    private var heard = 0

    init(over web: WKWebView) {
        self.web = web
        super.init(frame: .zero)
        backgroundColor = WebBridge.background
        isUserInteractionEnabled = false
        isHidden = true
        accessibilityIdentifier = "underKeyboard" // for the touch tests, which measure it against the keyboard
        web.addSubview(self) // the page's view keeps it
        let notices = NotificationCenter.default
        notices.addObserver(self, selector: #selector(keysMoving(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        notices.addObserver(self, selector: #selector(keysSettled(_:)), name: UIResponder.keyboardDidChangeFrameNotification, object: nil)
        notices.addObserver(self, selector: #selector(keysLeft), name: UIResponder.keyboardDidHideNotification, object: nil)
    }

    required init?(coder: NSCoder) { return nil }

    /// The keyboard is about to move: to where, how fast and along which curve is in the notice.
    @objc private func keysMoving(_ notice: Notification) { follow(notice, moving: true) }

    /// The keyboard has stopped: the piece is put where the keyboard is, in case it was not carried there. The
    /// bar over the keys can take its place a moment later still, so the piece is placed once more after that.
    @objc private func keysSettled(_ notice: Notification) {
        follow(notice, moving: false)
        let then = heard
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            guard let self, self.heard == then, let end = self.lastEnd, !self.isHidden else { return }
            self.place(end, moving: false, info: nil, word: "r")
        }
    }

    /// The keyboard has gone, whoever sent it away.
    @objc private func keysLeft() {
        heard += 1
        isHidden = true
        lastEnd = nil
        note("gone")
        if let web { frame = CGRect(x: 0, y: web.bounds.maxY, width: web.bounds.width, height: 0) }
    }

    private func follow(_ notice: Notification, moving: Bool) {
        guard let info = notice.userInfo, let end = (info[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue else { return }
        heard += 1
        lastEnd = end
        #if DEBUG
        lastNotice = notice
        #endif
        place(end, moving: moving, info: info, word: moving ? "w" : "d")
    }

    private func place(_ end: CGRect, moving: Bool, info: [AnyHashable: Any]?, word: String) {
        guard let web, let window = web.window else { return }
        // the notice speaks in the screen's coordinates
        let screen = window.windowScene?.screen.coordinateSpace
        let keys: CGRect
        if let screen { keys = web.convert(end, from: screen) } else { keys = web.convert(end, from: nil) }
        let page = web.bounds
        let part = page.intersection(keys)
        // docked: a keyboard with keys (the strip a hardware keyboard leaves is not one) that lies across the
        // page and ends at its bottom edge. What is plain then is the page's whole width, down to its end.
        let tall = !part.isNull && part.height > 100
        let across = part.width >= page.width * 0.8
        let docked = tall && across && part.maxY >= page.maxY - 40
        let bottom = CGRect(x: 0, y: page.maxY, width: page.width, height: 0)
        var top = part.minY
        var words = word + (docked ? "\(Int(part.minY))" : "-")
        // The bar over the keys is left out of the keyboard's frame if it sits exactly on the frame's top edge:
        // the piece then starts at the bar's top. (A bar the frame counts in lies inside the frame. And while a
        // keyboard is on its way to a shorter one, letters to a number pad, the new frame cuts through the bar's
        // old place: that bar goes down with its keyboard, and the piece with them.)
        if docked, let bar = barOverKeys(in: web, screen: screen) {
            words += "|bar\(Int(bar.minY))-\(Int(bar.maxY))"
            if abs(bar.maxY - top) <= 4 && bar.height < 120 { top = bar.minY; words += "^" }
        }
        note(words)
        let to = docked ? CGRect(x: 0, y: top, width: page.width, height: page.maxY - top) : bottom
        if docked && isHidden {
            web.bringSubviewToFront(self) // over anything the page's view has added since
            frame = bottom
            isHidden = false
        }
        guard !isHidden else { return }
        guard moving, let info else {
            frame = to
            if !docked { isHidden = true }
            return
        }
        let seconds = (info[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0.25
        let curve = (info[UIResponder.keyboardAnimationCurveUserInfoKey] as? NSNumber)?.uintValue ?? 7
        let options: UIView.AnimationOptions = [UIView.AnimationOptions(rawValue: curve << 16), .beginFromCurrentState]
        UIView.animate(withDuration: seconds, delay: 0, options: options, animations: { self.frame = to }, completion: { done in
            // (a move that was cut short by the next one leaves the piece to that one)
            if done && self.frame.height < 1 { self.isHidden = true }
        })
    }

    /// Where the bar over the keys is, in the page's view's own measures, if it is on screen: the accessory view
    /// the page's view answers with (WebKit hands out there the bar it shows for a field), or that of whoever
    /// inside the page's view holds the keyboard. Nil when there is none (a hardware keyboard, a picker).
    private func barOverKeys(in web: WKWebView, screen: UICoordinateSpace?) -> CGRect? {
        let shown = { (v: UIView?) -> UIView? in
            guard let v, v.window != nil, !v.isHidden, v.alpha > 0.01, v.bounds.height > 1 else { return nil }
            return v
        }
        guard let bar = shown(web.inputAccessoryView) ?? shown(Self.holder(in: web)?.inputAccessoryView) else { return nil }
        if let screen { return web.convert(bar.convert(bar.bounds, to: screen), from: screen) }
        return web.convert(bar.bounds, from: bar)
    }

    /// Whoever holds the keyboard, among a view and what is in it.
    private static func holder(in view: UIView) -> UIView? {
        if view.isFirstResponder { return view }
        for inner in view.subviews { if let found = holder(in: inner) { return found } }
        return nil
    }

    #if DEBUG
    /// What the keyboard said and where the bar was, the last ten times, as the piece's accessibility value: the
    /// touch tests print it beside each keyboard photo, so a pass shows in which order a system sent its notices
    /// ("w478" about to move to a top of 478, "d478" stopped there, "r" looked at again, "|bar478-546" where the
    /// bar was, "^" the piece was raised to the bar's top, "-" no docked keyboard, "gone").
    private var said: [String] = []
    private func note(_ what: String) {
        said.append(what)
        if said.count > 10 { said.removeFirst(said.count - 10) }
        accessibilityValue = said.joined(separator: " ")
    }

    /// The keyboard's last notice whole: who sent it, how fast, which curve, and what the system adds for itself.
    private var lastNotice: Notification?

    /// For the touch tests: the keyboard's notice once more, as iOS 27 has been seen to send it, with the bar over
    /// the keys left out of the keyboard's frame. Everyone who listens to the keyboard hears it, the page's view
    /// included, as they hear the real one. Answers with what was said, or why nothing was.
    func sayBarLeftOut() -> String {
        guard let web, let window = web.window, let end = lastEnd, let last = lastNotice, let heardInfo = last.userInfo, !isHidden else { return "nothing said: no keyboard is up over the page" }
        let screen = window.windowScene?.screen.coordinateSpace
        guard let bar = barOverKeys(in: web, screen: screen) else { return "nothing said: no bar over the keys was found" }
        let onScreen: CGRect // the notice speaks in the screen's coordinates
        if let screen { onScreen = web.convert(bar, to: screen) } else { onScreen = web.convert(bar, to: nil) }
        guard onScreen.maxY > end.minY + 1, onScreen.maxY < end.maxY - 100 else {
            return "nothing said: the bar (\(Int(onScreen.minY)) to \(Int(onScreen.maxY))) is not the top of the keyboard's frame (\(Int(end.minY)) to \(Int(end.maxY)))"
        }
        let without = CGRect(x: end.minX, y: onScreen.maxY, width: end.width, height: end.maxY - onScreen.maxY)
        var changed = heardInfo
        changed[UIResponder.keyboardFrameBeginUserInfoKey] = NSValue(cgRect: end)
        changed[UIResponder.keyboardFrameEndUserInfoKey] = NSValue(cgRect: without)
        // (said as the last real one was, by the same sender, with only the frame changed)
        let about = Notification(name: UIResponder.keyboardWillChangeFrameNotification, object: last.object, userInfo: changed)
        let stopped = Notification(name: UIResponder.keyboardDidChangeFrameNotification, object: last.object, userInfo: changed)
        NotificationCenter.default.post(about)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NotificationCenter.default.post(stopped) }
        return "said: the keyboard from \(Int(without.minY)), where it was from \(Int(end.minY)); the bar is from \(Int(onScreen.minY)) to \(Int(onScreen.maxY))"
    }
    #else
    private func note(_ what: String) {}
    #endif
}

/// Serves the bundled screens at `dabbir://app/…`. A real origin (not `file://`) keeps the page's storage in one
/// place and lets it load its own scripts, fonts and the PDF reader's worker.
final class WebFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "dabbir"
    static let home = URL(string: "dabbir://app/index.html")!

    private let root = (Bundle.main.resourceURL ?? Bundle.main.bundleURL).appendingPathComponent("Web", isDirectory: true).standardizedFileURL
    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "json": "application/json", "png": "image/png", "svg": "image/svg+xml", "woff2": "font/woff2",
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { task.didFailWithError(URLError(.badURL)); return }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        // nothing outside the Web folder
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            answer(task, url: url, status: 404, type: "text/plain", data: Data())
            return
        }
        answer(task, url: url, status: 200, type: Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream", data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func answer(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.badServerResponse)); return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }
}

/// What the page asks the phone for. In the page: `window.webkit.messageHandlers.dabbir.postMessage({ op, … })`
/// returns a promise with the answer (see `app/shim.js`). The phone speaks to the page with `window.__native(event, data)`.
@MainActor
final class WebBridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    static let background = UIColor(red: 10 / 255, green: 10 / 255, blue: 10 / 255, alpha: 1)
    /// The app's saffron (`--primary` in the screens, `AccentColor` in the assets).
    static let tint = UIColor(red: 245 / 255, green: 165 / 255, blue: 36 / 255, alpha: 1)

    /// Set in the page before any of its scripts: `__REAL` (the person's own data, not the example data), `__VER`
    /// (this build's version, shown in the profile and sent with a note to us), `__SIGNIN` (Sign in with Apple
    /// is asked by the phone, not stood in for by the screens) and `__STORE` (so are Plus and Pro: the App Store
    /// sells them).
    static var facts: String {
        let version = AppMode.version.filter { $0.isNumber || $0 == "." }
        return "window.__REAL = \(AppMode.real); window.__VER = \"\(version)\"; window.__SIGNIN = \(AppMode.signIn); window.__STORE = \(AppMode.store);"
    }

    weak var web: WKWebView?
    private let speech: SpeechListener
    private let select = UISelectionFeedbackGenerator()
    private let notify = UINotificationFeedbackGenerator()
    #if DEBUG
    private var ranTestScript = false
    /// A scripted walk cannot answer the phone's own question about notifications, and the question would sit
    /// over every photo. So in a walk it is taken as answered "yes", and the list the page hands over is only
    /// written down (`{ op: "reminders" }` reads it back). A touch test that wants the real question and the
    /// phone's real list launches with `-dabbirNotify real`.
    fileprivate static let scriptedReminders = UserDefaults.standard.string(forKey: "dabbirEval") != nil && UserDefaults.standard.string(forKey: "dabbirNotify") != "real"
    fileprivate var givenReminders: [[String: Any]] = []
    fileprivate var askedReminders = 0
    /// The same for the Health app: a scripted walk cannot press the switches on the phone's own sheet, and a
    /// simulator's Health app is empty. In a walk the link is taken as allowed and answers with a made-up fortnight
    /// (`healthStandIn`). A touch test that wants the phone's real sheet launches with `-dabbirHealth real`.
    fileprivate static let scriptedHealth = UserDefaults.standard.string(forKey: "dabbirEval") != nil && UserDefaults.standard.string(forKey: "dabbirHealth") != "real"
    #endif

    override init() {
        speech = SpeechListener()
        super.init()
        speech.onText = { [weak self] text in self?.tell("voice", ["text": text]) }
        speech.onEnd = { [weak self] text in self?.tell("voiceEnd", ["text": text]) }
        NotificationCenter.default.addObserver(self, selector: #selector(leaving), name: UIApplication.willResignActiveNotification, object: nil)
    }

    /// The app is leaving the screen: a save the page was about to hand over (`app/keep.js`) is handed over now,
    /// and so is what the widgets show (`app/widget.js`), since this is when they are looked at.
    @objc private func leaving() {
        web?.evaluateJavaScript("window.__keepNow && window.__keepNow(); window.__widget && window.__widget.hand()", completionHandler: nil)
    }

    // MARK: the page asks

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        // our own page only: never a frame inside it, never another site
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == WebFiles.scheme,
              let m = message.body as? [String: Any], let op = m["op"] as? String else {
            replyHandler(nil, "refused"); return
        }
        switch op {
        case "api":
            Task { replyHandler(await self.api(m), nil) }
        case "voiceStart":
            Task { replyHandler(await self.voiceStart(), nil) }
        case "voiceStop":
            Task { replyHandler(await self.speech.stop(), nil) }
        case "haptic":
            haptic(m["kind"] as? String)
            replyHandler(nil, nil)
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            replyHandler(nil, nil)
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = (m["on"] as? Bool) == true
            replyHandler(nil, nil)
        case "remindState", "remindAsk", "remind", "remindAnswers", "remindAnswered":
            // reminders: the page plans them, the phone rings, and keeps what is answered on a notification
            // until the page has it (PageReminders, Answers)
            #if DEBUG
            if Self.scriptedReminders { replyHandler(scripted(op, m), nil); return }
            #endif
            let list = (m["list"] as? [[String: Any]]) ?? []
            let open = (m["open"] as? [String]) ?? []
            let keys = (m["keys"] as? [String]) ?? []
            Task {
                switch op {
                case "remindAsk": replyHandler(await PageReminders.shared.ask(), nil)
                case "remind": replyHandler(await PageReminders.shared.set(list, open: open), nil)
                case "remindAnswers": replyHandler(Answers.all(), nil)
                case "remindAnswered": Answers.forget(keys); replyHandler(nil, nil)
                default: replyHandler(await PageReminders.shared.state(), nil)
                }
            }
        case "healthState", "healthAsk", "healthRead", "healthOff":
            // the Health app: the phone reads steps, sleep and weight for the page to show, and nobody keeps them (HealthLink).
            // A person's own app only: the example data has its own numbers.
            guard AppMode.real else { replyHandler(["available": false, "on": false] as [String: Any], nil); return }
            #if DEBUG
            if Self.scriptedHealth { replyHandler(healthStandIn(op), nil); return }
            #endif
            let days = (m["days"] as? Int) ?? 120
            Task {
                switch op {
                case "healthAsk": replyHandler(await HealthLink.shared.ask(), nil)
                case "healthRead": replyHandler(await HealthLink.shared.read(days: days), nil)
                case "healthOff": replyHandler(await HealthLink.shared.off(), nil)
                default: replyHandler(await HealthLink.shared.state(), nil)
                }
            }
        case "signIn":
            // Sign in with Apple: the phone asks, and keeps the session (PhoneAccount)
            guard AppMode.signIn else { replyHandler(["ok": false, "code": "off"] as [String: Any], nil); return }
            Task { replyHandler(await PhoneAccount.shared.signIn(over: self.web?.window), nil) }
        case "account":
            replyHandler(["signedIn": PhoneAccount.shared.signedIn], nil)
        case "buy", "restore", "plan":
            // Plus and Pro: the App Store sells them, and the phone keeps what Apple answers (PhoneStore)
            guard AppMode.store else { replyHandler(["ok": false, "code": "off"] as [String: Any], nil); return }
            let wanted = (m["plan"] as? String) ?? ""
            Task {
                switch op {
                case "buy": replyHandler(await PhoneStore.shared.buy(wanted), nil)
                case "restore": replyHandler(await PhoneStore.shared.restore(), nil)
                default: replyHandler(await PhoneStore.shared.now(), nil)
                }
            }
        case "keep":
            // a save the page made (or a key it removed: text is null), for the phone's own copy
            if AppMode.real, let key = m["key"] as? String, let at = m["at"] as? Double {
                if let text = m["text"] as? String { Kept.keep(key: key, at: at, text: text) }
                else if m["text"] is NSNull { Kept.keep(key: key, at: at, text: nil) }
            }
            replyHandler(nil, nil)
        case "widget":
            // what the widgets show, as the page worked it out (app/widget.js): kept where the widgets read it, and
            // they are drawn again only when it says something new
            if let snap = m["snap"], JSONSerialization.isValidJSONObject(snap),
               let json = try? JSONSerialization.data(withJSONObject: snap, options: [.sortedKeys]), WidgetStore.write(json) {
                WidgetCenter.shared.reloadAllTimelines()
            }
            replyHandler(nil, nil)
        default:
            #if DEBUG
            if testOp(op, m, replyHandler) { return }
            #endif
            replyHandler(nil, "unknown")
        }
    }

    /// The only calls that leave the phone: a note's text to be sorted (note, ai/parse, ai/food), shop names for
    /// the money tab (merchants), a question to the helper, the weekly coach, and a note the person writes to us
    /// from their profile (feedback). Photos and statements never do. A person who is signed in can also have
    /// their account deleted (DELETE account); that call carries a one-time code from Apple, so the server can tell
    /// Apple to forget the sign-in. A note from a person on Plus or Pro carries Apple's signed record of the
    /// purchase (`sub`), so the server counts it against the right plan.
    private static let serverPaths: Set<String> = ["note", "merchants", "ai/parse", "ai/food", "ai/chat", "ai/coach", "feedback"]

    private func api(_ m: [String: Any]) async -> [String: Any] {
        let method = ((m["method"] as? String) ?? "GET").uppercased()
        guard let path = m["path"] as? String else { return ["status": 404, "body": #"{"error":"مو متوفر"}"#] }
        let deleting = AppMode.signIn && path == "account" && method == "DELETE"
        guard deleting || Self.serverPaths.contains(path) else {
            return ["status": 404, "body": #"{"error":"مو متوفر"}"#]
        }
        var request = URLRequest(url: API.base.appending(path: path))
        let post = method == "POST"
        request.httpMethod = deleting ? "DELETE" : post ? "POST" : "GET"
        request.timeoutInterval = 45
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        if AppMode.demo { request.setValue(DemoInstall.id, forHTTPHeaderField: "x-dabbir-demo") }
        // who is asking: the session the phone was given at sign-in. The page never sees it.
        let session = PhoneAccount.shared.session
        if let session { request.setValue("Bearer \(session)", forHTTPHeaderField: "authorization") }
        // Deleting the account: Apple is asked once more, for a one-time code. With it the server tells Apple to
        // forget this sign-in (PhoneAccount.codeForDeleting). Without one the account is deleted all the same.
        if deleting, session != nil, let code = await PhoneAccount.shared.codeForDeleting(over: web?.window) {
            request.setValue(code, forHTTPHeaderField: "x-apple-code")
        }
        if post, var body = m["body"] as? String {
            if path == "note", AppMode.store, let proof = await PhoneStore.shared.proof() { body = Self.adding(sub: proof, to: body) }
            request.httpBody = Data(body.utf8)
        }
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 502
            // the server no longer knows this session, or the account is gone: the phone is signed out
            if let session, status == 401 || (deleting && status == 200) { PhoneAccount.shared.forget(session) }
            return ["status": status, "body": String(decoding: data, as: UTF8.self)]
        } catch {
            #if DEBUG
            // test builds only, for the simulator check's log: why the phone could not reach the server
            let e = error as NSError
            let out = ["error": "ما فيه نت. جرّب بعد شوي", "why": "\(e.domain) \(e.code): \(e.localizedDescription)"]
            #else
            let out = ["error": "ما فيه نت. جرّب بعد شوي"]
            #endif
            let body = (try? JSONSerialization.data(withJSONObject: out)).map { String(decoding: $0, as: UTF8.self) }
            return ["status": 503, "body": body ?? #"{"error":"ما فيه نت. جرّب بعد شوي"}"#]
        }
    }

    /// The note's own JSON with the signed purchase added. A body that is not a JSON object goes as it came.
    private static func adding(sub proof: String, to body: String) -> String {
        guard var json = (try? JSONSerialization.jsonObject(with: Data(body.utf8))) as? [String: Any] else { return body }
        json["sub"] = proof
        guard let data = try? JSONSerialization.data(withJSONObject: json) else { return body }
        return String(decoding: data, as: UTF8.self)
    }

    private func voiceStart() async -> String {
        await speech.start()
        switch speech.state {
        case .listening: return "listening"
        case .denied: return "denied"
        default: return "unavailable"
        }
    }

    private func haptic(_ kind: String?) {
        switch kind {
        case "ok": notify.notificationOccurred(.success)
        case "warn": notify.notificationOccurred(.warning)
        default: select.selectionChanged()
        }
    }

    /// `window.__native(event, data)` in the page
    private func tell(_ event: String, _ data: [String: Any]) {
        guard let json = try? JSONSerialization.data(withJSONObject: data), let text = String(data: json, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.__native && window.__native('\(event)', \(text))", completionHandler: nil)
    }

    // MARK: where the page may go

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.scheme == WebFiles.scheme || url.scheme == "about" { decisionHandler(.allow); return }
        // anything else is another site or another app: it opens outside, and the app's screens stay where they are
        decisionHandler(.cancel)
        openOutside(url)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url { openOutside(url) }
        return nil
    }

    private func openOutside(_ url: URL) {
        switch url.scheme {
        case "http", "https":
            var top = web?.window?.rootViewController
            while let presented = top?.presentedViewController { top = presented }
            top?.present(SFSafariViewController(url: url), animated: true)
        case "mailto", "tel", "sms":
            UIApplication.shared.open(url)
        default:
            break
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        UIView.animate(withDuration: 0.2) { webView.alpha = 1 }
        // a reminder that was touched opens the app on its tab, once the page is there to be told
        // (a question's reminder also says which question, and the summary shows that one first), and it is told
        // when a notification's button was pressed while it was open
        PageReminders.shared.listen({ [weak self] tab, ask in self?.tell("go", ask.map { ["to": tab, "ask": $0] as [String: Any] } ?? ["to": tab]) },
                                    answers: { [weak self] in self?.tell("answers", [:]) })
        // and when Apple says the plan changed (a renewal, an upgrade, the end of a subscription), so is the page
        if AppMode.store { PhoneStore.shared.listen { [weak self] plan in self?.tell("plan", plan) } }
        #if DEBUG
        runTestScript(in: webView)
        #endif
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { webView.alpha = 1 }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { webView.alpha = 1 }

    /// iOS can stop the page's process when memory is short: bring the screens back instead of leaving a blank view.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView.url == nil { webView.load(URLRequest(url: WebFiles.home)) } else { webView.reload() }
    }

    /// Focus mode watches whether the phone is face down. Our own page may read motion without a second prompt.
    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == WebFiles.scheme && frame.isMainFrame ? .grant : .deny)
    }
}

#if DEBUG
/// Test builds only (compiled out of Release). CI drives the screens with a script and photographs them:
/// `xcrun simctl launch booted com.dabbir.app -dabbirEval <base64 of JavaScript>`. The script runs once the first
/// screen is drawn. From it, `postMessage({ op: "shot", name })` writes `Documents/shots/<name>.want` and answers
/// when CI has taken the screenshot and removed that file; `{ op: "write", name, text }` leaves a text file there;
/// `{ op: "phone" }` answers with the calendar and digits the phone's own pickers will use (`PhoneFormat.report`);
/// `{ op: "barLeftOut" }` sends the keyboard's notice once more with the bar over the keys left out (`UnderKeyboard`).
/// With `-dabbirReal YES` the same build opens as a person's own app instead of on the example data (`AppMode.real`).
/// With `-dabbirNow <moment>` the page's clock starts at that moment (`clock`).
extension WebBridge {
    private static var shots: URL {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("shots", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// `-dabbirNow 2026-11-29T09:41:00+03:00`: the page believes it is opened at that moment, and its clock runs on
    /// from there (the same stand-in as `now` in dev/ui/lib.cjs). The App Store's photographs are taken this way, so
    /// what the screens say about the time of day agrees with the status bar's 9:41 whenever the walk happens to run.
    static var clock: String? {
        guard let said = UserDefaults.standard.string(forKey: "dabbirNow"), let at = ISO8601DateFormatter().date(from: said) else { return nil }
        let ms = Int64((at.timeIntervalSince1970 * 1000).rounded())
        return "(() => { const Real = Date, off = \(ms) - Real.now(); window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }; })();"
    }

    fileprivate func runTestScript(in webView: WKWebView) {
        guard let encoded = UserDefaults.standard.string(forKey: "dabbirEval"),
              let data = Data(base64Encoded: encoded), let script = String(data: data, encoding: .utf8) else { return }
        // once: a walk must not start over if the page reloads. A script that only sets a screen up says so in its
        // first line and is run again after a reload, or the screen it set up would be gone.
        guard !ranTestScript || script.hasPrefix("// every load") else { return }
        ranTestScript = true
        webView.evaluateJavaScript("(async () => {\n\(script)\n})().catch(e => window.webkit.messageHandlers.dabbir.postMessage({ op: 'write', name: 'error', text: String(e && e.stack || e) }))", completionHandler: nil)
    }

    /// The stand-in for the phone's reminders in a scripted walk. What was decided is remembered between launches,
    /// as the phone remembers the real answer.
    fileprivate func scripted(_ op: String, _ m: [String: Any]) -> Any {
        let key = "dabbirRemindStandIn"
        var state = UserDefaults.standard.string(forKey: key) ?? "ask"
        switch op {
        case "remindAsk":
            if state == "ask" { askedReminders += 1; state = "on"; UserDefaults.standard.set(state, forKey: key) }
            return state
        case "remind":
            guard state == "on" else { return ["state": state, "count": 0] as [String: Any] }
            givenReminders = (m["list"] as? [[String: Any]]) ?? []
            return ["state": state, "count": givenReminders.count] as [String: Any]
        case "remindAnswers":
            return [[String: Any]]() // a walk presses no notification
        case "remindAnswered":
            return NSNull()
        default:
            return state
        }
    }

    /// The stand-in for the Health app in a scripted walk: off until the page asks, then a made-up fortnight that
    /// ends today. Steps every day, a night's sleep every day, a weight every third day.
    fileprivate func healthStandIn(_ op: String) -> [String: Any] {
        let key = "dabbirHealthStandIn"
        if op == "healthAsk" { UserDefaults.standard.set(true, forKey: key) }
        if op == "healthOff" { UserDefaults.standard.set(false, forKey: key) }
        let on = UserDefaults.standard.bool(forKey: key)
        guard op == "healthRead" else { return ["available": true, "on": on] }
        guard on else { return ["on": false, "days": [String: Any]()] }
        let cal: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = .current; return c }()
        let today = cal.startOfDay(for: Date())
        let steps = [6214, 9130, 7422, 10388, 5210, 8040, 11020, 4630, 8815, 7240, 9566, 6102, 12044, 7890]
        let sleep = [7.2, 6.5, 7.8, 6.9, 8.1, 7.4, 6.2, 7.0, 7.6, 6.8, 8.0, 7.3, 6.6, 7.9]
        var days: [String: [String: Any]] = [:]
        for back in 0..<steps.count {
            guard let day = cal.date(byAdding: .day, value: -back, to: today) else { continue }
            var one: [String: Any] = ["steps": steps[back], "sleep": sleep[back]]
            if back % 3 == 0 { one["weight"] = ((81.4 + Double(back) * 0.1) * 10).rounded() / 10 }
            days[HealthReads.key(day, cal)] = one
        }
        return ["on": true, "days": days]
    }

    fileprivate func testOp(_ op: String, _ m: [String: Any], _ reply: @escaping (Any?, String?) -> Void) -> Bool {
        let name = ((m["name"] as? String) ?? "x").replacingOccurrences(of: "/", with: "-")
        switch op {
        case "reminders":
            // what the phone holds: in a walk, what the page handed over; otherwise the phone's own pending list
            if Self.scriptedReminders {
                let state = UserDefaults.standard.string(forKey: "dabbirRemindStandIn") ?? "ask"
                let ids = givenReminders.compactMap { $0["id"] as? String }
                reply(["real": false, "state": state, "asked": askedReminders, "count": ids.count, "ids": ids] as [String: Any], nil)
                return true
            }
            Task {
                let pending = await UNUserNotificationCenter.current().pendingNotificationRequests()
                let state = await PageReminders.shared.state()
                reply(["real": true, "state": state, "count": pending.count, "ids": pending.map(\.identifier).sorted(),
                       "buttons": pending.filter { !$0.content.categoryIdentifier.isEmpty }.count, "answers": Answers.all().count] as [String: Any], nil)
            }
            return true
        case "shot":
            let mark = Self.shots.appendingPathComponent(name + ".want")
            try? Data().write(to: mark)
            Task {
                // a minute at most: the first photo after a simulator starts can take a long while to arrive
                for _ in 0..<600 where FileManager.default.fileExists(atPath: mark.path) { try? await Task.sleep(for: .milliseconds(100)) }
                reply(!FileManager.default.fileExists(atPath: mark.path), nil)
            }
            return true
        case "write":
            try? Data(((m["text"] as? String) ?? "").utf8).write(to: Self.shots.appendingPathComponent(name + ".txt"))
            reply(nil, nil)
            return true
        case "phone":
            reply(PhoneFormat.report, nil)
            return true
        case "widgetFile":
            // what the widgets would read now: is there a folder shared with them on this build, and what the file in it says
            let held = WidgetStore.read(), at = Date()
            let look = held?.dayLook(at: at)
            let ready: Bool = held?.ready ?? false
            let day: String = held?.day ?? ""
            let prayers: Int = held?.prayers?.count ?? 0
            let lines: Int = held?.lines?.count ?? 0
            let next: String = held?.prayer(at: at).map { "\($0.name) \(WidgetDay.clock($0.at))" } ?? ""
            let title: String = look?.title ?? ""
            let percent: Int = look?.percent ?? -1
            let answer: [String: Any] = ["shared": WidgetStore.url != nil, "read": held != nil, "ready": ready, "day": day, "prayers": prayers,
                                         "lines": lines, "next": next, "now": title, "percent": percent]
            reply(answer, nil)
            return true
        case "barLeftOut":
            let under = web?.subviews.compactMap { $0 as? UnderKeyboard }.first
            reply(under?.sayBarLeftOut() ?? "nothing said: the plain piece under the keyboard is not there", nil)
            return true
        default:
            return false
        }
    }
}
#endif
