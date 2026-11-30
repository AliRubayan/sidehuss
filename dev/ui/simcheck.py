# Small helpers for the iPhone simulator check in .github/workflows/preview.yml.
#   xcrun simctl list devices available -j | python3 dev/ui/simcheck.py device   -> the simulator to use (its id)
#   python3 dev/ui/simcheck.py check <folder>   -> reads what the walk left (info.txt, done.txt, *.png) and
#                                                   fails if the app did not come up as the approved screens
#   python3 dev/ui/simcheck.py keyboard <folder> [the test runner's log]
#                                                -> prints what the page saw while the keyboard photos were taken
#                                                   (kb-*.txt, written by ios/DabbirUITests/KeyboardShots.swift), and,
#                                                   given the runner's log, how the touch tests themselves ended. Never fails.
#   python3 dev/ui/simcheck.py person <folder>   -> reads what the two walks of a person's own app left (new-done.txt,
#                                                   back-done.txt): a new person starts empty, on their own data, and
#                                                   finds it again when the app is opened the second time
#   python3 dev/ui/simcheck.py linked <folder>   -> reads what the walk of the link to Health left (health-done.txt): linked
#                                                   from the steps sheet, Health's numbers on the day's tiles, none of
#                                                   them written down with the person's document, and gone when unlinked
#   python3 dev/ui/simcheck.py store <folder> <width>x<height> -> reads what the walk for the App Store's screenshots
#                                                   left (store-done.txt, s*.png): a person's own app, nothing of the
#                                                   six left-out things on it, no passing message in a photo, each
#                                                   photo of exactly the size Apple asks for (.github/workflows/store-shots.yml)
import json, os, re, struct, sys

def device(system=None, kind="phone", named=None):
    """The simulator a pass runs on. `system` is the iOS it must have ("18", "26", "27"); without it, the newest.
    `kind` "pad" is an iPad, where an iPhone app runs in a window of its own (Apple's reviewers try that too).
    `named` asks for one model by its exact name ("iPhone 17 Pro Max": the store's screenshots are of a given size)."""
    best, family = None, "iPad" if kind == "pad" else "iPhone"
    for runtime, devices in json.load(sys.stdin)["devices"].items():
        if "iOS" not in runtime: continue
        if system and ("iOS-%s-" % system) not in runtime + "-": continue
        for d in devices:
            n = d["name"]
            if not n.startswith(family) or not d.get("isAvailable", True): continue
            if named and n != named: continue
            parts = n.split()
            # an iPad: the plain one first. An iPhone: the usual size first (393 x 852), then any plain iPhone. Newest system first.
            score = (n.startswith("iPad (") or n == "iPad", False, runtime) if kind == "pad" else (n in ("iPhone 16", "iPhone 15", "iPhone 17"), len(parts) == 2 and parts[1].isdigit(), runtime)
            if best is None or score > best[0]: best = (score, d["udid"], n, runtime)
    if not best: sys.exit("no %s simulator%s on this machine" % (named or family, " with iOS " + system if system else ""))
    sys.stderr.write("simulator: %s (%s)\n" % (best[2], best[3].split(".")[-1]))
    print(best[1])

# The six things a person's own app leaves out until each works on a phone (app/build.py, section 23), as the
# walk script names them (dev/ui/sim.cjs), and what each is called here.
SIX = (("scan", "the barcode"), ("photo", "the timetable photo"), ("together", "study together"), ("challenges", "challenges"), ("mail", "the university email"), ("links", 'the list of "soon"'))

def outside(done, when):
    """The page must reach nothing but its own files (app/build.py, section 24): nothing refused on the way, and
    the address the walk asks for at its end refused by the page's own rule."""
    out, bad = done.get("outside") or {}, []
    if out.get("during"): bad.append("%s the page asked for something outside the app: %s" % (when, " | ".join(out["during"][:4])))
    # the rule's name for it differs between web views ("connect-src", or "default-src" where that is the line that applied)
    if out.get("probe") != "failed" or not any("outside.invalid" in x for x in out.get("refused") or []):
        bad.append("%s the page's own rule did not refuse an address outside the app (%s)" % (when, json.dumps(out, ensure_ascii=False)))
    return bad

def statement(done):
    """A bank statement in a PDF must be read by the page itself, with its rule in place: the walk hands the
    app's reader dev/ui/statement.pdf at its end (dev/ui/sim.cjs). Returns what is wrong, and what to say."""
    p = done.get("pdf")
    if p is None: return ["the walk did not try to read a PDF statement"], ""
    bad = []
    if p.get("error"): bad.append("the page could not read a PDF statement: %s" % p["error"])
    elif p.get("amounts") != "-18 -35.5 9000": bad.append("the page read the PDF statement's amounts as %r, not -18, -35.5 and 9000" % p.get("amounts"))
    if p.get("refused"): bad.append("reading a PDF statement, the page's own rule refused: %s" % " | ".join(p["refused"][:4]))
    where = "on the page itself (the web view gave its reader no worker)" if p.get("onPage") else "in a worker of its own"
    return bad, "A bank statement in a PDF was read by the app's own page, %s, in %s ms: its three lines with their amounts, and nothing asked of the page's rule. (The web view calls the page's address %s.)" % (where, p.get("ms"), p.get("origin"))

