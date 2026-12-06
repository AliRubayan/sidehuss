# Builds one of Dabbir's pages for the web from its own text: the privacy policy, the terms, and the support page.
#   for p in privacy terms support; do python3 scripts/build-dabbir-page.py data/dabbir-$p.md public/dabbir/$p.html; done
# Each text is Arabic, then English under a line of ---. The policy is the legal text, kept as the legal work wrote
# it; the terms say what the app's own terms sheet says; the support page is where the App Store's support link
# leads. This only lays them out: one page each, Arabic first, no scripts, no fonts or pictures from anywhere else,
# so opening one tells nobody anything. Cloudflare Pages serves them at /dabbir/privacy, /dabbir/terms and
# /dabbir/support, and each page's foot links the other two.
#
# Some lines wait for facts: the commercial registration number and the contact address, written ____ until they
# are known. A page is not published with blanks in it, so until each is filled in, its line says what is true
# today, or is left out (DRAFT below). Any other blank stops the build.
import html, os, re, sys

src, out = sys.argv[1], sys.argv[2]
text = open(src, encoding="utf8").read()
PAGES = {"privacy": ("الخصوصية", "Privacy", "سياسة الخصوصية"), "terms": ("الشروط", "Terms", "الشروط"), "support": ("الدعم", "Support", "الدعم")}
name = os.path.splitext(os.path.basename(out))[0]
if name not in PAGES: raise SystemExit("a page this script does not know: " + name)

DRAFT = {
    "دبّر، مؤسسة فردية، سجل تجاري رقم ____، المملكة العربية السعودية.": "دبّر، المملكة العربية السعودية.",
    "للتواصل وطلبات البيانات: ____": "للتواصل وطلبات البيانات: من ملفك في التطبيق، «أرسل ملاحظاتك»، واكتب فيها طريقة نرد عليك بها.",
    "Dabbir, a sole establishment, CR no. ____, Kingdom of Saudi Arabia.": "Dabbir, Kingdom of Saudi Arabia.",
    "Contact and data requests: ____": "Contact and data requests: in the app, open your profile, choose «أرسل ملاحظاتك» (send us a note), and write how we can reply to you.",
    "للتواصل: ____": "للتواصل: من ملفك في التطبيق، «أرسل ملاحظاتك»، واكتب فيها طريقة نرد عليك بها.",
    "Contact: ____": "Contact: in the app, open your profile, choose «أرسل ملاحظاتك» (send us a note), and write how we can reply to you.",
    # the support page says the in-app way on its next line, so its email line is left out until there is an email
    "للتواصل بالإيميل: ____": None,
    "Contact by email: ____": None,
}
waiting = []
lines = []
for line in text.split("\n"):
    if line.strip() in DRAFT:
        waiting.append(line.strip()); line = DRAFT[line.strip()]
        if line is None: continue
    lines.append(line)
if any("____" in l for l in lines):
    raise SystemExit("a blank this script does not know: " + next(l for l in lines if "____" in l))

MAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
LINK = re.compile(r"https://[\w./?=&%#-]*[\w/]")
def inline(t):
    t = html.escape(t, quote=False)
    t = LINK.sub(lambda m: f'<a href="{m.group(0)}" dir="ltr">{m.group(0)[8:].rstrip("/")}</a>', t)
    return MAIL.sub(lambda m: f'<a href="mailto:{m.group(0)}">{m.group(0)}</a>', t)

def cells(row):
    return [c.strip() for c in row.strip().strip("|").split("|")]

def body(md):
    """The few shapes the policy uses: # and ## headings, paragraphs, - lists and | tables."""
    o, i, L = [], 0, md.strip("\n").split("\n")
    while i < len(L):
        l = L[i].rstrip()
        if not l: i += 1; continue
        if l.startswith("## "): o.append(f"<h2>{inline(l[3:])}</h2>"); i += 1
        elif l.startswith("# "): o.append(f"<h1>{inline(l[2:])}</h1>"); i += 1
        elif l.startswith("- "):
            items = []
            while i < len(L) and L[i].startswith("- "): items.append(f"<li>{inline(L[i][2:].strip())}</li>"); i += 1
            o.append("<ul>" + "".join(items) + "</ul>")
        elif l.startswith("|"):
            rows = []
            while i < len(L) and L[i].startswith("|"): rows.append(cells(L[i])); i += 1
            head, rest = rows[0], [r for r in rows[1:] if not all(re.fullmatch(r":?-+:?", c) for c in r)]
            if any(len(r) != len(head) for r in rest): raise SystemExit("a table row with the wrong number of cells: " + " | ".join(next(r for r in rest if len(r) != len(head))))
            # each cell carries its column's name, for a narrow screen where a row is shown as a card
            o.append('<div class="tbl"><table><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
                     + "".join("<tr>" + "".join(f'<td data-h="{html.escape(h, quote=True)}">{inline(c)}</td>' for h, c in zip(head, r)) + "</tr>" for r in rest) + "</tbody></table></div>")
        else:
            para = []
            while i < len(L) and L[i].strip() and not re.match(r"(#{1,2} |- |\|)", L[i]): para.append(L[i].strip()); i += 1
            o.append("<p>" + "<br>".join(inline(x) for x in para) + "</p>")   # a line of the policy is a line of the page
    return "\n".join(o)

