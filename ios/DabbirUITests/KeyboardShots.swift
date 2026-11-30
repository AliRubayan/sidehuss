import XCTest

/// Photographs the screens with the phone's keyboard and pickers open.
///
/// The scripted walk (dev/ui/sim.cjs) presses buttons from inside the page, and a page cannot open the keyboard
/// by itself: only a real touch does. So each test here brings a screen up through the same hook the walk uses
/// (`-dabbirEval`, test builds only), touches a field the way a finger would, types, and photographs the whole
/// screen. The page also writes down what it saw (how much of it the keyboard left, whether the field stayed
/// in view, what the field holds): `Documents/shots/kb-<name>.txt`, printed by `dev/ui/simcheck.py keyboard`.
///
/// Run by `.github/workflows/preview.yml` after the walk, on the data the walk left. Photos: `/tmp/dabbir-kb`.
/// Nothing here decides whether a build is uploaded: the photos are for a person to look at.
final class KeyboardShots: XCTestCase {
    private static let out = URL(fileURLWithPath: "/tmp/dabbir-kb", isDirectory: true)
    private var app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = true
        try FileManager.default.createDirectory(at: Self.out, withIntermediateDirectories: true)
    }

    // MARK: the screens

    /// The main action: a note typed on the first tab, then "done" on the keyboard.
    func test1Note() {
        let box = open("note", Self.toToday + "mark('#smartIn');")
        guard found(box, "note") else { return }
        photo("k10-note-before")
        box.tap(); keyboardUp(after: box); photo("k11-note-keyboard")
        app.typeText("واجب رياضيات بكرة 5م"); pause(0.8); photo("k12-note-typed")
        app.typeText("\n"); pause(2.2); photo("k13-note-done") // the keyboard goes and the review sheet comes up
    }

    /// The keyboard's size said once more without the bar over the keys (the "done" capsule and the arrows), as
    /// iOS 27 has been seen to say it a third of a second after the keyboard came up (twenty-third pass: the plain
    /// piece under the keyboard followed, and the page showed through the bar's glass). It came by chance, once in
    /// three passes, so here the app is asked to say it on purpose (`sayBarLeftOut` in WebAppView.swift), and the
    /// photo's own numbers show whether the piece still starts at the bar's top.
    func test1NoteBarLeftOut() {
        let script = Self.toToday + """
            const onTop = b => { const r = b.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false;
              const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === b || b.contains(e)); };
            let told = false;
            new MutationObserver(() => { if (told || !document.documentElement.classList.contains('keys')) return; told = true;
              // the keyboard is up: once it has stopped, the phone says its size again, without the bar
              setTimeout(async () => { let a; try { a = await post({ op: 'barLeftOut' }); } catch (e) { a = 'the phone did not answer: ' + (e && e.message || e); }
                note('bar left out, ' + a); await W(1200); note('bar left out +1s');
                const b = [...document.querySelectorAll('button')].find(onTop); if (b) b.setAttribute('aria-label', 'kbsaid'); }, 1500);
            }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
            mark('#smartIn');
            """
        let box = open("barout", script)
        guard found(box, "barout") else { return }
        box.tap(); keyboardUp(after: box)
        if !element("kbsaid").waitForExistence(timeout: 30) { print("KB: the page did not say within 30 seconds that the keyboard's size was said again") }
        pause(0.8); photo("k14-note-bar-left-out")
        app.typeText("ماء"); pause(0.8); photo("k15-note-bar-left-out-typed") // typing makes the keyboard speak for itself again
    }

    /// The helper is a conversation: its keyboard stays for the next question, and the answer has to show above it.
    func test2Helper() {
        let box = open("helper", Self.toToday + "openSanad(); await W(1000); mark('#sanadIn');")
        guard found(box, "helper") else { return }
        box.tap(); keyboardUp(after: box); photo("k21-helper-keyboard")
        app.typeText("كم باقي لي اليوم"); pause(0.8); photo("k22-helper-typed")
        app.typeText("\n"); pause(5); photo("k23-helper-answer") // the box is empty again, the answer shows above the keyboard
        // the helper's own send button: the same, and the keyboard stays
        app.typeText("سجل ماء"); pause(0.6)
        let send = app.webViews.buttons["إرسال"].firstMatch // the page's button, not the keyboard's key of the same name
        if send.exists { send.tap(); pause(3); photo("k24-helper-send-button") } else { tree("helper-send") }
    }

    /// A sheet with a title to type and the phone's own time wheels.
    func test3Event() {
        let title = open("event", Self.toToday + "location.hash = '#calendar'; await W(1000); C('#addEv'); await W(1000); mark('#evTitle'); mark('#evStart', 'kbnext');")
        guard found(title, "event") else { return }
        title.tap(); keyboardUp(after: title); photo("k31-event-keyboard")
        app.typeText("محاضرة الفيزياء"); pause(0.8); photo("k32-event-typed")
        app.typeText("\n"); pause(1.5); photo("k33-event-done") // the whole sheet again, the title kept
        let time = element("kbnext")
        guard time.waitForExistence(timeout: 5) else { tree("event-time"); return }
        time.tap(); pause(2); photo("k34-event-time-picker")
        // one wheel, then another: the picker has to stay open between them
        let wheels = app.pickerWheels
        if wheels.count > 0 {
            turn(wheels.element(boundBy: 0)); pause(0.6); photo("k35-event-time-first-wheel")
            if wheels.count > 1 { turn(wheels.element(boundBy: 1)); pause(0.6); photo("k36-event-time-second-wheel") }
        } else { tree("event-time-picker") }
        away(); pause(1.5); photo("k37-event-time-done")
    }

    /// The phone's own calendar, opened from the exam sheet.
    func test4ExamDate() {
        let date = open("exam", Self.toToday + "location.hash = '#calendar'; await W(1000); C('#examBtn'); await W(1000); mark('#exDate');")
        guard found(date, "exam") else { return }
        photo("k41-exam-before")
        date.tap(); pause(2); photo("k42-exam-date-picker")
        if app.datePickers.count == 0 { tree("exam-date-picker") }
        away(); pause(1.5); photo("k43-exam-date-done")
    }

    /// A number: the phone's number pad has no "done" key, only the bar above it.
    func test5Weight() {
        let box = open("weight", Self.toToday + "location.hash = '#workout'; await W(1500); mark(() => [...document.querySelectorAll('#wBody input[inputmode=decimal]')].find(i => i.getBoundingClientRect().height > 0));")
        guard found(box, "weight") else { return }
        photo("k50-weight-before")
        box.tap(); keyboardUp(after: box); photo("k51-weight-keyboard") // the whole number is picked: typing replaces it
        // the pad's own keys, as a finger presses them. The app's pad shows 1 2 3 (PhoneFormat); an Arabic pad's ٦٢٫٥ is read too.
        if !press(oneOf: ["6", "٦"]) || !press(oneOf: ["2", "٢"]) || !press(oneOf: [".", "٫", ","]) || !press(oneOf: ["5", "٥"]) {
            print("KB: number pad keys are \(app.keyboards.keys.allElementsBoundByIndex.map(\.label))")
            app.typeText("62.5")
        }
        pause(0.8); photo("k52-weight-typed")
        let done = app.toolbars.buttons.matching(NSPredicate(format: "label IN %@", ["Done", "تم"])).firstMatch
        if done.exists { done.tap() } else { tree("weight-bar"); away() }
        pause(1.5); photo("k53-weight-done")
    }

    /// A search field in a tall sheet, and a field at the very bottom of it.
    func test6Swap() {
        let search = open("swap", Self.toToday + "location.hash = '#workout'; await W(1500); C('.swapbtn'); await W(1000); mark('#swQ'); mark('#swNew', 'kbnext');")
        guard found(search, "swap") else { return }
        search.tap(); keyboardUp(after: search); photo("k61-swap-search-keyboard")
        app.typeText("سكوات"); pause(1); photo("k62-swap-search-typed")
        app.typeText("\n"); pause(1.5); photo("k63-swap-search-done")
        let new = element("kbnext")
        guard new.waitForExistence(timeout: 5) else { tree("swap-new"); return }
        new.tap(); keyboardUp(after: new); photo("k64-swap-new-keyboard")
    }

    /// What the page asks the phone itself to do: its share sheet (the backup file) and its clipboard (a copy
    /// button). Both need a real touch, so the scripted walk cannot press them.
    func test7Phone() {
        let backup = open("share", Self.toToday + """
            note('can share a file: ' + !!(navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] })) + ', clipboard: ' + !!navigator.clipboard);
            const sh = navigator.share && navigator.share.bind(navigator);
            if (sh) navigator.share = d => { note('share asked: ' + (d.files && d.files[0] ? d.files[0].name : 'text')); return sh(d).then(r => { note('share ended: done'); return r; }, e => { note('share ended: ' + (e && e.name)); throw e; }); };
            openProfile(); await W(1000); Q('#backup').scrollIntoView({ block: 'center' }); await W(500); mark('#backup');
            setInterval(() => { const b = Q('#backup .tx span'), w = b ? b.textContent : ''; if (w !== window.__rowWas) { window.__rowWas = w; note('row: ' + w); } }, 300);
            """)
        guard found(backup, "share") else { return }
        photo("k71-backup-before")
        // The phone's share sheet can take several seconds to come up the first time, and it is in the phone's
        // list of what is on screen before it is drawn: wait for it and for its own close button, then a moment more.
        backup.tap()
        let close = app.buttons.matching(NSPredicate(format: "label IN %@ OR identifier IN %@", ["Close", "إغلاق"], ["Close", "close"])).firstMatch
        let cameUp = app.otherElements["ActivityListView"].waitForExistence(timeout: 12)
        _ = close.waitForExistence(timeout: 6)
        pause(2.0); photo("k72-backup-share-sheet")
        if !cameUp { tree("share-sheet") }
        // closed without saving anything: the row must not say a copy was taken
        if close.exists { close.tap() } else { away() }
        pause(2.5); photo("k73-backup-closed")

        let copy = open("copy", Self.toToday + "openClaude(); await W(1000); Q('#sheetBody [data-copy]').scrollIntoView({ block: 'center' }); await W(500); mark('#sheetBody [data-copy]');")
        guard found(copy, "copy") else { return }
        copy.tap(); pause(1.2); photo("k75-copy-said") // "نسخنا الرابط" when the phone's clipboard took it
    }

    /// The phone's own file browser, which the page asks for in two places: a bank statement to read, and a backup
    /// to bring back. A person's own app takes a statement as a PDF or a CSV only (build.py, section 23), so the
    /// phone should open its files at once, with no question about the camera or the photo library first. Then a
    /// statement is picked the way a person picks one (dev/ui/statement.pdf, which preview.yml puts in the
    /// simulator's Files), and the page has to show what it read. Changes the example data's money; the tests
    /// after this one start from nothing.
    func test7PickFile() {
        executionTimeAllowance = 240 // two starts of the phone's file browser, each of which may take most of a minute
        let statement = open("files", Self.toToday + """
            const f = Q('#stFile'); f.accept = '.csv,text/csv,application/pdf'; // what a person's own app asks the phone for
            f.addEventListener('click', () => note('the phone was asked for a file of: ' + f.accept));
            f.addEventListener('cancel', () => note('the phone gave no file'));
            f.addEventListener('change', () => { note('the phone gave a file: ' + (f.files[0] ? f.files[0].name + ', ' + f.files[0].size + ' bytes' : 'none'));
              setTimeout(() => note('then: ' + (A.finance ? A.finance.accounts.map(a => a.bank + ' ' + a.txs.map(x => x.amount).join(' ')).join(' | ') : 'no account') + ' | ' + ((Q('#mBody') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 90)), 6000); });
            A.finance = null; location.hash = '#money'; await W(1000);
            note('the money tab ' + (Q('#mBody #upSt') ? 'asks for a statement' : 'has no button for a statement: ' + ((Q('#mBody') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 80)));
            mark('#mBody #upSt');
            """)
        guard found(statement, "files") else { return }
        photo("k76-statement-before")
        statement.tap()
        let up = filesUp()
        pause(1.5); photo("k77-statement-files")
        tree("files-statement") // how the phone describes its browser, kept every time: its words differ from system to system
        // the statement, wherever the browser shows it: among the recent files, or under "On My iPhone"
        let wanted = NSPredicate(format: "label CONTAINS[c] %@", "statement")
        var file = app.descendants(matching: .any).matching(wanted).firstMatch
        if up && !file.waitForExistence(timeout: 4) {
            let browse = app.buttons.matching(NSPredicate(format: "label IN %@", ["Browse", "تصفح", "استعراض", "تصفّح"])).firstMatch
            if browse.exists { browse.tap(); pause(1.5) } else if app.tabBars.buttons.count > 1 { app.tabBars.buttons.element(boundBy: app.tabBars.buttons.count - 1).tap(); pause(1.5) }
            file = app.descendants(matching: .any).matching(wanted).firstMatch
            let there = file.waitForExistence(timeout: 3)
            photo("k77a-statement-browse")
            if !there {
                // "On My iPhone", in whatever words the phone's language has for it
                let onPhone = NSPredicate(format: "label CONTAINS %@", "iPhone")
                if let phone = [app.cells.matching(onPhone).firstMatch, app.buttons.matching(onPhone).firstMatch, app.staticTexts.matching(onPhone).firstMatch].first(where: { $0.exists }) {
                    phone.tap(); pause(1.5); photo("k77b-statement-on-the-phone")
                }
                file = app.descendants(matching: .any).matching(wanted).firstMatch
            }
        }
        if up && file.waitForExistence(timeout: 3) {
            file.tap(); pause(1.0)
            // some browsers pick on the touch; others want "Open"
            let openIt = app.buttons.matching(NSPredicate(format: "label IN %@", ["Open", "فتح"])).firstMatch
            if openIt.exists { openIt.tap() }
            pause(7); photo("k78-statement-read") // the money tab, with the three lines the page read
        } else {
            print("KB: the statement was not found in the phone's files")
            tree("files-browse")
            closeFiles(); pause(2); photo("k78-statement-closed") // nothing picked: the page is as it was
        }

        let restore = open("restore", Self.toToday + """
            const f = Q('#restoreFile');
            f.addEventListener('click', () => note('the phone was asked for a file of: ' + f.accept));
            f.addEventListener('cancel', () => { note('the phone gave no file'); setTimeout(() => note('then: ' + (Q('.sheet.on') ? 'the profile is still open' : 'no sheet is open') + ', ' + Object.keys(A.days || {}).length + ' days of data'), 1200); });
            f.addEventListener('change', () => note('the phone gave a file: ' + (f.files[0] ? f.files[0].name : 'none')));
            openProfile(); await W(1000); Q('#restore').scrollIntoView({ block: 'center' }); await W(500); mark('#restore');
            """)
        guard found(restore, "restore") else { return }
        restore.tap()
        let again = filesUp()
        pause(1.5); photo("k79-restore-files")
        if !again { tree("files-restore") }
        closeFiles(); pause(2); photo("k79a-restore-closed")
        print("KB: after the file browser was closed, the restore row can be pressed again: \(restore.exists && restore.isHittable)")
        pause(2) // the page's own note of what it heard (below) is written a moment after
    }

    /// صحة أبل (the Health app), with the phone's real sheet of switches (`-dabbirHealth real`; a scripted walk only has a stand-in for
    /// it). A person's own app (`-dabbirReal YES`, the only place the link is offered) is set up from the first
    /// screen, the offer in the steps sheet is touched, and the phone's sheet comes up with the app's own sentence on
    /// it. Every switch is turned on and "allow" is pressed. A simulator's Health app holds nothing, so what can be
    /// seen is that the sheet comes at all (it only does for an app that carries Apple's permission to read Health
    /// and says why) and that the page then takes the link as on, with nothing to show yet.
    func test8Health() {
        emptied()
        let offer = open("health", """
            const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 200) await W(200); return !!f(); };
            if (!(A && A.onboarded)) {
              await W(1200); C('[data-cons="1"]'); C('[data-cons="2"]'); await W(400); C('[data-consok]'); await W(1000);
              C('#ob [data-login="apple"]'); await W(1200); if (Q('#obName')) Q('#obName').value = 'علي';
              for (let i = 0; i < 14 && !(A && A.onboarded); i++) {
                const was = obStep; C('#ob [data-ob=next]');
                if (was === 3) await until(() => (Q('#ob h2') || {}).textContent === 'خطتك جاهزة', 12000);
                await W(900);
              }
            }
            await until(() => A && A.onboarded && Q('#ob').hidden, 20000);
            const H = window.__health;
            note('a person\\'s own app: ' + !!window.__REAL + ', set up: ' + !!(A && A.onboarded) + ', the page has the link: ' + !!H);
            await until(() => H && H.available, 8000);
            note('the phone has a Health app: ' + !!(H && H.available) + ', linked: ' + !!(H && H.on));
            if (H) { const ask0 = window.__phoneHealth.ask; window.__phoneHealth.ask = async () => { note('the page asked the phone to link'); const r = await ask0(); note('the phone answered: ' + JSON.stringify(r)); return r; }; }
            location.hash = '#progress'; await W(900); C('#fitBtn'); await W(900);
            mark('#sheetBody [data-hk]');
            (async () => { await until(() => H && H.on, 120000); await W(1500);
              note('then: linked ' + !!(H && H.on) + ', nothing came ' + !!(H && H.empty) + ', days ' + Object.keys((H && H.behind) || {}).length); mark('#fitBtn', 'kblinked'); })();
            """, extra: ["-dabbirReal", "YES", "-dabbirHealth", "real"])
        guard found(offer, "health") else { return }
        photo("k86-health-offer")
        offer.tap()
        // The phone's own sheet. Which program draws it is the phone's business: it is looked for in the app, in the
        // Health sheet's own program and on the home screen. It is known by its "allow" button, or by any part that
        // carries one of Apple's own names for the parts of this sheet (they begin "UIA.Health."). The button alone
        // is not enough: on iOS 27 the sheet's buttons are at the end of its list, past the screen's edge, and are
        // only sometimes there to be found before the list is pushed up (three passes found one; the fourth looked
        // for 25 seconds and found none, and its photo at the end shows the sheet on the screen).
        let allowWords = ["Allow", "السماح", "سماح"], allOnWords = ["Turn On All", "Turn All On", "تشغيل الكل", "تشغيل الجميع"]
        let sheetMark = NSPredicate(format: "label IN %@ OR identifier BEGINSWITH %@", allowWords, "UIA.Health.")
        let hosts: [(String, XCUIApplication)] = [("the app", app), ("the Health sheet's own program", XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService")),
                                                  ("the home screen", XCUIApplication(bundleIdentifier: "com.apple.springboard"))]
        var host: XCUIApplication?
        // The phone gives its sheet about ten seconds to come up, and if it has not, answers that it could not link
        // ("com.apple.healthkit 100: Authorization session timed out"; a simulator's Health service is sometimes
        // that slow: on iOS 27 it was in two passes of seven). The page then says to try again, and its offer, off
        // while the phone is asked, is on again. So an offer that was seen off and is on again, with no sheet, is
        // pressed again as a person would, up to two more times. The second press brought the sheet up.
        var presses = 1, wasOff = false
        var until = Date().addingTimeInterval(40)
        search: while Date() < until {
            for (name, one) in hosts where one.state != .notRunning && one.state != .unknown {
                if one.descendants(matching: .any).matching(sheetMark).firstMatch.exists {
                    let at = presses > 1 ? ", at press \(presses) on the offer" : ""
                    host = one; print("KB: the Health sheet is drawn by \(name)\(at)"); break search
                }
            }
            if offer.exists {
                if !offer.isEnabled { wasOff = true }
                else if wasOff && presses < 3 {
                    presses += 1; wasOff = false
                    print("KB: the phone answered without showing its Health sheet, and the offer is on again: it is pressed again (press \(presses))")
                    pause(2.0); offer.tap(); until = Date().addingTimeInterval(40)
                }
            }
            pause(0.5)
        }
        guard let host else {
            photo("k87-health-no-sheet"); tree("health")
            for (name, one) in hosts.dropFirst() where one.state != .notRunning && one.state != .unknown {
                try? one.debugDescription.write(to: Self.out.appendingPathComponent("tree-health-\(name.hasSuffix("screen") ? "board" : "service").txt"), atomically: true, encoding: .utf8)
            }
            print("KB: the phone's Health sheet was not found after \(presses) press(es) on the offer: no \"allow\" button and no part with one of Apple's names for it, in the app, in the sheet's own program or on the home screen")
            return
        }
        pause(1.0); photo("k87-health-sheet")
        // The sheet's own row that turns every switch on: by its words on iOS 18 and 26, by Apple's name for it on
        // iOS 27, where its words count the switches («تحديد كل الموضوعات الـ ٣»). Whatever that row did, a switch
        // that is still off is turned on by itself.
        let allOn = host.descendants(matching: .any).matching(NSPredicate(format: "label IN %@ OR identifier == %@", allOnWords, "UIA.Health.AuthSheet.AllCategoryButton")).firstMatch
        let rowThere = allOn.exists
        if rowThere {
            allOn.tap()
            // a switch is read once it has settled, for up to three seconds: a touch on one that is on turns it off
            for _ in 0..<6 {
                pause(0.5)
                if !host.switches.allElementsBoundByIndex.contains(where: { $0.exists && ($0.value as? String) == "0" }) { break }
            }
        }
        let switches = host.switches.allElementsBoundByIndex
        var turned = 0
        for one in switches where one.exists && (one.value as? String) == "0" { one.tap(); turned += 1; pause(0.2) }
        if rowThere && turned == 0 { print("KB: every Health switch was turned on by the sheet's own row for that") }
        else if rowThere { print("KB: the sheet's own row for every Health switch was touched, and \(turned) of \(switches.count) switches were still off and were turned on one by one") }
        else { print("KB: no row that turns every Health switch on was found; \(turned) of \(switches.count) switches were turned on one by one") }
        // how the phone describes the sheet is kept when its row was not the whole of it
        if !rowThere || turned > 0 { try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-health-sheet.txt"), atomically: true, encoding: .utf8) }
        pause(0.8); photo("k88-health-switches-on")
        // "allow" as iOS 18 and 26 draw the sheet. iOS 27's says "continue" once a switch is on, then asks how much
        // to share (the last 30 days, or everything) and keeps its "allow" off until one is chosen. The last 30 days
        // is the smaller share, and more than the app reads. That choice is looked for only after a "continue" was
        // pressed: the line of text with the number 30 in it (in either kind of digits) that lies on one of the
        // sheet's cards, then the first card itself, each tried only if the touch before it did not turn "allow" on.
        // The touch goes to the middle of what was found, at its place on the screen. A line counts only on a card
        // because the page under the sheet is read with it, and the page writes today's date, which on the 30th
        // has the same number in it, near the sheet's way back.
        let goWords = allowWords + ["متابعة", "Continue"], onWords = ["متابعة", "Continue"]
        // A word is looked for sign by sign. The tries before this one asked for the number and the word «يوم» with
        // a search by letters, and found no choice with it in front of them. The phone writes «آخر ٣٠ يومًا»: the
        // last letter of «يوم» carries a mark there, and a search by letters takes a letter and its mark as one
        // letter, which is not «م». The test says in its log whether that search finds the word in the line.
        func has(_ text: String, _ word: String) -> Bool {
            let a = Array(text.unicodeScalars), b = Array(word.unicodeScalars)
            guard !b.isEmpty, a.count >= b.count else { return false }
            return (0...(a.count - b.count)).contains { a[$0..<($0 + b.count)].elementsEqual(b) }
        }
        func allow() -> XCUIElement? { host.buttons.matching(NSPredicate(format: "label IN %@", allowWords)).allElementsBoundByIndex.first(where: { $0.exists }) }
        // The phone's own description of the screen, a part a line, as in the tree files this test keeps: a part's
        // kind, its place, and the rest of its line (its words, and "Disabled" when it is off). The second step is
        // read this way too, beside asking the phone for its parts one kind at a time. A reading of the whole screen
        // in one go did not have the step's "allow" button in it in pass 36, where the sheet was reached through the
        // app, and this description, written a minute later in the same pass, did. In pass 37 the sheet was reached
        // through its own program and all three had the button. So what each of the three sees is said once in the
        // log, and the two that have not failed are the ones the test goes by.
        struct Part { let kind: String; let frame: CGRect; let rest: String }
        func described() -> [Part] {
            guard let form = try? NSRegularExpression(pattern: #"^\s*→?(\w+)[^,]*, 0x[0-9a-fA-F]+, \{\{(-?[0-9.]+), (-?[0-9.]+)\}, \{(-?[0-9.]+), (-?[0-9.]+)\}\}(.*)$"#) else { return [] }
            var parts: [Part] = []
            for piece in host.debugDescription.split(separator: "\n") {
                let line = String(piece) as NSString
                guard let m = form.firstMatch(in: line as String, range: NSRange(location: 0, length: line.length)) else { continue }
                func number(_ i: Int) -> CGFloat { CGFloat(Double(line.substring(with: m.range(at: i))) ?? 0) }
                parts.append(Part(kind: line.substring(with: m.range(at: 1)), frame: CGRect(x: number(2), y: number(3), width: number(4), height: number(5)), rest: line.substring(with: m.range(at: 6))))
            }
            return parts
        }
        func named(_ part: Part) -> Bool { part.kind == "Button" && allowWords.contains(where: { has(part.rest, "label: '\($0)'") }) }
        func middle(_ r: CGRect) -> CGPoint { CGPoint(x: r.midX, y: r.midY) }
        func touchAt(_ at: CGPoint) {
            let screen = host.frame
            host.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: at.x - screen.minX, dy: at.y - screen.minY)).tap()
        }
        func allowIsOn() -> Bool {
            if let asked = allow() { return asked.isEnabled }
            return described().contains(where: { named($0) && !has($0.rest, "Disabled") })
        }
        // Where to touch for the first choice: one place for each way of finding it, asked of the phone first and
        // then taken from its description. Empty unless the second step is up, known by an "allow" that is off.
        var told = false, looks = 0
        func places() -> [(how: String, at: CGPoint)] {
            looks += 1
            let asked = allow()
            if let asked, asked.isEnabled { return [] }
            var cards: [CGRect] = [], line: CGRect?
            if let asked {
                let edge = asked.frame.minY
                cards = host.cells.allElementsBoundByIndex.filter { $0.exists }.map { $0.frame }.filter { $0.height >= 60 && $0.maxY <= edge }.sorted { $0.minY < $1.minY }
                let lines = host.staticTexts.matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "٣٠", "30")).allElementsBoundByIndex.filter { $0.exists }.map { $0.frame }
                line = lines.first(where: { l in cards.contains(where: { $0.contains(middle(l)) }) })
            }
            let parts = described(), button = parts.first(where: named)
            var cards2: [CGRect] = [], line2: CGRect?
            if let button, has(button.rest, "Disabled") {
                cards2 = parts.filter { $0.kind == "Cell" && $0.frame.height >= 60 && $0.frame.maxY <= button.frame.minY }.map { $0.frame }.sorted { $0.minY < $1.minY }
                line2 = parts.first(where: { p in p.kind == "StaticText" && (has(p.rest, "٣٠") || has(p.rest, "30")) && cards2.contains(where: { $0.contains(middle(p.frame)) }) })?.frame
            }
            // what each way of reading the screen sees, said once: when the step is up, or at the third look
            if !told, asked != nil || button != nil || looks >= 3 {
                told = true
                var things = 0, deep = 0, buttons = 0, cells = 0, its = "not in it"
                if let top = try? host.snapshot() {
                    func walk(_ one: any XCUIElementSnapshot, _ depth: Int) {
                        things += 1; deep = max(deep, depth)
                        if one.elementType == .cell { cells += 1 }
                        if one.elementType == .button { buttons += 1; if allowWords.contains(one.label) { its = one.isEnabled ? "in it, on" : "in it, off" } }
                        for child in one.children { walk(child, depth + 1) }
                    }
                    walk(top, 0)
                } else { its = "unknown: the screen could not be read in one go" }
                var askedSays = "no \"allow\" button"
                if asked != nil { askedSays = "an \"allow\" button that is off, \(cards.count) cards above it, and \(line == nil ? "no line" : "a line") with 30 in it on one" }
                var describedSays = "no \"allow\" button"
                if let button { describedSays = "an \"allow\" button that is \(has(button.rest, "Disabled") ? "off" : "on"), \(cards2.count) cards above it, and \(line2 == nil ? "no line" : "a line") with 30 in it on one" }
                print("KB: the second step of the Health sheet, at look \(looks). Asked of the phone: \(askedSays). In its description of the screen (\(parts.count) parts): \(describedSays). In one reading of the screen (\(things) things, \(deep) deep, \(buttons) buttons, \(cells) cells) its \"allow\" button is \(its)")
                let word = "\u{064A}\u{0648}\u{0645}", written = "\u{0622}\u{062E}\u{0631} \u{0663}\u{0660} \u{064A}\u{0648}\u{0645}\u{064B}\u{0627}"
                let byLetters = NSPredicate(format: "label CONTAINS %@", word).evaluate(with: ["label": written])
                print("KB: a search by letters for «\(word)» in «\(written)» \(byLetters ? "finds it" : "does not find it")")
            }
            var out: [(how: String, at: CGPoint)] = []
            if let line { out.append((how: "its line with 30 in it, asked of the phone", at: middle(line))) }
            if let card = cards.first { out.append((how: "the first of \(cards.count) cards, asked of the phone", at: middle(card))) }
            if line == nil, let line2 { out.append((how: "its line with 30 in it, in the phone's description of the screen", at: middle(line2))) }
            if cards.isEmpty, let card = cards2.first { out.append((how: "the first of \(cards2.count) cards in the phone's description of the screen", at: middle(card))) }
            return out
        }
        var pressed = 0, continued = false, chose = false, tried = 0, allowed = false, pushes = 0
        let end = Date().addingTimeInterval(75), bottom = host.frame.maxY
        while Date() < end && pressed < 4 {
            if element("kblinked").exists { break }
            if continued, !chose {
                let found = places()
                if tried < found.count {
                    let (how, at) = found[tried]; tried += 1
                    print("KB: touched the first choice on the Health sheet, found by \(how), at \(Int(at.x)), \(Int(at.y)) (way \(tried) of \(found.count))")
                    touchAt(at)
                    // the button comes on a moment after the touch: it is given three seconds before the next way is tried
                    var on = false
                    for _ in 0..<6 where !on { pause(0.5); on = allowIsOn() }
                    if on { chose = true; print("KB: that touch turned the sheet's \"allow\" on"); photo("k88a-health-how-much") }
                    else { print("KB: that touch did not turn the sheet's \"allow\" on") }
                }
            }
            let goes = host.buttons.matching(NSPredicate(format: "label IN %@", goWords)).allElementsBoundByIndex.filter { $0.exists }
            if let go = goes.first(where: { $0.isEnabled && $0.isHittable }) {
                print("KB: pressed \"\(go.label)\" on the Health sheet")
                if onWords.contains(go.label) { continued = true } else { allowed = true }
                go.tap(); pressed += 1; pause(1.5)
            } else if continued, chose, !allowed, let button = described().first(where: { named($0) && !has($0.rest, "Disabled") }) {
                // The phone was asked for an "allow" that can be pressed and gave none, and its description of the
                // screen has one that is on: it is touched at its place there.
                print("KB: pressed the sheet's \"allow\" at its place in the phone's description of the screen, \(Int(button.frame.midX)), \(Int(button.frame.midY))")
                touchAt(middle(button.frame)); allowed = true; pressed += 1; pause(1.5)
            } else if !continued, !allowed, pushes < 4, !goes.contains(where: { $0.frame.height > 0 && $0.frame.midY < bottom }),
                      host.descendants(matching: .any).matching(sheetMark).firstMatch.exists {
                // The first step of iOS 27's sheet has its buttons at the end of its list, past the screen's edge:
                // none is there to be found, or one is and its place is below the screen. The list is pushed up as a
                // thumb does it, from the middle of the screen (the switches are at a row's end). Only on the first
                // step, and only while the sheet is up: the second step's buttons are on the screen and do not
                // move, and the page under the sheet is not to be dragged.
                pushes += 1
                if pushes == 1 {
                    print("KB: no button of the Health sheet is in reach (\(goes.isEmpty ? "none is there to be found" : "one is there, past the screen's edge")); its list is pushed up")
                    try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-health-sheet.txt"), atomically: true, encoding: .utf8)
                }
                host.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: host.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)))
                pause(0.8)
                if pushes == 1 {
                    photo("k88b-health-pushed-up")
                    try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-health-sheet-pushed.txt"), atomically: true, encoding: .utf8)
                }
            } else { pause(0.7) }
        }
        if pressed == 0 { print("KB: the Health sheet's \"allow\" could not be pressed: no button with one of its names is there, on and in reach") }
        // the page says the link is on, and marks the steps tile
        if !element("kblinked").waitForExistence(timeout: 20) {
            print("KB: the page did not take the link as on within 20 seconds")
            if continued && !chose {
                let why = tried == 0 ? "its first choice was not found" : "none of \(tried) touches turned its \"allow\" on"
                print("KB: the Health sheet asked how much to share, and \(why)")
                photo("k88a-health-how-much-not-found")
            }
            // how the phone describes the second step is kept, for the words of its two choices
            if continued { try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-health-how-much.txt"), atomically: true, encoding: .utf8) }
        }
        pause(1.0); photo("k89-health-linked")
    }

    /// Reminders, with the phone's real question and its real list (`-dabbirNotify real`; a scripted walk only has a
    /// stand-in for them). Then a question with buttons, answered on the notification itself (the end of this test). The last step of setup is pressed by touch: the phone asks, the answer is "allow", and
    /// the page hands over its week. Then the page asks for one more reminder a few seconds ahead, the app is left,
    /// and the banner is touched: the app must come back on that reminder's tab. Clears the data, like the test after it.
    func test8Notify() {
        emptied()
        let go = open("notify", """
            document.addEventListener('visibilitychange', () => note('the page is ' + (document.hidden ? 'hidden' : 'on screen')));
            const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 200) await W(200); return !!f(); };
            const told = async why => { try { note(why + ': ' + JSON.stringify(await post({ op: 'reminders' }))); } catch (e) { note(why + ': could not ask the phone: ' + (e && e.message || e)); } };
            if (A && A.onboarded) {
              // the app was opened again (after the banner was touched): where it landed
              await W(1500); note('opened again on ' + location.hash); await told('the phone holds');
            } else {
              await W(1200); C('[data-cons="1"]'); C('[data-cons="2"]'); await W(400); C('[data-consok]'); await W(1000);
              C('#ob [data-login="apple"]'); await W(1200); if (Q('#obName')) Q('#obName').value = 'علي';
              for (let i = 0; i < 12 && obStep < 7; i++) {
                const was = obStep; C('#ob [data-ob=next]');
                if (was === 3) await until(() => (Q('#ob h2') || {}).textContent === 'خطتك جاهزة', 12000);
                await W(900);
              }
              note('setup is at step ' + obStep); await told('before the question');
              // what the page hears of the press, so a pass with no question says which side did not answer
              // (a touch only: the page presses the button itself once more when the phone has answered)
              document.addEventListener('click', e => { if (e.isTrusted && e.target.closest && e.target.closest('#ob [data-ob=next]')) note('the last step was pressed'); }, true);
              const ask0 = window.__phoneRemind.ask; window.__phoneRemind.ask = async () => { note('the page asked the phone to ask'); const r = await ask0(); note('the phone answered: ' + r); return r; };
              mark('#ob [data-ob=next]');
              // once the phone's question is answered the first day opens, and the page hands its week over
              (async () => {
                await until(() => A && A.onboarded && Q('#ob').hidden, 90000);
                // the page hands its week over a moment after the first save; "on" is the phone's answer to that
                const handed = await until(() => window.__remindState === 'on', 20000); await W(600); if (!handed) note('the phone has not answered the hand-over');
                note('the first day is open, reminders ' + window.__remindState); await told('after the answer');
                // one more, a few seconds ahead, to see it arrive and to touch it
                const r = await window.__phoneRemind.set([{ id: 'test', at: Date.now() + 9000, title: 'وقت النادي', body: 'تمرين علوي ينتظرك', go: 'workout' }]);
                note('asked for one in 9 seconds: ' + JSON.stringify(r)); mark('#smartIn', 'kbasked');
                window.__go0 = window.__go; window.__go = (to, q) => { note('told to go to ' + to); window.__go0(to, q); setTimeout(() => note('now on ' + location.hash), 900);
                  if (to !== 'workout' || window.__asked2) return; window.__asked2 = true;
                  // then a question with its two buttons, a few seconds ahead: its answer is pressed on the notification
                  // itself, and the day has it when the app is next looked at
                  setTimeout(async () => { location.hash = '#today'; await W(700);
                    const r = await window.__phoneRemind.set([{ id: 'ask-gymq-test', at: Date.now() + 9000, title: 'تمرّنت اليوم؟', body: 'تمرين علوي', go: 'today', cat: 'dabbir.gym', ask: { q: 'gymq', d: TODAY, ks: 'gymq,gym' } }], ['ask-gymq-test']);
                    note('asked for a question in 9 seconds: ' + JSON.stringify(r)); mark('[data-ring=study]', 'kbasked2');
                    const took = await until(() => gymSaid(TODAY) === 'done', 90000);
                    note('the answer reached the day: ' + took + ', and the gym ring says ' + ((Q('[data-ring=gym] span') || {}).textContent || 'nothing')); await told('after the button');
                    mark('[data-ring=gym]', 'kbanswered');
                  }, 2500); };
              })();
            }
            """, extra: ["-dabbirNotify", "real"])
        guard found(go, "notify") else { return }
        photo("k81-notify-before")
        go.tap()
        // the phone's own question, over the app
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        var allow = board.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "السماح", "سماح"])).firstMatch
        // The page turns the button off the moment it is pressed, until the phone has answered. A button that is
        // still on with no question in sight was not pressed: the touch did not land (seen once, on iOS 26, in
        // nineteen passes). It is said, and the button is touched once more.
        if !allow.waitForExistence(timeout: 6) && go.exists && go.isEnabled {
            print("KB: the touch on the last step did not land (the button is still on, and the phone asked nothing): touched once more")
            go.tap()
        }
        if !allow.waitForExistence(timeout: 10) {
            // not the words expected: how the phone describes the question is kept, and its last button ("allow") is taken
            try? board.debugDescription.write(to: Self.out.appendingPathComponent("tree-notify-question.txt"), atomically: true, encoding: .utf8)
            let answers = board.alerts.buttons
            if answers.count > 1 { allow = answers.element(boundBy: answers.count - 1) }
        }
        if allow.exists {
            pause(0.8); photo("k82-notify-question")
            allow.tap()
        } else {
            photo("k82-notify-no-question")
        }
        pause(4); photo("k83-notify-first-day")
        // the page has asked for one more by now: leave the app and wait for it
        _ = element("kbasked").waitForExistence(timeout: 30)
        XCUIDevice.shared.press(.home)
        let banner = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "وقت النادي")).firstMatch
        if banner.waitForExistence(timeout: 20) {
            pause(0.6); photo("k84-notify-banner")
            banner.tap(); pause(4); photo("k85-notify-opened") // the workout tab
        } else {
            photo("k84-notify-no-banner")
            try? board.debugDescription.write(to: Self.out.appendingPathComponent("tree-notify-banner.txt"), atomically: true, encoding: .utf8)
            app.activate(); pause(3); photo("k85-notify-back")
        }
        // A question with its two buttons («تمرّنت اليوم؟»): the page has asked for one by now. The app is left, the
        // notification is held down until its buttons show, «تمرّنت» is pressed, and the app is not opened for it.
        // Back in the app, the day has the answer.
        guard element("kbasked2").waitForExistence(timeout: 30) else { print("KB: the page did not ask for the question with buttons"); return }
        XCUIDevice.shared.press(.home)
        let question = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "تمرّنت اليوم", "نت اليوم؟")).firstMatch
        if question.waitForExistence(timeout: 25) {
            pause(0.6); photo("k86-question-banner")
            question.press(forDuration: 1.3); pause(1.2); photo("k87-question-buttons")
            let yes = board.buttons["تمرّنت"]
            if yes.waitForExistence(timeout: 6) {
                yes.tap(); print("KB: pressed «تمرّنت» on the notification")
            } else {
                print("KB: the question's buttons did not show when it was held down")
                try? board.debugDescription.write(to: Self.out.appendingPathComponent("tree-notify-buttons.txt"), atomically: true, encoding: .utf8)
            }
            pause(2.5); photo("k87b-question-answered") // the home screen still: the app was not opened
        } else {
            photo("k86-question-no-banner")
            try? board.debugDescription.write(to: Self.out.appendingPathComponent("tree-notify-question-banner.txt"), atomically: true, encoding: .utf8)
        }
        app.activate()
        _ = element("kbanswered").waitForExistence(timeout: 30)
        pause(1.0); photo("k87c-question-in-app")
    }

    /// Plus and Pro from the App Store, on a build that is told to use the real one (`-dabbirStore real`). The
    /// simulator's App Store has no plans of ours to sell (they are made in App Store Connect, and a simulator has
    /// no Apple account to pay with), so what can be seen here is that the phone says which plan the person is on,
    /// that a touch on the plans' button reaches the phone, and that the page says what the phone answered.
    /// Runs after `test8Notify`, on the app that test set up.
    func test8Plans() {
        let buy = open("plans", """
            const store = window.__phoneStore;
            note('the App Store sells the plans: ' + !!store);
            if (store) {
              const ask = store.buy;
              store.buy = async plan => { note('the phone was asked to buy: ' + plan); const r = await ask(plan); note('the phone answered: ' + JSON.stringify(r)); mark('#sheetBody [data-close]', 'kbanswered');
                setTimeout(() => note('then: plan ' + window.__dabbir.quota().tier + ', plans ' + (Q('.sheet.on') && Q('#sheetBody [data-buy]') ? 'open' : 'closed')), 700); return r; };
              await Promise.race([store.plan().then(p => note('the plan as the app opened: ' + JSON.stringify(p)), e => note('the phone could not say the plan: ' + (e && e.message || e))), W(10000).then(() => note('ten seconds, and the phone has not said the plan'))]);
            }
            if (!(A && A.onboarded)) note('the app is not set up, so the plans cannot be opened');
            await W(1200); if (Q('.sheet.on')) sheet(false); location.hash = '#money'; await W(900);
            note('the money tab: ' + (Q('#mBody [data-pro]') ? 'locked' : 'open'));
            if (!C('#mBody [data-pro]')) window.__paywall('money'); await W(900);
            mark('#sheetBody [data-buy]');
            """, extra: ["-dabbirStore", "real"])
        guard found(buy, "plans") else { return }
        photo("k89-plans-before")
        buy.tap(); pause(2); photo("k89a-plans-asked")
        // until the phone has answered the page, whatever it puts up over the app is described and closed
        let answered = element("kbanswered")
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        var waited = 0
        while !answered.exists && waited < 40 {
            for (name, host) in [("app", app), ("phone", board)] where host.alerts.count > 0 || host.sheets.count > 0 {
                try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-plans-\(name).txt"), atomically: true, encoding: .utf8)
                photo("k89a-plans-\(name)-asks")
                let close = host.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "إلغاء", "Close", "إغلاق", "Not Now", "ليس الآن", "OK", "موافق"])).firstMatch
                if close.exists { close.tap() }
            }
            pause(1); waited += 1
        }
        if !answered.exists { print("KB: the phone had not answered the page after \(waited) seconds") }
        pause(1.5); photo("k89b-plans-answer")
    }

    /// Sign in with Apple, asked of the phone itself (`-dabbirSignIn real`; on the test link the button only stands in
    /// for it). A simulator has no Apple account, so nobody can be signed in here. What this sees is the rest: the
    /// press reaches the phone, the phone asks Apple, and when Apple cannot, the page says so plainly and stays on
    /// the first step. Clears the data, like the tests around it.
    func test8SignIn() {
        emptied()
        let apple = open("signin", """
            const phone = window.__phoneAccount;
            note('the phone asks Apple itself: ' + !!phone);
            if (phone) { const ask = phone.signIn; phone.signIn = async () => { note('the phone was asked to sign in'); const r = await ask(); note('the phone answered: ' + JSON.stringify(r)); setTimeout(() => note('then: step ' + obStep + ', signed in ' + !!ME), 600); return r; }; }
            await W(1200); C('[data-cons="1"]'); C('[data-cons="2"]'); await W(400); C('[data-consok]'); await W(1000);
            mark('#ob [data-login="apple"]');
            """, extra: ["-dabbirSignIn", "real"])
        guard found(apple, "signin") else { return }
        photo("k86-signin-before")
        apple.tap(); pause(2); photo("k87-signin-asked") // Apple's sheet, or the page's own words when Apple cannot
        // whatever the phone put up over the app is described and closed, so the page gets its answer
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for (name, host) in [("app", app), ("phone", board)] where host.alerts.count > 0 || host.sheets.count > 0 {
            try? host.debugDescription.write(to: Self.out.appendingPathComponent("tree-signin-\(name).txt"), atomically: true, encoding: .utf8)
            let close = host.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "إلغاء", "Close", "إغلاق", "Not Now", "ليس الآن"])).firstMatch
            if close.exists { close.tap(); pause(1) }
        }
        pause(2); photo("k88-signin-answer")
    }

    /// The first thing anyone types: their name, on a phone that has never opened the app. Runs last (it clears the data).
    func test9Name() {
        emptied()
        let name = open("name", "await W(1200); C('[data-cons=\"1\"]'); C('[data-cons=\"2\"]'); await W(400); C('[data-consok]'); await W(1000); C('#ob [data-login=\"apple\"]'); await W(1200); mark('#obName');")
        guard found(name, "name") else { return }
        photo("k91-name-before")
        name.tap(); keyboardUp(after: name); photo("k92-name-keyboard")
        app.typeText("علي"); pause(0.8); photo("k93-name-typed")
        app.typeText("\n"); pause(1.5); photo("k94-name-done") // the keyboard goes, the button to go on is in reach again
    }

    // MARK: helpers

    /// From wherever the walk left the app to the first tab, with nothing open.
    private static let toToday = "await W(800); if (Q('#fov') && !Q('#fov').hidden) C('#fov [data-fov=close]'); if (Q('.sheet.on')) sheet(false); await W(400); location.hash = '#today'; await W(1200); window.scrollTo(0, 0); await W(300); "

    /// What every page script starts with: the walk's helpers, and a diary of what the keyboard did to the page.
    private static let prelude = """
    // every load
    const W = ms => new Promise(r => setTimeout(r, ms)), Q = s => document.querySelector(s), C = s => { const e = Q(s); if (e) e.click(); return !!e; };
    const post = m => window.webkit.messageHandlers.dabbir.postMessage(m), vv = window.visualViewport, t0 = Date.now();
    // the diary outlives a reload of the page (the script is then run again from the top)
    let diary = []; try { diary = JSON.parse(sessionStorage.getItem('kbDiary') || '[]'); } catch (e) {}
    const tb = diary.length ? diary[diary.length - 1].t : 0;
    const note = why => { const a = document.activeElement, on = a && a !== document.body, r = on ? a.getBoundingClientRect() : null;
      let sel = null; try { if (on && a.selectionStart != null) sel = a.selectionStart + '-' + a.selectionEnd; } catch (e) {}
      let strip = null; try { strip = Math.round(new DOMMatrix(getComputedStyle(document.body, '::before').transform).m42); } catch (e) {}
      diary.push({ t: tb + Date.now() - t0, why, innerH: innerHeight, docH: document.documentElement.clientHeight, vvH: Math.round(vv.height), vvTop: Math.round(vv.offsetTop), y: Math.round(scrollY),
        field: on ? (a.id || a.type || a.tagName) : '', top: r && Math.round(r.top), bottom: r && Math.round(r.bottom),
        // on an iPhone a field's place is counted from the top of what the keyboard leaves showing
        inView: r ? r.top >= -1 && r.bottom <= vv.height + 1 : null,
        value: on && 'value' in a ? String(a.value).slice(0, 40) : '', key: on && a.getAttribute ? a.getAttribute('enterkeyhint') : null, sel, strip,
        words: on && a.getAttribute ? a.getAttribute('data-show') : null, sheet: Q('.sheet.on') ? ((Q('#sheetBody h3 span') || {}).textContent || '') : null,
        // the tab bar while the keyboard is up: "keys" is the page knowing about the keyboard, "tabs" is what the bar then is
        keys: document.documentElement.classList.contains('keys'), tabs: Q('nav.tabs') ? getComputedStyle(Q('nav.tabs')).visibility : null,
        lang: navigator.language, cal: Intl.DateTimeFormat().resolvedOptions().calendar });
      try { sessionStorage.setItem('kbDiary', JSON.stringify(diary)); } catch (e) {}
      post({ op: 'write', name: 'kb-NAME', text: JSON.stringify(diary) }); };
    vv.addEventListener('resize', () => note('page resized'));
    vv.addEventListener('scroll', () => { clearTimeout(window.__slidNote); window.__slidNote = setTimeout(() => note('page slid'), 400); });
    document.addEventListener('focusin', () => { note('focus'); setTimeout(() => note('focus +1s'), 1000); setTimeout(() => note('focus +2.5s'), 2500); });
    document.addEventListener('focusout', () => { note('blur'); setTimeout(() => note('blur +1.5s'), 1500); });
    document.addEventListener('change', () => note('change'), true);
    new MutationObserver(() => { const k = document.documentElement.classList.contains('keys'); if (k !== window.__keysWas) { window.__keysWas = k; note(k ? 'keyboard up' : 'keyboard down'); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    let quiet = 0; document.addEventListener('input', () => { clearTimeout(quiet); quiet = setTimeout(() => note('typed'), 500); }, true);
    // every message the app shows, even one that is gone before its photo
    const toastEl = Q('#toast'); let saidLast = '';
    if (toastEl) new MutationObserver(() => { const m = toastEl.classList.contains('show') ? (Q('#toastMsg') || {}).textContent || '' : ''; if (m !== saidLast) { saidLast = m; if (m) note('said: ' + m); } })
      .observe(toastEl, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
    // the field to touch gets a name the test can find; a redraw may take it off, so it is put back
    const mark = (sel, name = 'kbtarget') => { const put = () => { const e = typeof sel === 'string' ? Q(sel) : sel(); if (e && e.getAttribute('aria-label') !== name) e.setAttribute('aria-label', name); }; put(); setInterval(put, 300); };
    note(diary.length ? 'start again: the page reloaded' : 'start');
    try { post({ op: 'phone' }).then(p => { if (p) { diary[0].phone = p; note('phone'); } }, () => {}); } catch (e) {}
    """

    /// Empties the app's data, as on a phone that has never opened it: one start whose script clears the page's
    /// storage, and the app is closed again. The script runs once the first screen is drawn, which on a slow
    /// machine is later than any fixed wait (three seconds were not enough on GitHub's Xcode 27 machine in the
    /// twentieth pass, and the three tests that start here then never saw setup). So the script says on the
    /// page's first button that it has run, and the test waits for that.
    private func emptied() {
        app = XCUIApplication()
        let script = """
            localStorage.clear();
            // said on a button a person could press right now: one that is on top at its own middle
            const onTop = b => { const r = b.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false;
              const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === b || b.contains(e)); };
            const b = [...document.querySelectorAll('button')].find(onTop);
            if (b) b.setAttribute('aria-label', 'kbemptied');
            """
        app.launchArguments = ["-dabbirEval", Data(script.utf8).base64EncodedString()]
        app.launch()
        if !element("kbemptied").waitForExistence(timeout: 40) { print("KB: the page did not say within 40 seconds that its data was emptied") }
        pause(2.5) // the emptied storage is written down a moment later
        app.terminate()
    }

    /// Starts the app and runs `js` in its page; `js` ends by marking the field to touch. Returns that field.
    private func open(_ name: String, _ js: String, extra: [String] = []) -> XCUIElement {
        app = XCUIApplication()
        let script = Self.prelude.replacingOccurrences(of: "NAME", with: name) + "\ntry {\n" + js + "\nnote('ready');\n} catch (e) { note('the script broke: ' + (e && e.message || e)); }"
        app.launchArguments = ["-dabbirEval", Data(script.utf8).base64EncodedString()] + extra
        app.launch()
        return element("kbtarget")
    }

    /// The field the page marked. A field that also has a written label is described as "that label, the mark",
    /// so the mark is looked for inside the description.
    private func element(_ label: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    private func found(_ field: XCUIElement, _ name: String) -> Bool {
        if field.waitForExistence(timeout: 40) { pause(0.6); return true }
        photo("k-\(name)-not-found"); tree(name)
        XCTFail("the page never showed the field for \(name)")
        return false
    }

    /// Waits for the keyboard after a touch on `field`. A touch that brings no keyboard is made once more, as a
    /// person does it, and said in the log: in one pass of some twenty the first touch on a sheet's field did not
    /// reach it on iOS 26 (the page saw no focus, and the photo shows the sheet up and the field untouched).
    private func keyboardUp(after field: XCUIElement) {
        var up = app.keyboards.firstMatch.waitForExistence(timeout: 8)
        if !up && field.exists {
            print("KB: the touch on the field brought no keyboard in 8 seconds; the field is touched once more")
            field.tap()
            up = app.keyboards.firstMatch.waitForExistence(timeout: 8)
        }
        // a new simulator may explain its keyboard first
        for label in ["Continue", "متابعة"] where app.buttons[label].exists { app.buttons[label].tap() }
        if !up { print("KB: no keyboard came up") }
        pause(1.2)
    }

    /// Presses a key of the keyboard on screen by what is written on it. A digit or the point is written
    /// differently from keyboard to keyboard: the first of these that is there. False if none is.
    private func press(oneOf candidates: [String]) -> Bool {
        for k in candidates where app.keyboards.keys[k].exists { app.keyboards.keys[k].tap(); pause(0.25); return true }
        print("KB: no key among \(candidates)")
        return false
    }

    /// A touch on an empty part of the screen, near the top: what a person does to put a picker away.
    private func away() { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.09)).tap() }

    /// Turns a picker's wheel as a finger does: a slow drag on the screen, at the place the wheel says it is, held a
    /// moment at its end so the wheel is not flung and stops two rows on in every pass. The wheel itself is not
    /// asked to swipe: on iOS 27 the phone says a wheel inside its glass picker has nothing visible to swipe on
    /// ("visible frame is empty") although it is on screen and says it can be touched, and that fails the test.
    private func turn(_ wheel: XCUIElement) {
        let f = wheel.frame, screen = app.frame
        guard f.width > 1, f.height > 1, screen.contains(CGPoint(x: f.midX, y: f.midY)) else {
            XCTFail("a wheel has no place on the screen to drag at: it says \(f)")
            return
        }
        let was = wheel.value as? String ?? ""
        let from = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX - screen.minX, dy: f.midY - screen.minY))
        from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -64)), withVelocity: .slow, thenHoldForDuration: 0.3)
        pause(0.8)
        let now = wheel.value as? String ?? ""
        if now == was { XCTFail("a drag on a wheel at \(Int(f.midX)), \(Int(f.midY)) did not turn it: it stays at \(was)") } else { print("KB: a wheel turned from \(was) to \(now)") }
    }

    /// Waits for the phone's file browser. The app has no bars of its own (it is one page), so a navigation bar,
    /// a tab bar or a search field over it is the browser's. The browser is another program that the phone
    /// starts, and its first start can be slow: on GitHub's Xcode 27 machine it was still an empty sheet after
    /// twelve seconds (twenty-second pass). So the wait is 45 seconds by the clock.
    private func filesUp() -> Bool {
        let began = Date()
        while Date().timeIntervalSince(began) < 45 {
            if app.navigationBars.count > 0 || app.tabBars.count > 0 || app.searchFields.count > 0 {
                let took = Int(Date().timeIntervalSince(began))
                if took > 12 { print("KB: the phone's file browser took \(took) seconds to come up") }
                return true
            }
            pause(0.5)
        }
        print("KB: the phone's file browser did not come up in 45 seconds")
        return false
    }

    /// Puts the file browser away without picking: its own "cancel", or the sheet pulled down.
    private func closeFiles() {
        // the browser's own "cancel", in its own bar: the page under it has buttons with words like these
        // ("تم" on a sheet), which the phone still lists and which cannot be pressed through the browser
        let words = NSPredicate(format: "label IN %@", ["Cancel", "إلغاء", "Close", "إغلاق"])
        let inBar = app.navigationBars.buttons.matching(words).firstMatch
        if inBar.exists && inBar.isHittable { inBar.tap(); return }
        if let other = app.buttons.matching(words).allElementsBoundByIndex.first(where: { $0.isHittable }) { other.tap(); return }
        print("KB: the file browser has no cancel button to press, it is pulled down instead")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.96)))
    }

    private func pause(_ seconds: TimeInterval) { Thread.sleep(forTimeInterval: seconds) }

    private func photo(_ name: String) {
        let shot = XCUIScreen.main.screenshot()
        do { try shot.pngRepresentation.write(to: Self.out.appendingPathComponent(name + ".png")) } catch { print("KB: could not write \(name): \(error)") }
        let kept = XCTAttachment(screenshot: shot); kept.name = name; kept.lifetime = .keepAlways; add(kept)
        // the keyboard is only looked for while the app is in front (a photo of the home screen has none of ours)
        guard app.state == .runningForeground else { print("KB: photo \(name), keyboard not looked for"); return }
        // One look at the screen as the phone describes it serves for both the keys and the plain piece under them.
        // (Asking for each by name looks five times, and a slow machine then spends minutes of a pass on it.)
        guard let all = try? app.snapshot() else { print("KB: photo \(name), keyboard not looked for (the phone gave no description of the screen)"); return }
        var keys: CGRect?, plain: CGRect?, said: String?, toolbars: [CGRect] = []
        var rest: [XCUIElementSnapshot] = [all]
        while let one = rest.popLast() {
            if one.elementType == .keyboard, keys == nil { keys = one.frame }
            if one.identifier == "underKeyboard" { plain = one.frame; said = one.value as? String; continue }
            if one.elementType == .toolbar { toolbars.append(one.frame); continue }
            rest.append(contentsOf: one.children.reversed())
        }
        // the bar over the keys (the "done" capsule and the arrows), as the phone lists it: a toolbar that ends
        // where the keyboard begins. The plain piece has to start at its top or above it.
        var bar: CGRect?
        if let k = keys {
            for t in toolbars where t.height > 20 && t.maxY <= k.minY + 4 && t.minY >= k.minY - 140 {
                if let highest = bar, highest.minY <= t.minY { continue }
                bar = t
            }
        }
        var line = "KB: photo \(name), keyboard \(keys == nil ? "down" : "up")\(underNote(name, keys: keys, plain: plain, bar: bar, screen: all.frame.height))"
        // what the keyboard told the piece, in order (test builds keep the last ten: see `note` in WebAppView.swift)
        if keys != nil, let said, !said.isEmpty { line += "; heard: \(said)" }
        print(line)
    }

    /// What the keyboard covers is plain (`UnderKeyboard` in WebAppView.swift): where that piece of background is
    /// in this photo, beside where the keys start. One line per photo goes to `under.txt` for the pass to judge:
    /// the name, the top of the keys (or "-" with no keyboard), the plain piece's top and bottom, the screen's
    /// height, and the top of the bar over the keys (or "-" if the phone lists none).
    private func underNote(_ name: String, keys: CGRect?, plain f: CGRect?, bar: CGRect?, screen: CGFloat) -> String {
        let n = { (v: CGFloat?) -> String in v.map { String(Int($0.rounded())) } ?? "-" }
        let line = [name, n(keys?.minY), n(f?.minY), n(f?.maxY), n(screen), n(bar?.minY)].joined(separator: "\t") + "\n"
        let file = Self.out.appendingPathComponent("under.txt")
        if let h = try? FileHandle(forWritingTo: file) { _ = try? h.seekToEnd(); try? h.write(contentsOf: Data(line.utf8)); try? h.close() } else { try? line.write(to: file, atomically: true, encoding: .utf8) }
        guard let keys else {
            guard let f, f.height > 1 else { return "" }
            return ", A PLAIN PIECE IS LEFT from \(Int(f.minY)) to \(Int(f.maxY))"
        }
        guard let f else { return ", nothing plain found under it" }
        let over = bar.map { ", the bar over them from \(Int($0.minY)) to \(Int($0.maxY))" } ?? ""
        return ", plain under it from \(Int(f.minY)) (the keys from \(Int(keys.minY))\(over), the screen ends at \(Int(screen)))"
    }

    /// How the phone describes the screen, for when a field or a picker is not where the test looked.
    private func tree(_ name: String) {
        try? app.debugDescription.write(to: Self.out.appendingPathComponent("tree-\(name).txt"), atomically: true, encoding: .utf8)
    }
}
