// The journey through the app, one step per screen. Each step is page JavaScript (it may await).
// Helpers in the page while a journey runs: W(ms) wait, C(sel) click, Q(sel) query.
// Used by ref.cjs and audit.cjs (local Chromium) and by the iPhone simulator check (sim.cjs writes one script per shot).
module.exports = [
  ["00-consent", ``],
  ["00a-privacy", `C('#ob [data-doc="privacy"]'); await W(800);`],
  ["01-consent-ticked", `sheet(false); await W(450); C('[data-cons="1"]'); C('[data-cons="2"]'); await W(250);`],
  ["02-welcome", `C('[data-consok]'); await W(700);`],
  ["03-about", `C('#ob [data-login="apple"]'); await W(700); const n = Q('#obName'); if (n) { n.value = 'علي'; }`],
  ["04-goals", `C('#ob [data-ob=next]'); await W(700);`],
  ["05-training", `C('#ob [data-ob=next]'); await W(700);`],
  ["06-analyzing", `C('#ob [data-ob=next]'); await W(1200);`],
  ["07-plan", `await W(2600);`],
  ["08-schedule", `C('#ob [data-ob=next]'); await W(700);`],
  ["09-summary", `C('#ob [data-ob=next]'); await W(700);`],
  ["10-notify", `C('#ob [data-ob=next]'); await W(700);`],
  ["11-today", `C('#ob [data-ob=next]'); await W(1500);`],
  ["12-today-scrolled", `window.scrollTo({ top: 700, behavior: 'instant' }); await W(500);`],   // at once: the page's own scrolling is smooth, and a photo must not catch it part-way
  ["13-workout", `C('nav.tabs [data-v=workout]'); await W(800);`],   // straight from the scrolled page: a tab opens at its top
  ["14-calendar", `C('nav.tabs [data-v=calendar]'); await W(800);`],
  ["15-focus", `C('nav.tabs [data-v=focus]'); await W(800);`],
  ["16-money-locked", `C('nav.tabs [data-v=money]'); await W(800);`],
  ["17-paywall", `C('[data-pro]'); await W(700);`],
  ["17a-paywall-plus", `C('#sheetBody [data-plan="plus"]'); await W(400);`],
  ["17b-terms", `C('#sheetBody [data-doc="terms"]'); await W(500);`],
  ["18-paywall-confirm", `C('#sheetBody [data-close]'); await W(300); C('#sheetBody [data-buy]'); await W(500);`],
  ["19-money-pro", `C('#sheetBody [data-paid]'); await W(900);`],
  // the money tab with the three example accounts: all of them together, further down the page, and one account
  // (the message "حلّلنا ٣ حسابات" is put away so the photo shows the page's own top)
  ["19a-money-accounts", `C('#demoSt'); await W(1900); Q('#toast').classList.remove('show'); await W(450);`],
  ["19b-money-scrolled", `window.scrollTo({ top: 640, behavior: 'instant' }); await W(500);`],
  ["19c-money-bank", `window.scrollTo({ top: 0, behavior: 'instant' }); C('#mBody .acc[data-macc="1"]'); await W(900);`],
  ["20-today-note", `C('nav.tabs [data-v=today]'); await W(600); const i = Q('#smartIn'); if (i) i.value = 'تغديت كبسة دجاج بـ35 ولعبت سكوات ثلاث جولات'; await W(200);`],
  ["21-review", `smartSubmit('شريت قهوة بـ18 وتغديت شاورما'); await W(2500);`],
  ["22-after-save", `C('#sheetBody [data-save]'); await W(1800);`],
  ["23-profile", `if (Q('.sheet.on')) sheet(false); await W(400); openProfile(); await W(700);`],
  // through the row under the summary's rings, the screen's only door
  ["24-progress", `sheet(false); await W(300); C('nav.tabs [data-v=today]'); await W(500); C('#t-rings a.plink'); await W(800);`],
  // the other sheets and the full-screen timer: this is where a phone draws fields its own way (time, date, search, pickers)
  ["25-add-event", `C('nav.tabs [data-v=calendar]'); await W(700); C('#addEv'); await W(700);`],
  ["26-exam", `sheet(false); await W(450); C('#examBtn'); await W(700);`],
  ["27-task", `sheet(false); await W(450); C('nav.tabs [data-v=today]'); await W(600); smartSubmit('واجب فيزياء الخميس 8م'); await W(900);`],
  ["28-swap", `sheet(false); await W(450); C('nav.tabs [data-v=workout]'); await W(700); C('.swapbtn'); await W(800);`],
  ["29-helper", `sheet(false); await W(450); openSanad(); await W(800);`],
  ["30-focus-on", `sheet(false); await W(450); C('nav.tabs [data-v=focus]'); await W(600); startFocus(25); await W(900);`],
  ["31-focus-stopped", `C('#fov [data-fov=quit]'); await W(700);`],
];
