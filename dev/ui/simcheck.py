# Small helpers for the iPhone simulator check in .github/workflows/preview.yml.
#   xcrun simctl list devices available -j | python3 dev/ui/simcheck.py device   -> the simulator to use (its id)
#   python3 dev/ui/simcheck.py check <folder>   -> reads what the walk left (info.txt, done.txt, *.png) and
#                                                   fails if the app did not come up as the approved screens
#   python3 dev/ui/simcheck.py keyboard <folder> -> prints what the page saw while the keyboard photos were taken
#                                                   (kb-*.txt, written by ios/DabbirUITests/KeyboardShots.swift). Never fails.
import json, os, sys

def device():
    best = None
    for runtime, devices in json.load(sys.stdin)["devices"].items():
        if "iOS" not in runtime: continue
        for d in devices:
            n = d["name"]
            if not n.startswith("iPhone") or not d.get("isAvailable", True): continue
            # the usual size first (393 x 852), then any plain iPhone, newest system first
            parts = n.split()
            score = (n in ("iPhone 16", "iPhone 15", "iPhone 17"), len(parts) == 2 and parts[1].isdigit(), runtime)
            if best is None or score > best[0]: best = (score, d["udid"], n, runtime)
    if not best: sys.exit("no iPhone simulator on this machine")
    sys.stderr.write("simulator: %s (%s)\n" % (best[2], best[3].split(".")[-1]))
    print(best[1])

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
    phone = info.get("phone") or {}
    if phone: lines.append("The phone's own pickers on this first launch: calendar %s, digits %s (the phone is set to %s, the app goes by %s)." % (phone.get("pickerCalendar"), phone.get("digits"), phone.get("phoneSaid") or "?", phone.get("locale")))
    if info.get("zone") and info.get("zone") != "Asia/Riyadh": lines.append("Note: the simulator's clock is on %s, so prayer times are shown in that zone, not Saudi time." % info.get("zone"))
    print("\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n\n".join(lines) + "\n")

def keyboard(folder):
    names = sorted(f for f in os.listdir(folder) if f.startswith("kb-") and f.endswith(".txt")) if os.path.isdir(folder) else []
    photos = sorted(f for f in os.listdir(folder) if f.startswith("k") and f.endswith(".png")) if os.path.isdir(folder) else []
    print("keyboard photos: %d (%s)" % (len(photos), ", ".join(p[:-4] for p in photos)))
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
    # a field the test could not find: how the phone described the screen's text fields
    for f in sorted(x for x in os.listdir(folder) if x.startswith("tree-") and x.endswith(".txt")) if os.path.isdir(folder) else []:
        lines = [l.strip() for l in open(os.path.join(folder, f), encoding="utf8", errors="replace") if any(k in l for k in ("TextField", "SearchField", "kbtarget", "kbnext", "Picker", "Key,", "Activity", "Sheet"))]
        print("%s: %d lines about fields, pickers, keys and sheets" % (f, len(lines)))
        for l in lines[:14]: print("    " + l[:220])

if __name__ == "__main__":
    device() if sys.argv[1] == "device" else keyboard(sys.argv[2]) if sys.argv[1] == "keyboard" else check(sys.argv[2])
