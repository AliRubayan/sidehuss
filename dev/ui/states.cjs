// The states a happy-path walk never shows: waiting, no network, notes used up, the mic, a long name,
// a small phone, reduced motion, pulling a sheet down, a person's own first bank statement, and what the helper answers from the phone. One screenshot each, plus checks that must hold.
// node dev/ui/states.cjs [outDir]    (needs dev/server.mjs; Playwright via NODE_PATH=$(npm root -g))
const fs = require('fs'), path = require('path'), { open, PHONES } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/states');
const only = process.argv[3];
const results = [];
const check = (name, ok, note) => results.push((ok ? 'ok   ' : 'FAIL ') + name + (note ? '  ' + note : ''));
const shot = (t, name) => t.page.screenshot({ path: path.join(out, name + '.png') });
const say = `document.querySelector('#smartIn').value = 'شريت قهوة بـ18 وتغديت شاورما'; smartSubmit('شريت قهوة بـ18 وتغديت شاورما');`;
// three months of the same four subscriptions: one of them dearer in the last month, two billed under one name
const THREE_MONTHS = 'date,description,amount\n' + ['09', '10', '11'].map((m, i) => `2026-${m}-01,Salary ABC Co,9000\n2026-${m}-05,NETFLIX.COM,${i === 2 ? -49 : -45}\n2026-${m}-08,Spotify,-21.99\n2026-${m}-14,APPLE.COM/BILL,-3.99\n2026-${m}-20,APPLE.COM/BILL,-21.99\n2026-${m}-2${i + 1},${i === 1 ? 'Panda Hypermarket,-180' : 'KUDU,-35.5'}\n`).join('');