def check(folder):
    def read(name):
        p = os.path.join(folder, name + ".txt")
        return open(p, encoding="utf8").read() if os.path.exists(p) else None
    info, done, error = read("info"), read("done"), read("error")
    print("where the page runs:", info)
    if error: print("the walk script broke:", error)
    if not done: sys.exit("Simulator check failed: the walk did not finish.")
    done = json.loads(done); seen = done["seen"]; info = json.loads(info) if info else {}
    for name, what in seen.items(): print(name.ljust(20), json.dumps(what, ensure_ascii=False))
    calls, said, safe = done.get("calls", []), done.get("said", []), done.get("safe") or info.get("safe") or []
    print("what the server answered:")
    for c in calls: print("  %-18s %-10s %s in %d ms  %s" % (c.get("step"), c.get("path"), c.get("status"), c.get("ms", 0), (c.get("body") or "")[:200]))
    print("messages the app showed:")
    for step, msg in said: print("  %-18s %s" % (step, msg))
    print("notch and home bar, as the page sees them (top, right, bottom, left):", safe)
    bad = []
    if not info.get("app"): bad.append("the page did not find the phone")
    if info.get("store") is not True: bad.append("the page cannot keep data")
    if "قبل نبدأ" not in (seen.get("00-consent", {}).get("ob") or ""): bad.append("the first screen is not the consent page")
    if seen.get("11-today", {}).get("ob") is not None or seen.get("11-today", {}).get("view") != "#today": bad.append("the journey did not reach the today screen")
    if seen.get("17-paywall", {}).get("sheet") != "خطط دبّر": bad.append("the plans did not open")
    # every iPhone has a status bar: if the page sees none, its header sits under the clock
    if not safe or float(str(safe[0]).replace("px", "") or 0) < 20: bad.append("the page does not know where the status bar is (%s)" % safe)
    if seen.get("13-workout", {}).get("y", 0) != 0: bad.append("a tab opened part-way down (%s px) after the last one was scrolled" % seen["13-workout"]["y"])
    if done["errs"]: bad.append("page errors: " + " | ".join(done["errs"][:5]))
    # the test link shows everything the approved screens do
    offer = done.get("offer") or {}
    gone = [name for key, name in SIX if not offer.get(key)]
    if gone: bad.append("the test link no longer offers " + ", ".join(gone))
    bad += outside(done, "on the test link")
    wrong, read_pdf = statement(done); bad += wrong
    # the money tab's number boxes as this web view lays them out (build.py, section 25): four are two by two,
    # three are one line, and all are one width
    def boxes(name, want):
        b = seen.get(name, {}).get("boxes")
        tops = sorted(set(x[0] for x in b or []))
        if not b or [len([x for x in b if x[0] == y]) for y in tops] != want or max(x[1] for x in b) - min(x[1] for x in b) > 1:
            bad.append("the money tab's numbers are not %s (%s: %s)" % (" and ".join("%d on a line" % n for n in want), name, b))
    boxes("19a-money-accounts", [2, 2]); boxes("19c-money-bank", [3])
    shots = len([f for f in os.listdir(folder) if f.endswith(".png")])
    if shots < done["steps"]: bad.append("only %d of %d screenshots" % (shots, done["steps"]))
    if bad: sys.exit("Simulator check failed: " + "; ".join(bad))
    # the live server's AI is not part of the pass mark (it can be slow or out of credit), but say what it did
    note, food = seen.get("21-review", {}), seen.get("22-after-save", {})
    def server(path):
        c = [x for x in calls if x.get("path") == path]
        return "the server said %s: %s" % (c[-1].get("status"), (c[-1].get("body") or "")[:160]) if c else "the app never asked the server"
    lines = ["Simulator check passed: %d screens, no page errors." % shots,
             "Live AI note: " + ("answered. " + note.get("text", "")[:160] if note.get("sheet") == "تأكد منها" else "NO ANSWER (%s)" % server("note")),
             "Live AI food: " + ("answered. " + food.get("text", "")[:160] if food.get("sheet") == "راجع الحسبة" else "NO ANSWER (%s)" % server("ai/food"))]
    lines.append("The test link offers all the approved screens do (%s), and its page reached nothing outside the app: an outside address was refused by the page's own rule." % ", ".join(name for key, name in SIX))
    lines.append(read_pdf)
    rem = done.get("reminders") or {}
    if rem: lines.append("Reminders: the phone was asked %s time(s) at the end of setup, says %s, and was handed %s for the week (in a walk the phone's question is a stand-in)." % (rem.get("asked"), rem.get("state"), rem.get("count")))
    phone = info.get("phone") or {}
    if phone: lines.append("The phone's own pickers on this first launch: calendar %s, digits %s (the phone is set to %s, the app goes by %s)." % (phone.get("pickerCalendar"), phone.get("digits"), phone.get("phoneSaid") or "?", phone.get("locale")))
    if info.get("zone") and info.get("zone") != "Asia/Riyadh": lines.append("Note: the simulator's clock is on %s, so prayer times are shown in that zone, not Saudi time." % info.get("zone"))
    print("\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n\n".join(lines) + "\n")

