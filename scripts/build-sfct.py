"""Import the SFDA Saudi Food Composition Tables (SFCT 2026, English edition) into data/foods-sa.json.

  pdftotext -layout SFCT-E.pdf all.txt      # PDF: https://www.sfda.gov.sa/sites/default/files/2026-04/SFCT-E.pdf
  python3 scripts/build-sfct.py all.txt && python3 scripts/build-foods.py

Pairs each "Recipe Name" with its nutrient table (per 100 g + full recipe), maps dishes to Arabic
names via scripts/sfct-map.py, checks kcal against Atwater (4p+9f+4c+2fibre) and fixes source
kJ/kcal mix-ups, then replaces the older study/estimate entries listed in REPLACES.
"""
import re, json, sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
exec(open(os.path.join(HERE, "sfct-map.py"), encoding="utf-8").read())
L = open(sys.argv[1], encoding="utf-8").read().split("\n")
recs = []; i = 0
while i < len(L):
    if L[i].strip() == "Recipe Name":
        j = i + 1
        while not L[j].strip(): j += 1
        serv = None
        for k in range(j, j + 6):
            mm = re.search(r"Approximately\s+(\d+)", L[k])
            if mm: serv = int(mm.group(1)); break
        def g(lab):
            for k in range(i, i + 400):
                s = L[k].strip()
                if s.startswith(lab): return re.findall(r"[-\d.]+", s[len(lab):][:40])[:2]
        recs.append(dict(en=re.sub(r"\s{2,}.*", "", L[j].strip()), serv=serv, kcal=g("Energy (kcal)"), p=g("Total Protein"),
                         f=g("Total Fat"), ca=g("Available Carbohydrates"), fib=g("Total Dietary Fibre")))
        i = j
    i += 1
assert len(recs) == len(M), (len(recs), len(M))
num = lambda v: None if v in (None, "-") else float(v)
SFCT = []
for r, (fid, ar, cat) in zip(recs, M):
    k, p, f, ca, fib = num(r["kcal"][0]), num(r["p"][0]), num(r["f"][0]), num(r["ca"][0]), num(r["fib"][0]) or 0
    kfull = num(r["kcal"][1])
    if ca is None: ca = max(0, round((k - 4*p - 9*f - 2*fib) / 4, 1))
    at = 4*p + 9*f + 4*ca + 2*fib
    if abs(at - k) / k > 0.15:
        print("fix kcal", fid, k, "->", round(at)); kfull = kfull / k * at if kfull else None; k = round(at)
    tot = kfull / k * 100 if kfull and k else None
    sg = round(tot / r["serv"]) if tot and r["serv"] else None
    pp = []
    if cat == "R": pp.append({"n": "صحن", "g": 350})
    if cat == "B": pp += [{"n": "زبدية", "g": 250}, {"n": "صحن", "g": 350}]
    if fid in ("kunafa", "kunafa-cream", "kunafa-melon", "labaniyah"): pp.insert(0, {"n": "قطعة", "g": 100})
    if fid == "mushabbak": pp.insert(0, {"n": "قطعة", "g": 40})
    if fid in PIECE: pp += [{"n": "حبة", "g": PIECE[fid]}, {"n": "قطعة", "g": PIECE[fid]}]
    if sg and 80 <= sg <= 700: pp.append({"n": "حصة", "g": sg})
    SFCT.append({"id": fid, "ar": ar, "en": r["en"] + " (SFDA recipe)", "unit": "100 غ", "g": 100, "kcal": round(k), "p": p,
                 "c": round(ca, 1), "f": f, "src": "هيئة الغذاء والدواء 2026",
                 "url": "https://www.sfda.gov.sa/sites/default/files/2026-04/SFCT-E.pdf", "est": False, **({"pp": pp} if pp else {})})
path = os.path.join(ROOT, "data", "foods-sa.json")
F = json.load(open(path, encoding="utf-8")); sid = {s["id"] for s in SFCT}
keep = [x for x in F if x["id"] not in REPLACES and x["id"] not in sid]
taken = {a for s in SFCT for a in s["ar"]}
for x in keep: x["ar"] = [a for a in x["ar"] if a not in taken]
json.dump(keep + SFCT, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(SFCT), "SFDA dishes;", len(keep) + len(SFCT), "foods total")
