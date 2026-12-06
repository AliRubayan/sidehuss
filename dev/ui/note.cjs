// A note that holds a task and a meal keeps both (app/build.py section 15, app/proto.js __go), checked in local
// Chromium on a build for people. The App Store listing's own example is the note: «تغديت كبسة دجاج وعندي واجب
// فيزياء الخميس». What it has to hold: the task's sheet comes first and the meal's sheet after it, whether the
// person adds the task, cancels it or puts the sheet away; a note with no meal is followed by nothing; and the
// meal's sheet never lands on another sheet, nor on a tab the app was taken to by a reminder.
// The AI's answer is given here, so no note reaches a server.
// node dev/ui/note.cjs       Needs Playwright and dev/server.mjs (for the sign-in). Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const NOW = '2026-12-06T09:30:00+03:00', THU = '2026-12-10'; // a Sunday; its Thursday
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };

(async () => {
  const sent = []; let answer = [];
  const t = await open({ real: true, signIn: true, now: NOW, api: m => { if (/^(note|ai\/|merchants)/.test(m.path)) { sent.push(m.path);
    // the meal's sheet asks the AI for its numbers when the AI is on (the server answers from the food list)
    return { status: 200, body: JSON.stringify(m.path === 'ai/parse' ? { actions: answer } : m.path === 'ai/food' ? { name: 'كبسة دجاج', kcal: 655, protein: 29, carbs: 88, fat: 20, parts: [{ n: 'كبسة', kcal: 655, protein: 29, carbs: 88, fat: 20, src: 'هيئة الغذاء · صحن 350 غ' }] } : {}) }; } } });
  await t.goto('11-today');
  // the person types the note in the box and sends it, as on a phone
  const send = async (note, acts) => { answer = acts; sent.length = 0;
    await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } location.hash = '#today'; await W(300); Q('#smartIn').value = ${JSON.stringify(note)}; Q('#smartForm').requestSubmit(); await W(900);`); };
  const see = () => t.page.evaluate(() => ({ open: !!Q('.sheet.on'), title: Q('.sheet.on') ? (Q('#sheetBody h3 span') || {}).textContent || '' : '',
    task: (Q('#sheetBody [data-tt="0"]') || {}).value || '', add: !!Q('#sheetBody #tpSave'), meal: (Q('#sheetBody .card b') || {}).textContent || '', mealAdd: !!Q('#sheetBody #foodSave'),
    box: (Q('#smartIn') || {}).value || '', tab: location.hash, tasks: A.tasks.map(x => x.title + ' ' + x.due), foods: (td().foods || []).slice(), kcal: td().kcal || 0 }));
  const task = (course) => ({ kind: 'task', title: 'واجب ' + course, cat: 'uni', due: THU, time: null, est: 60, type: 'assignment', repeat: null });
  const MEAL = { kind: 'food', text: 'كبسة دجاج' };

  // 1. the listing's example, and the person says yes to both
  await send('تغديت كبسة دجاج وعندي واجب فيزياء الخميس', [task('فيزياء'), MEAL]);
  let s = await see();
  ok('the listing\'s example goes to the AI once, as one note', sent.join() === 'ai/parse', sent);
  ok('the task\'s sheet comes first, with the task as the AI read it', s.open && s.add && s.task === 'واجب فيزياء' && !s.mealAdd, s);
  await t.run(`C('#tpSave'); await W(150);`);
  let mid = await see();
  ok('pressing «أضف» adds the task for Thursday', mid.tasks.includes('واجب فيزياء ' + THU), mid.tasks);
  await t.page.waitForTimeout(700);
  s = await see();
  ok('then the meal\'s sheet comes, with the meal of the note', s.open && s.mealAdd && /كبسة/.test(s.meal) && !s.add, s);
  ok('and only then is the AI asked about the meal', sent.join() === 'ai/parse,ai/food', sent);
  const before = s.kcal;
  await t.run(`C('#foodSave'); await W(700);`);
  s = await see();
  ok('pressing its button adds the meal to the day', s.foods.some(n => /كبسة/.test(n)) && s.kcal > before, { foods: s.foods, kcal: s.kcal, before });
  ok('nothing else opens after it, and the box is empty', !s.open && s.box === '', s);

  // 2. the person cancels the task: the meal is still offered, and cancelling it too leaves nothing behind
  await send('تغديت كبسة دجاج وعندي واجب كيمياء الخميس', [task('كيمياء'), MEAL]);
  s = await see();
  const foodsWere = s.foods.length;
  ok('a second note: the task\'s sheet again', s.open && s.add && s.task === 'واجب كيمياء', s);
  await t.run(`C('#sheetBody [data-close]'); await W(800);`);
  s = await see();
  ok('«إلغاء» on the task adds no task', !s.tasks.some(x => /كيمياء/.test(x)), s.tasks);
  ok('and the meal\'s sheet still comes', s.open && s.mealAdd && /كبسة/.test(s.meal), s);
  await t.run(`C('#sheetBody [data-close]'); await W(800);`);
  s = await see();
  ok('«إلغاء» on the meal adds no meal, and nothing opens again', !s.open && s.foods.length === foodsWere, s);
  ok('the note is still in the box, to send again', s.box === 'تغديت كبسة دجاج وعندي واجب كيمياء الخميس', s.box);

  // 3. the person puts the task's sheet away by touching outside it
  await send('تغديت كبسة دجاج وعندي واجب أحياء الخميس', [task('أحياء'), MEAL]);
  await t.run(`Q('#scrim').click(); await W(800);`);
  s = await see();
  ok('the task\'s sheet put away by a touch outside it: the meal\'s sheet comes', s.open && s.mealAdd && !s.tasks.some(x => /أحياء/.test(x)), s);
  await t.run(`C('#foodSave'); await W(700);`);
  s = await see();
  ok('and the meal can be added though the task was not', !s.open && s.foods.length === foodsWere + 1, s);

  // 4. a note with a task and no meal is followed by nothing
  await send('عندي واجب رياضيات الخميس، وأبي أخلصه بدري', [task('رياضيات')]);
  await t.run(`C('#tpSave'); await W(900);`);
  s = await see();
  ok('a note with no meal: the task is added and no sheet follows', !s.open && s.tasks.includes('واجب رياضيات ' + THU), s);

  // 5. two meals and an exam: one sheet for the exam, one for the meals
  await send('تغديت كبسة دجاج وسلطة وعندي اختبار فيزياء الخميس', [{ kind: 'exam', course: 'فيزياء', date: THU, time: null }, MEAL, { kind: 'food', text: 'سلطة' }]);
  s = await see();
  ok('an exam and two meals: the exam\'s sheet first', s.open && s.add && !s.mealAdd, s);
  await t.run(`C('#tpSave'); await W(900);`);
  s = await see();
  ok('then one sheet for the meals', s.open && s.mealAdd, s);
  await t.run(`sheet(false); await W(600);`);

  // 6. another sheet opens while the meal waits its turn: the meal's sheet does not land on it
  await send('تغديت كبسة دجاج وعندي واجب تاريخ الخميس', [task('تاريخ'), MEAL]);
  await t.run(`C('#sheetBody [data-close]'); window.__doc('terms'); await W(900);`);
  s = await see();
  ok('a sheet that opens right after the task\'s is left alone', s.open && s.title === 'الشروط' && !s.mealAdd, s);
  await t.run(`C('#sheetBody [data-close]'); await W(800);`);
  s = await see();
  ok('and closing it brings nothing back', !s.open, s);

  // 7. a reminder is touched while the task's sheet is open: the app goes to its tab, and no sheet follows it there
  await send('تغديت كبسة دجاج وعندي واجب جغرافيا الخميس', [task('جغرافيا'), MEAL]);
  const can = await t.page.evaluate(() => typeof window.__go === 'function');
  ok('the build knows how to open on a tab', can);
  await t.run(`window.__go('workout'); await W(900);`);
  s = await see();
  ok('taken to another tab by a reminder: the sheet is gone and the meal\'s does not follow', !s.open && s.tab === '#workout', s);
  await t.run(`location.hash = '#today'; await W(500);`);
  s = await see();
  ok('back on the first tab the note is still in the box, to send again', s.box === 'تغديت كبسة دجاج وعندي واجب جغرافيا الخميس' && !s.open, s);
  // the next sheet that is closed brings nothing of that note with it
  await t.run(`window.__doc('terms'); await W(500); C('#sheetBody [data-close]'); await W(800);`);
  s = await see();
  ok('and no later sheet brings it back', !s.open, s);

  ok('no script error on the way', t.errs.length === 0, t.errs.slice(0, 3));
  await t.close();
  console.log(bad ? bad + ' failed' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