def person(folder):
    def read(name):
        p = os.path.join(folder, name + ".txt")
        try: return json.loads(open(p, encoding="utf8").read()) if os.path.exists(p) else None
        except Exception as e: return {"errs": ["could not read %s: %s" % (name, e)], "seen": {}, "person": {}}
    new, back, lost = read("new-done"), read("back-done"), read("lost-done")
    for label, d in (("first launch", new), ("opened again", back), ("storage emptied", lost)):
        if not d: continue
        print(label + ":", json.dumps(d.get("person"), ensure_ascii=False))
        rem = dict(d.get("reminders") or {}); ids = rem.pop("ids", None) or []
        print("  reminders:", json.dumps(rem, ensure_ascii=False), "first:", ", ".join(ids[:3]))
        print("  widgets:", json.dumps(d.get("widgets"), ensure_ascii=False))
        for name, what in d.get("seen", {}).items():
            if not name.startswith("n0") and name != "n10-notify": print("  " + name.ljust(20), json.dumps(what, ensure_ascii=False))
        for step, msg in d.get("said", []): print("  said at %-18s %s" % (step, msg))
    bad = []
    if not new: bad.append("the first walk did not finish")
    if not back: bad.append("the second walk did not finish")
    if not lost: bad.append("the third walk (storage emptied) did not finish")
    a, b, c = (new or {}).get("person") or {}, (back or {}).get("person") or {}, (lost or {}).get("person") or {}
    if new:
        if a.get("error"): bad.append("the page could not be read: " + a["error"])
        if a.get("real") is not True: bad.append("the page was not told this is a person's own app (it shows the example data)")
        if a.get("key") != "dabbir.v1" or not a.get("own") or a.get("example"): bad.append("the data is not kept under the person's own key (%s, own %s, example %s)" % (a.get("key"), a.get("own"), a.get("example")))
        if not a.get("onboarded") or a.get("setupShown"): bad.append("the journey did not reach the first day")
        if a.get("sets") != 0 or (a.get("daysWithData") or 0) > 1: bad.append("a new person does not start empty (%s sets, %s days with data)" % (a.get("sets"), a.get("daysWithData")))
        if a.get("joined") != a.get("today"): bad.append("the day they joined was not kept (%s, today %s)" % (a.get("joined"), a.get("today")))
        if not a.get("ver") or a.get("ver").startswith("0.12"): bad.append("the profile shows the web app's version, not the app's (%s)" % a.get("ver"))
        week = (a.get("week") or "") + " " + json.dumps(new.get("seen", {}).get("n24a-week-plan", {}), ensure_ascii=False)
        if "متأخر" in week or "%" in (a.get("week") or ""): bad.append("on the first day the week is already judged: " + (a.get("week") or "").replace("\n", " | "))
        if a.get("water") != 0.5: bad.append("the glass of water was not logged (%s)" % a.get("water"))
        if a.get("kept") is not True: bad.append("the phone is not keeping its own copy of the data (app/keep.js did not run)")
        ra = new.get("reminders") or {}
        if ra.get("asked") != 1 or ra.get("state") != "on": bad.append("setup did not ask the phone about reminders exactly once (%s)" % json.dumps({k: ra.get(k) for k in ("asked", "state", "error")}))
        elif (ra.get("count") or 0) < 10 or not any(i.startswith("salah-") for i in ra.get("ids") or []) or not any(i.startswith("gym-") for i in ra.get("ids") or []): bad.append("after setup the phone was not handed the week's reminders (%s)" % ra.get("count"))
        if new.get("errs"): bad.append("page errors on the first launch: " + " | ".join(new["errs"][:5]))
        # nothing is offered that has nothing behind it on a phone yet, and the timetable is typed in
        offer = new.get("offer") or {}
        there = [name for key, name in SIX if offer.get(key)]
        if there: bad.append("a person's own app offers what does not work yet: " + ", ".join(there))
        if offer.get("chip") != "أضف جدول الجامعة": bad.append("the calendar does not offer to type the timetable in (%s)" % offer.get("chip"))
        bad += outside(new, "on the first launch")
    if back:
        if b.get("real") is not True: bad.append("opened again, the page shows the example data")
        if not b.get("onboarded") or b.get("setupShown"): bad.append("opened again, the app asks to set up from the start: the data was not kept")
        if b.get("water") != 0.5 or b.get("name") != a.get("name"): bad.append("opened again, what was entered is gone (water %s, name %s)" % (b.get("water"), b.get("name")))
        # the first screen of a second launch is drawn before the plans' layer loads: it must be drawn again with it
        if "باقي لك" not in (b.get("meter") or ""): bad.append("opened again, the first screen has no count of AI notes under the box (%r)" % b.get("meter"))
        if back.get("errs"): bad.append("page errors when opened again: " + " | ".join(back["errs"][:5]))
        if b.get("restored"): bad.append("opened again with nothing lost, yet the page was filled from the phone's copy (%s)" % ", ".join(b["restored"]))
        rb = back.get("reminders") or {}
        if rb.get("state") != "on" or (rb.get("count") or 0) < 10 or rb.get("asked"): bad.append("opened again, the week's reminders were not handed over, or the phone asked a second time (%s)" % json.dumps({k: rb.get(k) for k in ("asked", "state", "count", "error")}))
    if lost:
        # the web view's storage was emptied while the app was closed: the page starts with nothing of its own
        if "dabbir.v1" not in (c.get("restored") or []): bad.append("the storage was not emptied, or the phone's copy did not fill it (filled: %s)" % c.get("restored"))
        if not c.get("onboarded") or c.get("setupShown"): bad.append("with the storage emptied, the app asks to set up from the start: the phone's copy did not bring the data back")
        if c.get("water") != 0.5 or c.get("name") != a.get("name") or c.get("joined") != a.get("joined"): bad.append("with the storage emptied, what was entered is gone (water %s, name %s, joined %s)" % (c.get("water"), c.get("name"), c.get("joined")))
        if not c.get("consent"): bad.append("with the storage emptied, the consent that was given is gone")
        if "باقي لك" not in (c.get("meter") or ""): bad.append("with the storage emptied, the first screen has no count of AI notes (%r)" % c.get("meter"))
        if lost.get("errs"): bad.append("page errors after the storage was emptied: " + " | ".join(lost["errs"][:5]))
    # what the widgets read: the page hands its day over (app/widget.js) and the phone keeps it in the folder it shares
    # with its widgets. A build with no such folder cannot show this, and the line says so instead of passing it.
    wnote = ""
    for label, d in (("on the first launch", new), ("opened again", back), ("with the storage emptied", lost)):
        if not d: continue
        w = d.get("widgets") or {}; pg = w.get("page") or {}
        if not w or w.get("error"): bad.append("%s, the page did not hand its day to the widgets (%s)" % (label, w.get("error") or "nothing on the page to hand it over")); continue
        if not pg.get("set") or pg.get("day") != (d.get("person") or {}).get("today") or (pg.get("prayers") or 0) < 5 or not pg.get("lines"):
            bad.append("%s, what the page works out for the widgets is not this person's day (%s)" % (label, json.dumps(pg, ensure_ascii=False)[:200])); continue
        if not w.get("shared"): wnote = " The folder the app shares with its widgets is not there on this build, so what the widgets would read was not checked here."; continue
        same = w.get("read") and w.get("ready") and w.get("day") == pg.get("day") and w.get("prayers") == pg.get("prayers") and w.get("lines") == pg.get("lines") and w.get("now") == pg.get("first") and w.get("next")
        if not same: bad.append("%s, the widgets do not read what the page handed over (%s)" % (label, json.dumps(w, ensure_ascii=False)[:300]))
        elif d is new: wnote = " The widgets read the same day from the phone (next prayer: %s; now: «%s»; the day at %s%%)." % (w.get("next"), w.get("now"), w.get("percent"))
    for f in ("new-done-error.txt", "back-done-error.txt", "lost-done-error.txt"):
        if os.path.exists(os.path.join(folder, f)): bad.append("the walk script broke: " + open(os.path.join(folder, f), encoding="utf8").read()[:300])
    line = "A new person's app: FAILED: " + "; ".join(bad) if bad else "A new person's app passed: it starts empty on their own data (version %s), the first day judges nothing, what they entered is there when the app is opened again, and it is still there after the web view's storage is emptied (the phone's own copy). The phone was asked about reminders once and handed %s for the week. It offers none of the six things that do not work on a phone yet, and its page reached nothing outside the app.%s" % (a.get("ver"), (new.get("reminders") or {}).get("count"), wnote)
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")
    if bad: sys.exit(1)

