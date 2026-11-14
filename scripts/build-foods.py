# Rebuilds lib/foods.js (bundled into the API) from the editable JSON files in data/.
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
f = json.load(open(os.path.join(root, 'data/foods-sa.json')))
p = json.load(open(os.path.join(root, 'data/portions-sa.json')))
open(os.path.join(root, 'lib/foods.js'), 'w').write("// Generated from data/foods-sa.json and data/portions-sa.json. Edit the JSON, then run: python3 scripts/build-foods.py\nexport const FOODS = " + json.dumps(f, ensure_ascii=False) + ";\nexport const PORTIONS = " + json.dumps(p, ensure_ascii=False) + ";\n")
print(len(f), "foods")