const cases = {
  async waiting() {
    const t = await open({ api: async m => { if (m.path === 'note') { await new Promise(r => setTimeout(r, 4000)); return { status: 200, body: '{"items":[]}' }; } } });
    await t.goto('11-today'); await t.run(say + ' await W(900);'); await shot(t, 'waiting');
    check('waiting: says it is working', await t.page.evaluate(() => document.querySelector('#toast').classList.contains('show') && /نرتبها/.test(document.querySelector('#toastMsg').textContent)));
    const busy = () => t.page.evaluate(() => document.body.classList.contains('sorting') && getComputedStyle(document.querySelector('#micBtn'), '::before').animationName === 'ds-spin');
    check('waiting: the box itself shows it (spinner in place of the mic)', await busy());
    // the toast leaves after three seconds; the box must still show that the note is with the AI, and a second send is ignored
    await t.run(say + ' await W(2400);'); await shot(t, 'waiting-late');
    check('waiting: still shown after the toast is gone', await busy() && await t.page.evaluate(() => !document.querySelector('#toast').classList.contains('show')));
    check('waiting: a second send is ignored', t.calls.filter(c => c === 'api note').length === 1, t.calls.join(','));
    await t.page.waitForTimeout(1500);
    check('waiting: it ends when the answer comes', await t.page.evaluate(() => !document.body.classList.contains('sorting')));
    await t.close(); return t;
  },
  async offline() {
    const t = await open({ api: async m => m.path === 'note' ? { status: 503, body: '{"error":"ما فيه نت. جرّب بعد شوي"}' } : null });
    await t.goto('11-today'); await t.run(say + ' await W(900);'); await shot(t, 'offline');
    check('offline: says so, keeps the words', await t.page.evaluate(() => /نت/.test(document.querySelector('#toastMsg').textContent) && document.querySelector('#smartIn').value.length > 5), await t.page.evaluate(() => document.querySelector('#toastMsg').textContent));
    await t.close(); return t;
  },
  async usedUp() {
    const t = await open({ api: async m => m.path === 'note' ? { status: 429, body: JSON.stringify({ error: 'خلصت ملاحظاتك المجانية', code: 'quota', quota: { tier: 'free', limit: 10, used: 10, left: 0, resets: null } }) } : null });
    await t.goto('11-today'); await t.run(say + ' await W(1200);'); await shot(t, 'used-up');
    check('used up: the plans open, with the reason', await t.page.evaluate(() => document.querySelector('.sheet.on') && /خلصت ملاحظاتك الذكية المجانية/.test(document.querySelector('#sheetBody').textContent)));
    await t.run(`sheet(false); await W(500);`);
    check('used up: the meter shows 0 left', await t.page.evaluate(() => /باقي لك 0 من 10/.test(document.querySelector('#aiMeter').textContent)), await t.page.evaluate(() => document.querySelector('#aiMeter').textContent));
    await t.close(); return t;
  },
  async mic() {
    const t = await open({ voice: 'listening', heard: 'شريت قهوة بـ18' });
    await t.goto('11-today'); await t.run(`C('#micBtn'); await W(400); window.__native('voice', { text: 'شريت قهوة' }); await W(300);`); await shot(t, 'mic-listening');
    check('mic: shows it is listening, words appear as said', await t.page.evaluate(() => document.querySelector('#micBtn').classList.contains('rec') && document.querySelector('#smartIn').value === 'شريت قهوة'));
    await t.run(`C('#micBtn'); await W(2500);`); await shot(t, 'mic-done');
    check('mic: stopping sends the note', t.calls.includes('voiceStop') && t.calls.includes('api note'), t.calls.join(','));
    await t.close(); return t;
  },
  async micDenied() {
    const t = await open({ voice: 'denied' });
    await t.goto('11-today'); await t.run(`C('#micBtn'); await W(700);`); await shot(t, 'mic-denied');
    check('mic denied: says how to fix it', await t.page.evaluate(() => /المايك مقفل/.test(document.querySelector('#toastMsg').textContent) && !document.querySelector('#micBtn').classList.contains('rec')));
    check('mic denied: the message is not cut', await t.page.evaluate(() => { const m = document.querySelector('#toastMsg'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1; }));
    check('mic denied: a button opens the phone Settings', await t.page.evaluate(() => { const b = document.querySelector('#toastUndo'); if (b.hidden || b.textContent !== 'الإعدادات') return false; b.click(); return true; }) && await t.page.waitForTimeout(200).then(() => t.calls.includes('settings')), t.calls.join(','));
    await t.close(); return t;
  },
  async longName() {
    const t = await open({});
    const steps = require('./steps.cjs');
    for (const [n, js] of steps) { await t.run(n === '03-about' ? js.replace("'علي'", "'عبدالرحمن بن عبدالعزيز'") + ` Q('#obName').dispatchEvent(new Event('input', { bubbles: true })); Q('#obName').dispatchEvent(new Event('change', { bubbles: true }));` : js); await t.page.waitForTimeout(250); if (n === '09-summary') await shot(t, 'long-name-summary'); if (n === '11-today') break; }
    await t.page.waitForTimeout(3200); await shot(t, 'long-name-today');
    check('long name: nothing leaves the screen', await t.page.evaluate(() => [...document.querySelectorAll('header.top *, #t-head *')].every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; })));
    await t.close(); return t;
  },
  // the first page: both ticks, the two links and the button are on screen on every iPhone, with nothing to scroll.
  // The logo gives way to them and is never under 64 points (polish.css): the AI tick's line says who gets the
  // text and what goes, in four lines, and on an iPhone SE the logo is what makes the room.
  async firstPage() {
    for (const phone of Object.keys(PHONES)) {
      const t = await open({ phone });
      const r = await t.page.evaluate(() => { const b = document.querySelector('#ob .ob-body'), l = document.querySelector('#ob .olinks').getBoundingClientRect(), f = document.querySelector('#ob .foot').getBoundingClientRect(), n = document.querySelector('[data-consok]').getBoundingClientRect(), g = document.querySelector('#ob .opalm').getBoundingClientRect();
        return { over: b.scrollHeight - b.clientHeight, links: l.bottom <= f.top, button: n.bottom <= innerHeight && n.top > 0, logo: Math.round(g.height) }; });
      check('first page fits: ' + phone, r.over <= 0 && r.links && r.button && r.logo >= 64, 'logo ' + r.logo + 'px');
      if (t.errs.length) check('first page ' + phone + ': no page errors', false, t.errs[0]);
      await t.close();
    }
    return { errs: [] };
  },
  async small() {
    const t = await open({ phone: 'se' });
    await shot(t, 'small-consent');
    check('small phone: the consent button is on screen', await t.page.evaluate(() => { const r = document.querySelector('[data-consok]').getBoundingClientRect(); return r.bottom <= innerHeight && r.top > 0; }));
    await t.goto('11-today'); await t.page.waitForTimeout(3200); await shot(t, 'small-today');
    await t.goto('17-paywall'); await shot(t, 'small-paywall');
    check('small phone: no sideways scroll', await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await t.close(); return t;
  },
  async reducedMotion() {
    const t = await open({ reducedMotion: true });
    await t.goto('06-analyzing'); await t.page.waitForTimeout(1200); await shot(t, 'reduced-analyzing');
    check('reduced motion: the steps still get their ticks', await t.page.evaluate(() => { const li = document.querySelector('.oan li'); return !!li && +getComputedStyle(li).opacity > .9; }));
    await t.goto('17-paywall');
    check('reduced motion: the sheet is shown', await t.page.evaluate(() => { const s = document.querySelector('.sheet.on'); return !!s && +getComputedStyle(s).opacity === 1 && s.getBoundingClientRect().top < innerHeight - 100; }));
    await t.close(); return t;
  },
  async pullDown() {
    const t = await open({});
    await t.goto('17-paywall');
    const box = await t.page.evaluate(() => { const r = document.querySelector('#sheetBody > h3 > span').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    // a short pull settles back
    await t.page.mouse.move(box.x, box.y); await t.page.mouse.down(); await t.page.mouse.move(box.x, box.y + 40, { steps: 6 }); await t.page.waitForTimeout(400); await shot(t, 'pull-mid'); await t.page.mouse.up(); await t.page.waitForTimeout(600);
    check('pull: a short pull settles back', await t.page.evaluate(() => document.querySelector('.sheet').classList.contains('on') && !document.querySelector('.sheet').style.transform));
    // a long pull closes
    await t.page.mouse.move(box.x, box.y); await t.page.mouse.down(); await t.page.mouse.move(box.x, box.y + 160, { steps: 8 }); await t.page.mouse.up(); await t.page.waitForTimeout(600);
    check('pull: a long pull closes the sheet', await t.page.evaluate(() => !document.querySelector('.sheet').classList.contains('on') && !document.querySelector('.scrim').classList.contains('on')));
    // a tap on the close button still works after a drag
    await t.run(`C('[data-pro]'); await W(600); C('#sheetBody [data-close]'); await W(500);`);
    check('pull: the close button still works', await t.page.evaluate(() => !document.querySelector('.sheet').classList.contains('on')));
    await t.close(); return t;
  },
  // A person's own first statement. The approved screens were only ever seen with the three example accounts;
  // these are the statements that showed what the examples never did (build.py, section 25).
  async money() {
    const t = await open({ phone: '16pro' });
    await t.goto('19-money-pro');
    const file = (name, text) => { const f = path.join(out, name); fs.writeFileSync(f, text); return f; };
    const said = []; await t.page.exposeFunction('__said', m => { said.push(m); });
    await t.page.evaluate(() => new MutationObserver(() => { const e = document.querySelector('#toast'); if (e.classList.contains('show')) window.__said(document.querySelector('#toastMsg').textContent); }).observe(document.querySelector('#toast'), { attributes: true, childList: true, subtree: true, characterData: true }));
    const load = async f => { await t.run(`sheet(false); A.finance = null; mAcc = 'all'; save(); renderMoney(); await W(300);`); await t.page.setInputFiles('#stFile', f); await t.page.waitForTimeout(1700);
      return t.page.evaluate(() => document.querySelector('#mBody').innerText.replace(/\s+/g, ' ')); };
    // 1. nothing but a salary: the tab used to stay on "جاري التحليل…" for good
    let text = await load(file('income-only.csv', 'date,description,amount\n2026-11-25,Salary ABC Co,9000\n')); await shot(t, 'money-income-only');
    check('money: a statement with no spending shows its income and says there is none', /9,000/.test(text) && /ما فيه صرف/.test(text) && !/جاري التحليل/.test(text) && !t.errs.length, text.slice(0, 200) + ' ' + t.errs.slice(0, 2).join(' | '));
    check('money: with no balance known, the total is not a number', /كل حساباتك – حساب واحد/.test(text), text.slice(0, 60));
    await t.run(`renderMoney(); await W(300);`);
    check('money: and the tab opens again on it', !t.errs.length && await t.page.evaluate(() => /ما فيه صرف/.test(document.querySelector('#mBody').innerText)), t.errs.slice(0, 2).join(' | '));
    // 2. one purchase: one day, one order, and no advice drawn from a single day
    text = await load(file('one-purchase.csv', 'date,description,amount\n2026-11-25,KUDU,-35.5\n')); await shot(t, 'money-one-purchase');
    check('money: one day is said as a day, and one order as one', /صرفت يوم 25 نوفمبر/.test(text) && /في طلب واحد\./.test(text) && /حساب واحد/.test(text), text.slice(0, 260));
    check('money: one day of spending gives no "day you spend most", and promises no month', !/أكثر يوم تصرف فيه/.test(text) && !/بالشهر/.test(text), text.slice(0, 400));
    check('money: the message counts the lines as Arabic does', said.includes('حلّلنا عملية وحدة'), said.join(' | '));
    // 3. bills and a salary, nothing eaten out: no "0 riyals in 0 orders"
    text = await load(file('no-food.csv', 'date,description,amount\n2026-11-03,SADAD Bill STC,-230\n2026-11-25,Salary ABC Co,9000\n')); await shot(t, 'money-no-food');
    check('money: nothing is said about restaurants when nothing was spent there', !/على المطاعم/.test(text) && /فواتير/.test(text) && /صرفت من 3 لـ 25 نوفمبر/.test(text), text.slice(0, 400));
    // 4. the three lines of dev/ui/statement.pdf
    text = await load(path.join(__dirname, 'statement.pdf')); await shot(t, 'money-three-lines');
    check('money: two orders are «طلبين», and the dates of one month are said once', /في طلبين\./.test(text) && /صرفت من 20 لـ 25 نوفمبر/.test(text) && said.includes('حلّلنا 3 عمليات'), text.slice(0, 300) + ' ' + said.join(' | '));
    const boxes = () => t.page.evaluate(() => [...document.querySelectorAll('#mBody .mrow .stat')].map(b => { const r = b.getBoundingClientRect(), edge = e => { const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().right); };
      return { top: Math.round(r.top), w: Math.round(r.width), label: edge(b.querySelector('.k')), number: edge(b.querySelector('.v')) }; }));
    let b = await boxes();
    check('money: the three numbers are three equal boxes on one line', b.length === 3 && new Set(b.map(x => x.top)).size === 1 && Math.max(...b.map(x => x.w)) - Math.min(...b.map(x => x.w)) <= 1 && b[0].w > 90, JSON.stringify(b));
    check('money: each number sits under its label', b.every(x => Math.abs(x.label - x.number) <= 1), JSON.stringify(b));
    check('money: the title and the account beside it are one line each', await t.page.evaluate(() => { const l = document.querySelector('#mBody .card .label'); return [...l.children].every(c => c.getClientRects().length === 1); }));
    // 4b. three months of the same subscriptions
    text = await load(file('three-months.csv', THREE_MONTHS)); await shot(t, 'money-three-months');
    check('money: a subscription renewed for three months is one subscription, at its latest price, named once', /عندك 4 اشتراكات بـ 97 ريال شهرياً\. راجعها: NETFLIX\.COM، Spotify، APPLE\.COM\/BILL\./.test(text), (text.match(/عندك[^|]{0,120}/) || [text.slice(0, 200)])[0]);
    check('money: and three months of orders promise no saving "a month"', /في طلبين\. لو تقلّلها للنص توفّر 36 ريال\./.test(text), (text.match(/صرفت [0-9,]+ ريال على[^|]{0,120}/) || [''])[0]);
    // 5. the three example accounts: four numbers two by two, and the ring's longest word inside the ring
    await t.run(`A.finance = null; mAcc = 'all'; save(); renderMoney(); await W(300); C('#demoSt'); await W(1700);`); await shot(t, 'money-example-accounts');
    b = await boxes(); const tops = [...new Set(b.map(x => x.top))];
    check('money: four numbers are two by two', b.length === 4 && tops.length === 2 && tops.every(y => b.filter(x => x.top === y).length === 2) && b.every(x => Math.abs(x.label - x.number) <= 1), JSON.stringify(b));
    check('money: two places are «مكانين»', await t.page.evaluate(() => /مكانين ما عرفنا تصنيفها/.test(document.querySelector('#mBody').innerText)));
    await t.run(`C('#mBody .acc[data-macc="1"]'); await W(900);`); await shot(t, 'money-example-bank');
    const ring = await t.page.evaluate(() => { const w = document.querySelector('#mBody .donut .c b'), d = document.querySelector('#mBody .donut').getBoundingClientRect(), r = w.getBoundingClientRect(), hole = d.width * .7 / 2, dy = Math.max(Math.abs(r.top - (d.top + d.height / 2)), Math.abs(r.bottom - (d.top + d.height / 2)));
      return { word: w.textContent, width: Math.round(r.width), room: Math.round(2 * Math.sqrt(Math.max(0, hole * hole - dy * dy))) }; });
    check('money: the ring\'s word fits inside the ring', ring.word === 'سوبرماركت' && ring.width + 8 <= ring.room, JSON.stringify(ring));
    check('money: one subscription is «اشتراك واحد»', await t.page.evaluate(() => /عندك اشتراك واحد بـ/.test(document.querySelector('#mBody').innerText)));
    await t.close(); return t;
  },
  // What the helper (سند) answers from the phone: when the AI cannot be reached, and always about money.
  // Written against the example data; a person's own first days and first statement are what these lines hold (build.py, section 26).
  async helper() {
    const NOW = '2026-11-29T14:47:00+03:00', flat = h => h.replace(/<\/li><li>|<ul><li>|<\/li><\/ul>/g, ' · ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    // 1. the example data: both answers as approved
    let t = await open({ phone: '16pro', now: NOW });
    await t.goto('19a-money-accounts');
    let a = await t.page.evaluate(() => ({ week: weekAnswer(), money: moneyAnswer() }));
    check('helper: the example week reads as approved', /^أسبوعك باختصار:<ul><li>تمرّنت <b class="num">\d<\/b> أيام و<b class="num">\d\d<\/b> مجموعة صعبة \((أكثر|أقل) من اللي قبله بـ <span class="num">\d+<\/span>\)<\/li><li>متوسط البروتين <b class="num">\d+<\/b> غ من <span class="num">\d+<\/span><\/li><li>النوم <b class="num">[\d.]+<\/b> ساعة والخطوات <b class="num">[\d,]+<\/b><\/li><li>ركّزت <b class="num">[\d.]+<\/b> ساعة وسلسلتك <b class="num">\d+<\/b> أيام<\/li><\/ul>(نصيحتي: زد البروتين، أضف وجبة بعد التمرين\.|كمّل كذا، أداؤك ممتاز)$/.test(a.week), flat(a.week));
    check('helper: the example saving answer reads as approved', /^أكبر فرص التوفير:<ul><li>المطاعم والتوصيل <b class="num">[\d,]+<\/b> ريال، طلبين أقل بالأسبوع يوفّر تقريباً <b class="num">[\d,]+<\/b><\/li><li><span class="num">5<\/span> اشتراكات بـ <b class="num">431<\/b> ريال، شيك إذا تستخدمها كلها<\/li><li>التسوق <b class="num">[\d,]+<\/b> ريال، جرّب قاعدة الـ ٤٨ ساعة قبل الشراء<\/li><\/ul>$/.test(a.money), flat(a.money));
    await t.run(`sheet(false); C('nav.tabs [data-v=today]'); await W(500); chat = []; openSanad(); await W(600); C('#sheetBody [data-ask="money"]'); await W(1100);`); await shot(t, 'helper-example-saving');
    const first = t; await t.close();
    // 2. a new person's own app: a first day, then a little logged
    t = await open({ real: true, signIn: true, store: true, storeHas: 'pro', phone: '16pro', now: NOW });
    await t.goto('11-today'); await t.page.waitForTimeout(1500);
    const week = async () => flat(await t.page.evaluate(() => weekAnswer()));
    let w = await week();
    check('helper: a first day\'s week is said as a first day, with no list of nothing', w === 'أسبوعك توّه بدأ، وما سجّلت فيه شي للحين. سجّل أكلك أو تمرينك وأعطيك ملخصه.', w);
    await t.run(`A.days[TODAY] = Object.assign({}, A.days[TODAY], { protein: 40, sleep: 7 }); save();`); w = await week();
    check('helper: only what was logged is in the week', /^أسبوعك باختصار: · متوسط البروتين 40 غ من \d+ · النوم 7 ساعة · نصيحتي: زد البروتين/.test(w) && !/تمرّنت|الخطوات|ركّزت|سلسلتك|–/.test(w), w);
    await t.run(`A.log.push({ date: TODAY, session: 'علوي', ex: 'bench', w: 60, reps: 8, rpe: 8 }); save();`); w = await week();
    check('helper: one day and one hard set read as one, with no week before to compare', /تمرّنت يوم واحد ومجموعة صعبة وحدة/.test(w) && !/اللي قبله/.test(w), w);
    await t.run(`for (let i = 0; i < 2; i++) A.log.push({ date: TODAY, session: 'علوي', ex: 'bench', w: 60, reps: 8, rpe: 8 }); for (let i = 0; i < 3; i++) A.log.push({ date: addDays(TODAY, -8), session: 'علوي', ex: 'bench', w: 60, reps: 8, rpe: 8 }); save();`); w = await week();
    check('helper: the same as the week before is said so', /تمرّنت يوم واحد و3 مجموعات صعبة \(مثل اللي قبله\)/.test(w), w);
    await t.run(`A.log = A.log.filter(r => r.date < addDays(TODAY, -6)); save();`); w = await week();
    check('helper: a week with no training after one with some says so', /ما تمرّنت هالأسبوع/.test(w) && !/تمرّنت \d|تمرّنت يوم/.test(w), w);
    // 3. where to save, from a person's own statements
    const file = (name, text) => { const f = path.join(out, name); fs.writeFileSync(f, text); return f; };
    const saving = async f => { await t.run(`sheet(false); A.finance = null; mAcc = 'all'; save(); location.hash = '#money'; renderMoney(); await W(400);`); await t.page.setInputFiles('#stFile', f); await t.page.waitForTimeout(1700); return flat(await t.page.evaluate(() => moneyAnswer())); };
    let m = await saving(file('helper-income-only.csv', 'date,description,amount\n2026-11-25,Salary ABC Co,9000\n'));
    check('helper: a statement with nothing to save on says so, with no zeros', m === 'كشفك ما فيه صرف على مطاعم أو اشتراكات أو تسوق، فما عندي اقتراح توفير للحين.', m);
    m = await saving(file('helper-one-purchase.csv', 'date,description,amount\n2026-11-25,KUDU,-35.5\n'));
    check('helper: one order is not told to order two fewer a week', m === 'أكبر فرص التوفير: · المطاعم والتوصيل 36 ريال ·', m);
    m = await saving(file('helper-three-months.csv', THREE_MONTHS));
    check('helper: three months of a subscription are one subscription', /4 اشتراكات بـ 97 ريال، شيك إذا تستخدمها كلها/.test(m) && !/التسوق/.test(m), m);
    await t.run(`sheet(false); C('nav.tabs [data-v=today]'); await W(500); chat = []; openSanad(); await W(600); C('#sheetBody [data-ask="money"]'); await W(1100);`); await shot(t, 'helper-own-saving');
    await t.run(`A.log = []; A.days = {}; save(); chat = [{ me: true, html: 'كيف كان أسبوعي؟' }, { me: false, html: sanadReply('كيف كان أسبوعي؟') }]; openSanad(); await W(700);`); await shot(t, 'helper-own-first-week');
    const own = t; await t.close();
    // 4. what a question takes along to the AI: no name, nothing about money or prayer, and nothing an answer made on the phone held
    const sent = [];
    t = await open({ real: true, signIn: true, store: true, storeHas: 'pro', phone: '16pro', now: NOW, api: async m => { if (m.path === 'ai/chat') { sent.push(JSON.parse(m.body)); return { status: 200, body: JSON.stringify({ reply: 'تمام' }) }; } } });
    await t.goto('11-today'); await t.page.waitForTimeout(1500);
    await saving(file('helper-three-months.csv', THREE_MONTHS));
    await t.run(`P().name = 'عبدالرحمن'; save(); sheet(false); C('nav.tabs [data-v=today]'); await W(500); SRV.ai = true; chat = []; openSanad(); await W(600);`);
    await t.run(`C('#sheetBody [data-ask="money"]'); await W(1100); C('#sheetBody [data-ask="prayer"]'); await W(1100);`);
    const said = await t.page.evaluate(() => [...document.querySelectorAll('#sheetBody .chat .bub.ai')].map(b => b.innerText));
    check('helper: a money question and a prayer question are answered on the phone, and the AI is not asked', sent.length === 0 && said.length === 2 && /ريال/.test(said[0]) && /^صلاة (الفجر|الظهر|العصر|المغرب|العشاء) /.test(said[1]), JSON.stringify({ asked: sent.length, said }));
    const type = q => t.run(`document.querySelector('#sanadIn').value = ${JSON.stringify(q)}; document.querySelector('#sanadForm').requestSubmit(); await W(1300);`);
    await type('وش أتعشى الليلة؟'); await type('وبكرة؟');
    const all = JSON.stringify(sent), ctx = (sent[0] || {}).context || '';
    check('helper: the AI is asked the other questions, with the earlier one and its answer along', sent.length === 2 && JSON.stringify(sent[1].messages.map(x => x.content)) === JSON.stringify(['وش أتعشى الليلة؟', 'تمام', 'وبكرة؟']), JSON.stringify(sent.map(x => x.messages)));
    check('helper: what goes to the AI holds today\'s numbers', /أهداف يومية: بروتين \d+ غ/.test(ctx) && /مهام مفتوحة:/.test(ctx), ctx.slice(0, 200));
    check('helper: nothing about prayer goes to the AI', !/صلاة|صلاه|الفجر|الظهر|العصر|المغرب|العشاء|أذان/.test(all), (all.match(/.{0,30}(صلاة|الفجر|الظهر|العصر|المغرب|العشاء).{0,30}/) || [''])[0]);
    check('helper: nothing about money goes to the AI', !/ريال|مصاريف|اشتراكات|كشف/.test(all), (all.match(/.{0,30}(ريال|مصاريف|اشتراكات|كشف).{0,30}/) || [''])[0]);
    check('helper: the person\'s name does not go to the AI', !/عبدالرحمن/.test(all));
    await shot(t, 'helper-own-asked');
    t.errs.push(...first.errs, ...own.errs);
    await t.close(); return t;
  },
};
(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const [name, fn] of Object.entries(cases)) { if (only && only !== name) continue; try { const t = await fn(); if (t.errs.length) check(name + ': no page errors', false, [...new Set(t.errs)].slice(0, 3).join(' | ')); } catch (e) { check(name, false, e.message.split('\n')[0]); } }
  console.log(results.join('\n')); process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
})();