def linked(folder):
    """صحة أبل in a person's own app (dev/ui/sim.cjs health), with the walk's stand-in for the Health app: a made-up
    fortnight of steps and nights and a weight every third day (healthStandIn in WebAppView.swift)."""
    p = os.path.join(folder, "health-done.txt")
    try: d = json.loads(open(p, encoding="utf8").read()) if os.path.exists(p) else None
    except Exception as e: d = {"errs": ["could not read health-done: %s" % e]}
    short = lambda x: json.dumps(x, ensure_ascii=False)[:200]
    bad = []
    if not d: bad.append("the walk did not finish")
    else:
        h = d.get("health") or {}
        b, l, u = h.get("before") or {}, h.get("linked") or {}, h.get("unlinked") or {}
        for name in ("before", "offer", "linked", "sleepSheet", "row", "unlinked"): print("  " + name.ljust(11), json.dumps(h.get(name), ensure_ascii=False))
        for step, msg in d.get("said", []): print("  said at %-18s %s" % (step, msg))
        if not b.get("available") or b.get("on"): bad.append("before the link the page did not see a Health app that is not linked yet (%s)" % short(b))
        if "صحة أبل" not in (h.get("offer") or ""): bad.append("the steps sheet did not offer the link (%r)" % h.get("offer"))
        if not l.get("on") or (l.get("behind") or 0) < 10: bad.append("the link did not come on with the fortnight (%s)" % short(l))
        else:
            tiles = l.get("tiles") or {}
            for k in ("steps", "sleep", "weight"):
                t = tiles.get(k)
                if not t or "صحة أبل" not in t[0] or not any(c.isdigit() for c in t[1]): bad.append("the %s tile does not show Health's number and say so (%s)" % (k, short(t)))
            if any(l.get("own") or [True]): bad.append("a number from Health became the day's own (%s)" % l.get("own"))
            if l.get("written"): bad.append("Health's numbers were written down with the person's document: " + ", ".join(l["written"]))
            if (l.get("writtenDays") or 0) > 1 or (l.get("pageDays") or 0) < 10: bad.append("%s days are written down and %s are on the page: the days Health brought should be on the page only" % (l.get("writtenDays"), l.get("pageDays")))
            if "صحة أبل" not in (h.get("sleepSheet") or ["", ""])[1]: bad.append("the sleep sheet does not say its number is Health's (%s)" % short(h.get("sleepSheet")))
            if "مربوطة" not in (h.get("row") or ""): bad.append("the profile's row does not say the link is on (%r)" % h.get("row"))
            if u.get("on") or u.get("behind") or (u.get("read") or [1])[0] is not None or u.get("pageDays") != u.get("writtenDays") or u.get("written"):
                bad.append("after unlinking, something of Health's is still there (%s)" % short(u))
        if d.get("errs"): bad.append("page errors: " + " | ".join(d["errs"][:5]))
    if os.path.exists(os.path.join(folder, "health-done-error.txt")): bad.append("the walk script broke: " + open(os.path.join(folder, "health-done-error.txt"), encoding="utf8").read()[:300])
    line = ("The link to Health: FAILED: " + "; ".join(bad)) if bad else (
        "The link to Health passed (with a stand-in for the Health app): offered in the steps sheet, %s days came, the three tiles show Health's numbers and say so, "
        "none of them is written down with the person's document (%s day written, %s on the page), and after unlinking they are gone." % (l.get("behind"), l.get("writtenDays"), l.get("pageDays")))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")
    if bad: sys.exit(1)