parts = re.split(r"\n---\n", "\n".join(lines))
if len(parts) != 2: raise SystemExit("the text should be Arabic, a line of ---, then English")
ar, en = body(parts[0]), body(parts[1])
if ar.count("<h2>") != en.count("<h2>"): raise SystemExit(f"the two languages do not have the same sections: {ar.count('<h2>')} and {en.count('<h2>')}")

CSS = """
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0A0A0A;color:#FAFAFA;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,"Geeza Pro","Noto Sans Arabic",Tahoma,sans-serif;font-size:17px;line-height:1.9;-webkit-text-size-adjust:100%}
.wrap{max-width:760px;margin:0 auto;padding:28px 20px 72px}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.brand{font-size:20px;font-weight:700;color:#F5A524}
a{color:#F5A524}
header a{font-size:15px;text-decoration:none;border:1px solid rgba(255,255,255,.15);border-radius:999px;padding:4px 14px;color:#FAFAFA}
h1{font-size:28px;line-height:1.4;margin:20px 0 4px}
h1+p{margin-top:0;color:#A1A1A1;font-size:15px}
h2{font-size:20px;line-height:1.5;margin:36px 0 8px}
p{margin:0 0 12px}
ul{margin:0 0 12px;padding-inline-start:22px}
li{margin-bottom:6px}
.tbl{overflow-x:auto;margin:0 0 12px;border:1px solid rgba(255,255,255,.10);border-radius:10px;background:#171717}
table{width:100%;border-collapse:collapse;font-size:15px;line-height:1.7}
th,td{padding:10px 12px;text-align:start;vertical-align:top;border-bottom:1px solid rgba(255,255,255,.10)}
th{color:#A1A1A1;font-weight:600;white-space:nowrap}
tr:last-child td{border-bottom:0}
hr{border:0;border-top:1px solid rgba(255,255,255,.10);margin:56px 0 28px}
footer{margin-top:56px;padding-top:20px;border-top:1px solid rgba(255,255,255,.10);font-size:15px;color:#A1A1A1;display:flex;gap:18px;flex-wrap:wrap}
footer a{color:#FAFAFA;text-decoration:none}
section[lang=en]{line-height:1.7}
@media (max-width:640px){
  body{font-size:16px}
  thead{display:none}
  tr{display:block;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.10)}
  tr:last-child{border-bottom:0}
  td{display:block;padding:0 0 6px;border:0}
  td:last-child{padding-bottom:0}
  td::before{content:attr(data-h);display:block;color:#A1A1A1;font-size:13px;line-height:1.5}
  td:first-child{font-weight:600}
  td:first-child::before{display:none}
}
"""
# the other two pages, by the names a person in either language reads (the page is served without its .html)
foot = "".join(f'<a href="{k}">{ar_name} <span lang="en" dir="ltr">· {en_name}</span></a>' for k, (ar_name, en_name, _) in PAGES.items() if k != name)
page = f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>{PAGES[name][2]} · دبّر</title>
<style>{CSS}</style>
</head>
<body>
<div class="wrap">
<header><span class="brand">دبّر</span><a href="#en" lang="en" dir="ltr">English</a></header>
<section lang="ar" dir="rtl">
{ar}
</section>
<hr>
<section id="en" lang="en" dir="ltr">
{en}
</section>
<footer>{foot}</footer>
</div>
</body>
</html>
"""
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, "w", encoding="utf8").write(page)
print("ok", out, len(page), "bytes")
for w in waiting: print("DRAFT, still waiting for:", w)
