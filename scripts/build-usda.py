# Adds the foods in scripts/usda-list.py to data/foods-sa.json using official USDA SR28 numbers,
# then rebuilds lib/foods.js. The USDA rows we use are kept in data/usda-extract.json (from sr28asc.zip).
# Run: python3 scripts/build-usda.py [path/to/sr28.json]
import json, os, sys, runpy
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L = runpy.run_path(os.path.join(root, "scripts/usda-list.py"))
ext_path = os.path.join(root, "data/usda-extract.json")
if len(sys.argv) > 1:
    full = json.load(open(sys.argv[1]))
    need = {r[1] for r in L["ROWS"]} | {n for _, n in L["FIX"]}
    json.dump({k: full[k] for k in sorted(need) if k in full}, open(ext_path, "w"), ensure_ascii=False, indent=0)
U = json.load(open(ext_path))
foods = json.load(open(os.path.join(root, "data/foods-sa.json")))
byid = {f["id"]: f for f in foods}
r1 = lambda x: round(x, 1)
def per(ndb, g):
    u = U[ndb]; k = g / 100
    return dict(kcal=round(u["kcal"] * k), p=r1(u.get("p", 0) * k), c=r1(u.get("c", 0) * k), f=r1(u.get("f", 0) * k))
missing = []
# household portions from USDA, named in Arabic, so "٢ ملعقة" or "كوب" turn into exact grams
PW = [("tbsp","ملعقة كبيرة"),("tablespoon","ملعقة كبيرة"),("tsp","ملعقة صغيرة"),("teaspoon","ملعقة صغيرة"),("cup","كوب"),("slice","شريحة"),
      ("large","حبة كبيرة"),("medium","حبة وسط"),("small","حبة صغيرة"),("piece","قطعة"),("sandwich","ساندويتش"),("item","حبة"),("each","حبة"),
      ("fruit","حبة"),("patty","قطعة"),("bar","لوح"),("can","علبة"),("bottle","قارورة"),("packet","كيس"),("container","علبة"),("serving","حصة")]
def portions(u):
    out = []
    for amt, desc, g in u.get("w", []):
        d = desc.lower()
        for k, ar in PW:
            if d.startswith(k):
                if not any(p["n"] == ar for p in out) and amt: out.append({"n": ar, "g": round(g / amt, 1)})
                break
    return out[:4]
for fid, ndb in L["FIX"]:
    f = byid[fid]; f.update(per(ndb, f["g"])); f["src"] = "USDA SR28"; f["url"] = f"https://fdc.nal.usda.gov (NDB {ndb})"; f["est"] = False
added = 0
for fid, ndb, ar, unit, portion in L["ROWS"]:
    if ndb not in U: missing.append((fid, ndb)); continue
    u = U[ndb]
    if isinstance(portion, (int, float)): g = float(portion)
    else:
        w = [x for x in u.get("w", []) if portion.lower() in x[1].lower()]
        if not w and portion in ("sandwich", "item"): w = [x for x in u.get("w", []) if x[1].lower().startswith(("item", "sandwich", "each"))]
        if w: g = w[0][2] / (w[0][0] or 1)
        else: g, unit = 100.0, "100 غ"; missing.append((fid, "portion:" + portion))
    rec = {"id": fid, "ar": ar, "en": u["desc"], "unit": unit, "g": r1(g), **per(ndb, g), "src": "USDA SR28", "url": f"https://fdc.nal.usda.gov (NDB {ndb})", "est": False}
    pp = portions(u)
    if pp: rec["pp"] = pp
    if fid in byid: byid[fid].update(rec)
    else: foods.append(rec); byid[fid] = rec; added += 1
json.dump(foods, open(os.path.join(root, "data/foods-sa.json"), "w"), ensure_ascii=False, indent=1)
print("added", added, "total", len(foods), "problems", missing)