def reminders_seen(rows):
    """The touch test of the phone's real reminders (KeyboardShots.test8Notify): what its diary says happened."""
    said = [str(r.get("why") or "") for r in rows]
    def told(prefix):
        for w in said:
            if w.startswith(prefix + ": "):
                try: return json.loads(w[len(prefix) + 2:])
                except Exception: return {"unreadable": w[len(prefix) + 2:][:120]}
        return None
    before, after, one = told("before the question"), told("after the answer"), told("asked for one in 9 seconds")
    bad = []
    if not before: bad.append("the page never reached the last step of setup")
    elif before.get("real") is not True: bad.append("the test ran on the stand-in, not the phone's own reminders")
    elif before.get("state") != "ask": bad.append("before the question the phone already said %s" % before.get("state"))
    if not after:
        # which side did not answer: the touch, the page, or the phone (the test's page notes each step)
        pressed, asked = "the last step was pressed" in said, "the page asked the phone to ask" in said
        answered = next((w[len("the phone answered: "):] for w in said if w.startswith("the phone answered: ")), None)
        bad.append("the first day did not open: " + ("the touch on the last step never reached the page" if not pressed else "the page was pressed and did not ask the phone" if not asked
            else "the phone was asked and never answered" if answered is None else "the phone answered %s and the page stayed on the last step" % answered) if before else "the first day did not open after the phone's question")
    else:
        if after.get("state") != "on": bad.append("after the answer the phone says %s, not on" % after.get("state"))
        if (after.get("count") or 0) < 10: bad.append("the phone holds %s reminders after the page handed its week over" % after.get("count"))
    if not one or one.get("count") != 1: bad.append("the phone did not take the one reminder asked for a few seconds ahead (%s)" % one)
    if "told to go to workout" not in said: bad.append("touching the reminder did not tell the page which tab to open")
    elif "now on #workout" not in said: bad.append("the page was told to open the workout tab and did not")
    if "the page is hidden" not in said or "the page is on screen" not in said: bad.append("the page did not hear the app leave and come back (%s)" % ", ".join(w for w in said if w.startswith("the page is")))
    kinds = {}
    for i in (after or {}).get("ids") or []: kinds[i.split("-")[0]] = kinds.get(i.split("-")[0], 0) + 1
    line = ("Reminders on the simulator: FAILED: " + "; ".join(bad)) if bad else (
        "Reminders on the simulator passed: the phone asked and was allowed, took %s reminders for the week (%s), rang for one sent a few seconds ahead, and touching it opened the app on the workout tab." % (
            after.get("count"), ", ".join("%s %s" % (v, k) for k, v in sorted(kinds.items()))))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")
    # the end of the same test: a question with two buttons, answered on the notification without opening the app
    asked, reached = told("asked for a question in 9 seconds"), next((w for w in said if w.startswith("the answer reached the day: ")), None)
    held = told("after the button") or {}
    if asked is None: line = "A question's buttons on the simulator: not reached (the first reminder was not touched, so the page never asked for the question)."
    elif asked.get("count") != 1: line = "A question's buttons on the simulator: FAILED: the phone did not take the question (%s)" % asked
    elif not reached: line = "A question's buttons on the simulator: FAILED: the page never said whether the answer reached the day"
    elif not reached.startswith("the answer reached the day: true"): line = "A question's buttons on the simulator: FAILED: «تمرّنت» was not pressed on the notification, or the answer did not reach the day (%s)" % reached
    else: line = "A question's buttons on the simulator passed: «تمرّنت» was pressed on the notification with the app closed, and back in the app the day has it (%s; the phone holds %s answers still to hand over)." % (
        reached.split(", and ", 1)[-1], held.get("answers"))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def signin_seen(rows):
    """The touch test of the phone's own sign-in (KeyboardShots.test8SignIn). A simulator has no Apple account, so
    the most that can be seen is that the press reaches the phone and the page deals with Apple's answer."""
    said = [str(r.get("why") or "") for r in rows]
    answer = next((w[len("the phone answered: "):] for w in said if w.startswith("the phone answered: ")), None)
    try: got = json.loads(answer) if answer else None
    except Exception: got = {"unreadable": answer[:120]}
    then = next((w for w in said if w.startswith("then: ")), "")
    words = [w[6:] for w in said if w.startswith("said: ")]
    bad = []
    if "the phone asks Apple itself: true" not in said: bad.append("the page was not told that the phone signs in (window.__SIGNIN)")
    elif "the phone was asked to sign in" not in said: bad.append("the press on the Apple button did not reach the phone")
    elif got is None: bad.append("the phone never answered the page")
    elif got.get("ok") is True: bad.append("the simulator signed someone in, which it cannot: " + answer[:160])
    else:
        if "step 0" not in then or "signed in false" not in then: bad.append("after Apple could not, the page did not stay signed out on the first step (%s)" % then)
        if got.get("code") != "canceled" and not any("ما قدرنا ندخلك" in w or "ما فيه نت" in w for w in words): bad.append("the page said nothing when sign-in failed (%s)" % " | ".join(words))
    line = ("Sign in on the simulator: FAILED: " + "; ".join(bad)) if bad else (
        "Sign in on the simulator passed: the press reached the phone, Apple could not sign anyone in here (%s%s), and the page stayed on the first step%s." % (
            got.get("code"), ", " + got["why"] if got.get("why") else "", " and said: " + words[-1] if words else ""))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def health_seen(rows):
    """The touch test of the link to Health (KeyboardShots.test8Health). A simulator's Health app holds nothing, so the
    most that can be seen is that the phone's own sheet of switches comes up when the offer is touched (it only does
    for an app that carries Apple's permission to read Health and says why), and that the page then takes the link
    as on, with nothing to show yet. The phone gives its sheet about ten seconds to come up and then answers that it
    could not link; the test presses the offer again when that happens, as the page says to. So the answer that counts
    is the last one, and the ones before it are told beside the verdict."""
    said = [str(r.get("why") or "") for r in rows]
    answers = [w[len("the phone answered: "):] for w in said if w.startswith("the phone answered: ")]
    asked = said.count("the page asked the phone to link")
    # the answer to the last press is the one that counts; a last press with no answer after it has none
    answer = answers[asked - 1] if asked and len(answers) >= asked else None
    earlier = answers[:asked - 1] if asked > 1 else []
    again = "the offer was pressed %d times, and at the first%s the phone answered without showing its sheet (%s)" % (
        asked, "" if len(earlier) == 1 else " %d" % len(earlier), "; ".join(sorted(set(a[:90] for a in earlier)))) if earlier else ""
    try: got = json.loads(answer) if answer else None
    except Exception: got = {"unreadable": answer[:120]}
    then = next((w for w in said if w.startswith("then: ")), "")
    words = [w[6:] for w in said if w.startswith("said: ")]
    bad = []
    if not any(w.startswith("a person's own app: true, set up: true, the page has the link: true") for w in said):
        bad.append("the app was not opened as a person's own and set up, with the link in the page (%s)" % next((w for w in said if w.startswith("a person's own app")), "nothing said"))
    elif "the phone has a Health app: true, linked: false" not in said: bad.append("the page did not hear from the phone that there is a Health app, not linked yet (%s)" % next((w for w in said if w.startswith("the phone has")), "nothing said"))
    elif "the page asked the phone to link" not in said: bad.append("the touch on the offer did not reach the phone")
    elif got is None: bad.append("the phone never answered the page: its sheet of switches did not come up, or was not answered" + ("; " + again if again else ""))
    elif not got.get("on"): bad.append("the phone could not link (%s)%s%s" % (answer[:160], ", and the page said: " + words[-1] if words else "", "; " + again if again else ""))
    elif "linked true" not in then: bad.append("the page did not take the link as on (%s)" % (then or "nothing said after the answer"))
    line = ("Health on the simulator: FAILED: " + "; ".join(bad)) if bad else (
        "Health on the simulator passed: the offer was touched, the phone's own sheet was answered, and the page took the link as on (%s)%s.%s" % (
            then[6:], ", saying: " + words[-1] if words else "", " " + again[0].upper() + again[1:] + "." if again else ""))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def plans_seen(rows):
    """The touch test of the plans (KeyboardShots.test8Plans). The simulator's App Store has none of our plans to
    sell, so the most that can be seen is that the phone says which plan the person is on, that the press reaches
    the phone, and that the page says what the phone answered."""
    said = [str(r.get("why") or "") for r in rows]
    after = lambda start: next((w[len(start):] for w in said if w.startswith(start)), None)
    def read(text):
        try: return json.loads(text) if text else None
        except Exception: return {"unreadable": text[:120]}
    opened, answer = after("the plan as the app opened: "), after("the phone answered: ")
    first, got, then = read(opened), read(answer), after("then: ") or ""
    words = [w[6:] for w in said if w.startswith("said: ")]
    bad = []
    if "the App Store sells the plans: true" not in said: bad.append("the page was not told that the App Store sells the plans (window.__STORE)")
    elif first is None: bad.append("the phone did not say which plan the person is on as the app opened (%s)" % (after("the phone could not say the plan: ") or "no answer in ten seconds"))
    elif after("the phone was asked to buy: ") is None: bad.append("the press on the plans' button did not reach the phone")
    elif got is None: bad.append("the phone never answered the page")
    elif got.get("ok") is True: bad.append("the simulator sold a plan, which it cannot: " + answer[:160])
    else:
        if first.get("tier") != "free": bad.append("the phone said the person is on %s, on a simulator that has bought nothing" % first.get("tier"))
        if "plan free" not in then or "plans open" not in then: bad.append("after the App Store could not sell, the page did not stay on the free plan with the plans open (%s)" % then)
        if got.get("code") != "canceled" and not any("الاشتراك مو متوفر" in w or "ما تم الاشتراك" in w or "الدفع ينتظر" in w for w in words): bad.append("the page said nothing when the purchase did not happen (%s)" % " | ".join(words))
    line = ("Plans on the simulator: FAILED: " + "; ".join(bad)) if bad else (
        "Plans on the simulator passed: the phone says the plan as the app opens (%s), the press on the plans' button reached it (%s), the App Store had nothing to sell here (%s), and the page kept the plans open%s." % (
            first.get("tier"), after("the phone was asked to buy: "), got.get("code"), " and said: " + words[-1] if words else ""))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def files_picked(rows, restore):
    """The touch test of the phone's own file browser (KeyboardShots.test7PickFile): a press on "ارفع كشف الحساب"
    brings it up, the statement put in the simulator's Files is picked there by touch, and the money tab shows its
    three lines. Then "استرجع نسخة" brings it up again, and closing it changes nothing."""
    said = [str(r.get("why") or "") for r in rows]
    after = lambda start, rows=said: next((w[len(start):] for w in rows if w.startswith(start)), None)
    bad = []
    asked, gave, then = after("the phone was asked for a file of: "), after("the phone gave a file: "), after("then: ")
    if "the money tab asks for a statement" not in said: bad.append("the money tab had no button for a statement (%s)" % (after("the money tab ") or "nothing noted"))
    elif asked is None: bad.append("the press on the statement button did not ask the phone for a file")
    elif "pdf" not in asked or "image" in asked: bad.append("the phone was asked for the wrong kinds of file (%s)" % asked)
    elif gave is None: bad.append("no file came back from the phone's browser" + (" (the phone gave no file)" if "the phone gave no file" in said else ""))
    elif not gave.startswith("statement.pdf"): bad.append("another file came back (%s)" % gave)
    elif then is None or "-18 -35.5 9000" not in then: bad.append("the money tab did not show the statement's three lines (%s)" % then)
    said2 = [str(r.get("why") or "") for r in restore]
    asked2 = after("the phone was asked for a file of: ", said2)
    if asked2 is None: bad.append("the press on the restore row did not ask the phone for a file")
    elif "json" not in asked2: bad.append("restore asked the phone for the wrong kind of file (%s)" % asked2)
    if after("the phone gave a file: ", said2): bad.append("closing the browser gave restore a file")
    then2 = after("then: ", said2)
    line = ("The phone's file browser: FAILED: " + "; ".join(bad)) if bad else (
        "The phone's file browser passed: a touch on the statement button asked the phone for %s, %s was picked there by touch, and the money tab showed its three lines. A touch on restore asked for %s%s." % (
            asked, gave, asked2, ", and closing the browser left the page as it was (%s)" % then2 if then2 else ""))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

