# Two small helpers for the iPhone simulator check in .github/workflows/preview.yml.
#   xcrun simctl list devices available -j | python3 dev/ui/simcheck.py device   -> the simulator to use (its id)
#   python3 dev/ui/simcheck.py check <folder>   -> reads what the walk left (info.txt, done.txt, *.png) and
#                                                   fails if the app did not come up as the approved screens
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
    bad = []
    if not info.get("app"): bad.append("the page did not find the phone")
    if info.get("store") is not True: bad.append("the page cannot keep data")
    if "قبل نبدأ" not in (seen.get("00-consent", {}).get("ob") or ""): bad.append("the first screen is not the consent page")
    if seen.get("11-today", {}).get("ob") is not None or seen.get("11-today", {}).get("view") != "#today": bad.append("the journey did not reach the today screen")
    if seen.get("17-paywall", {}).get("sheet") != "خطط دبّر": bad.append("the plans did not open")
    if done["errs"]: bad.append("page errors: " + " | ".join(done["errs"][:5]))
    shots = len([f for f in os.listdir(folder) if f.endswith(".png")])
    if shots < done["steps"]: bad.append("only %d of %d screenshots" % (shots, done["steps"]))
    if bad: sys.exit("Simulator check failed: " + "; ".join(bad))
    # the live server's AI is not part of the pass mark (it can be slow or out of credit), but say what it did
    note, food = seen.get("21-review", {}), seen.get("22-after-save", {})
    lines = ["Simulator check passed: %d screens, no page errors." % shots,
             "Live AI note: " + ("answered. " + note.get("text", "")[:160] if note.get("sheet") == "تأكد منها" else "NO ANSWER (the app said: %s)" % note.get("toast")),
             "Live AI food: " + ("answered. " + food.get("text", "")[:160] if food.get("sheet") == "راجع الحسبة" else "NO ANSWER (the app said: %s)" % food.get("toast"))]
    print("\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8").write("\n\n".join(lines) + "\n")

if __name__ == "__main__":
    device() if sys.argv[1] == "device" else check(sys.argv[2])