# The App Store's screenshots, in the order they are shown there. The second is taken only when the AI answers.
STORE_SHOTS = ("s1-today", "s2-note", "s3-workout", "s4-calendar", "s5-focus", "s6-progress", "s7-money", "s8-helper")
# the plans page with each plan picked: the photo App Store Connect asks for with each subscription, for its reviewer
PLAN_SHOTS = ("p1-plus", "p2-pro")

def store(folder, size):
    """What the walk for the store's screenshots left: fails if a photo is missing, of another size than Apple
    asks for, or shows something a person's own app does not have."""
    want = tuple(int(x) for x in size.lower().split("x"))
    try: done = json.load(open(os.path.join(folder, "store-done.txt"), encoding="utf-8"))
    except Exception as e: sys.exit("Store screenshots failed: the walk did not finish (%s)" % e)
    bad, seen, me, found = [], done.get("seen") or {}, done.get("person") or {}, done.get("store") or {}
    if done.get("errs"): bad.append("page errors: " + " | ".join(done["errs"][:3]))
    if not (me.get("real") and me.get("key") == "dabbir.v1" and me.get("onboarded")): bad.append("not a person's own app: %s" % json.dumps(me, ensure_ascii=False)[:200])
    offered = [what for key, what in SIX if (done.get("offer") or {}).get(key)]
    if offered: bad.append("the screens offered " + ", ".join(offered))
    taken = []
    for name in STORE_SHOTS + PLAN_SHOTS:
        path = os.path.join(folder, name + ".png")
        if not os.path.exists(path):
            if name != "s2-note": bad.append(name + ": no photo")
            continue
        with open(path, "rb") as f: head = f.read(26)
        got = struct.unpack(">II", head[16:24]) if head[:8] == b"\x89PNG\r\n\x1a\n" else None
        if got != want: bad.append("%s is %s, not %d x %d" % (name, "%d x %d" % got if got else "not a PNG", want[0], want[1]))
        if (seen.get(name) or {}).get("toast"): bad.append("%s has a passing message on it: %s" % (name, seen[name]["toast"]))
        taken.append(name)
    plans = [n for n in taken if n in PLAN_SHOTS]; taken = [n for n in taken if n not in PLAN_SHOTS]
    note = "The note sorted by the AI is among them." if "s2-note" in taken else "The note sorted by the AI was not taken (%s)." % (found.get("note") or "no word")
    if bad: sys.exit("Store screenshots failed: " + "; ".join(bad))
    print("Store screenshots passed: %d photos of %d x %d from a person's own app with sample data, none of the six left-out things on any screen, and no passing message in any photo. With them, %d photos of the plans page for the subscriptions' reviewer. %s The money tab read: %s" % (len(taken), want[0], want[1], len(plans), note, (found.get("money") or "")[:160]))

def tests_seen(log):
    """How the touch tests themselves ended, from the test runner's own log, in one line of plain words. The step that
    runs them never fails the job, so a test that failed (a touch that could not be made, a field that never showed)
    would otherwise be one line of the runner's among hundreds, under a green job. A test that started and has no end
    in the log is told too: the step ran out of time on it."""
    try: text = open(log, encoding="utf8", errors="replace").read()
    except Exception: return
    started = []
    for n in re.findall(r"^Test Case '-\[\S+ (\w+)\]' started", text, re.M):
        if n not in started: started.append(n)
    if not started: return   # no test started: said below, as DID NOT RUN
    ended = dict(re.findall(r"^Test Case '-\[\S+ (\w+)\]' (passed|failed) \(", text, re.M))
    why = {}
    for n, words in re.findall(r"error: -\[\S+ (\w+)\] : ([^\n]*)", text): why.setdefault(n, words.strip()[:220])
    bad = ["%s (%s)" % (n, why.get(n, "the runner gave no reason")) for n in started if ended.get(n) == "failed"]
    bad += ["%s (started, and the log has no end for it)" % n for n in started if n not in ended]
    line = ("Touch tests on the simulator: FAILED: %d of %d did not run to a good end: %s" % (len(bad), len(started), "; ".join(bad))) if bad else (
        "Touch tests on the simulator: all %d ran to their end with no failure of their own. What each found is said below." % len(started))
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def keyboard(folder, log=None):
    if log: tests_seen(log)
    names = sorted(f for f in os.listdir(folder) if f.startswith("kb-") and f.endswith(".txt")) if os.path.isdir(folder) else []
    photos = sorted(f for f in os.listdir(folder) if f.startswith("k") and f.endswith(".png")) if os.path.isdir(folder) else []
    print("keyboard photos: %d (%s)" % (len(photos), ", ".join(p[:-4] for p in photos)))
    # no test left a word: the touch tests did not run at all (their runner stopped before the first, or the step ran
    # out of time). Said in so many words, because the step itself never fails and the job stays green.
    if not names: print("Touch tests on the simulator: DID NOT RUN: no test left a word, so nothing below was tried by a touch on this system (Health, reminders, a question's buttons, plans, sign in)")
    for f in names:
        try: rows = json.loads(open(os.path.join(folder, f), encoding="utf8").read())
        except Exception as e: print(f, "could not be read:", e); continue
        print("%s  (page %s px tall; language %s, calendar %s)" % (f[3:-4], rows[0].get("innerH") if rows else "?", rows[0].get("lang") if rows else "?", rows[0].get("cal") if rows else "?"))
        # what the phone's own pickers go by (PhoneFormat.report, test builds)
        if rows and rows[0].get("phone"): print("  the phone: " + json.dumps(rows[0]["phone"], ensure_ascii=False, sort_keys=True))
        last = None
        for r in rows:
            # "slid" is how far the phone moved the page up for the keyboard; the strip under the clock should have come down by the same
            # "tab bar" is said only while the page knows the keyboard is up: it should then be hidden
            line = "  %-13s page shows %s of %s px, slid %s (strip %s), scrolled %s%s | field %s at %s..%s %s | holds %s%s%s%s%s" % (
                r.get("why"), r.get("vvH"), r.get("docH") or r.get("innerH"), r.get("vvTop"), r.get("strip"), r.get("y"), ", tab bar " + str(r.get("tabs")) if r.get("keys") else "",
                r.get("field") or "-", r.get("top"), r.get("bottom"),
                {True: "IN VIEW", False: "HIDDEN", None: ""}[r.get("inView")], json.dumps(r.get("value") or "", ensure_ascii=False),
                " | picked " + r["sel"] if r.get("sel") else "",
                " | words " + json.dumps(r["words"], ensure_ascii=False) if r.get("words") is not None else "",
                " | key " + r["key"] if r.get("key") else "", " | sheet " + r["sheet"] if r.get("sheet") else "")
            if line[15:] != last: print("  %6.1fs%s" % (r.get("t", 0) / 1000.0, line))
            last = line[15:]
        if f == "kb-notify.txt": reminders_seen(rows)
        if f == "kb-signin.txt": signin_seen(rows)
        if f == "kb-plans.txt": plans_seen(rows)
        if f == "kb-health.txt": health_seen(rows)
        if f == "kb-files.txt":
            try: restore = json.loads(open(os.path.join(folder, "kb-restore.txt"), encoding="utf8").read())
            except Exception: restore = []
            files_picked(rows, restore)
    under_seen(os.path.join(folder, "under.txt"))
    # a field the test could not find: how the phone described the screen's text fields
    for f in sorted(x for x in os.listdir(folder) if x.startswith("tree-") and x.endswith(".txt")) if os.path.isdir(folder) else []:
        if "files" in f: files_seen(os.path.join(folder, f)); continue
        lines = [l.strip() for l in open(os.path.join(folder, f), encoding="utf8", errors="replace") if any(k in l for k in ("TextField", "SearchField", "kbtarget", "kbnext", "Picker", "Key,", "Activity", "Sheet") + (("Alert", "Button", "Notification", "StaticText", "Switch", "Cell") if "notify" in f or "signin" in f or "plans" in f or "health" in f else ()))]
        print("%s: %d lines about fields, pickers, keys and sheets" % (f, len(lines)))
        # the first lines are enough to see a field. The Health sheet is the exception: the page under it is read
        # with it and comes first, so the page's own lines (the phone marks each as focused) are left out and the
        # sheet's are printed whole
        if "health" in f:
            own = [l for l in lines if ", Focused" not in l]
            if len(own) < len(lines): print("    (%d lines of the page under the sheet are left out)" % (len(lines) - len(own)))
            for l in own: print("    " + l[:220])
        else:
            for l in lines[:14]: print("    " + l[:220])

def under_seen(path):
    """What the keyboard covers is plain (UnderKeyboard in WebAppView.swift): a piece of the app's background from the
    keyboard's top edge to the bottom of the screen, so the glass keyboard of iOS 26 shows nothing of the page.
    The touch tests note, for every photo, where the keys start and where that piece is (under.txt: name, top of
    the keys or "-", the piece's top and bottom, the screen's height). With the keyboard up the piece must start
    at the keys or above them and reach the bottom of the screen. Above them, because the bar over the keys and
    the row of suggestions are part of the keyboard but not of what the test calls its keys: together 89 points
    on iOS 18 and 112 on iOS 26, so up to 140 is taken as the keyboard's own. With the keyboard down the piece
    must have no height (the phone may then not list it at all).
    The bar over the keys (the "done" capsule and the arrows) is judged by itself where the phone lists it (a sixth
    number, its top): the piece must start at the bar's top or above it. On iOS 27 the keyboard has been seen to
    say its size without the bar, and a piece that goes by that alone starts 44 points above the keys, which the
    allowance above lets through while the page shows through the bar's glass (the twenty-third pass).
    A piece left over the page after the keyboard has gone is the one thing here that stops the upload to the
    test link (under-left.txt, read by preview.yml): it would cover the lower part of every screen."""
    if not os.path.exists(path): return
    rows = [l.rstrip("\n").split("\t") for l in open(path, encoding="utf8") if l.strip()]
    num = lambda v: int(v) if v not in ("-", "") else None
    up, bad, tops, left, bars = 0, [], [], [], 0
    for r in rows:
        if len(r) < 5: continue
        name, keys, top, bottom, screen = r[0], num(r[1]), num(r[2]), num(r[3]), num(r[4])
        bar = num(r[5]) if len(r) > 5 else None
        if keys is None:   # (a piece with no height may not be listed by the phone at all)
            if top is not None and bottom is not None and bottom - top > 1: left.append("%s: no keyboard, but the piece is still there (%d to %d)" % (name, top, bottom))
            continue
        if top is None: bad.append("%s: nothing plain was found under the keyboard" % name); continue
        up += 1; tops.append(keys - top)
        if bar is not None: bars += 1
        if bar is not None and top > bar + 1: bad.append("%s: the piece starts at %d, below the top of the bar over the keys (%d), so the page shows through the bar" % (name, top, bar))
        elif top > keys + 1: bad.append("%s: the piece starts at %d, below the top of the keys (%d)" % (name, top, keys))
        elif keys - top > 140: bad.append("%s: the piece starts at %d, %d points above the keys (%d)" % (name, top, keys - top, keys))
        elif screen and bottom < screen - 1: bad.append("%s: the piece ends at %d, above the bottom of the screen (%d)" % (name, bottom, screen))
    if left: open(os.path.join(os.path.dirname(path), "under-left.txt"), "w", encoding="utf8").write("\n".join(left) + "\n")
    bad = left + bad
    line = ("Under the keyboard: FAILED: " + "; ".join(bad[:8])) if bad else (
        "Under the keyboard passed: in %d photos with the keyboard up the page is covered from the keyboard's top edge to the bottom of the screen (the plain piece starts %s), and in %d photos without a keyboard nothing is covered. %s" % (
            up, "at the top of the keys" if max(tops) <= 1 else "%s points above the keys, where the bar and the suggestions over them are" % ("%d to %d" % (min(tops), max(tops)) if min(tops) != max(tops) else str(tops[0])), len(rows) - up,
            "The phone lists the bar over the keys in %d of them, and the piece starts at the bar's top or above it in each." % bars if bars else "The phone lists no bar over the keys in any of them, so the bar is not judged by itself.")) if up else "Under the keyboard: no photo had a keyboard up."
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n" + line + "\n")

def files_seen(path):
    """The phone's file browser over the app, as the phone describes it: everything that is not the app's own page
    (the page is one web view, and what is inside it is left out)."""
    out, inside = [], None
    for l in open(path, encoding="utf8", errors="replace"):
        depth = len(l) - len(l.lstrip(" "))
        if inside is not None and depth > inside: continue
        inside = depth if "WebView," in l else None
        if any(k in l for k in ("NavigationBar", "TabBar", "Button", "Cell", "StaticText", "SearchField", "CollectionView", "Table", "Sheet", "Alert", "Other,")) and ("label:" in l or "identifier:" in l or "Bar" in l):
            out.append(l.strip())
    print("%s: %d things on screen that are not the app's page" % (os.path.basename(path), len(out)))
    for l in out[:60]: print("    " + l[:200])

if __name__ == "__main__":
    device(sys.argv[2] if len(sys.argv) > 2 else None, sys.argv[3] if len(sys.argv) > 3 else "phone", sys.argv[4] if len(sys.argv) > 4 else None) if sys.argv[1] == "device" else store(sys.argv[2], sys.argv[3]) if sys.argv[1] == "store" else keyboard(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None) if sys.argv[1] == "keyboard" else person(sys.argv[2]) if sys.argv[1] == "person" else linked(sys.argv[2]) if sys.argv[1] == "linked" else check(sys.argv[2])
