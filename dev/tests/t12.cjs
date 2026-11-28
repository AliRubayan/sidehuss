const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:430,height:900}});const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{ if(m.type()==='error') errs.push('console: '+m.text()); });
await p.goto('http://localhost:8788/');await p.waitForTimeout(400);
while(await p.evaluate(()=>!document.querySelector('#ob').hidden)){ await p.click('[data-ob=next]'); await p.waitForTimeout(100); }
await p.waitForTimeout(800);
const L=[]; const log=x=>{ L.push(x); };
const typ=async t=>{ await p.fill('#smartIn',t); await p.press('#smartIn','Enter'); await p.waitForTimeout(700); };
// weight
await typ('٧٨.٤'); log('weight '+await p.evaluate(()=>td().weight));
await typ('+500'); log('water '+await p.evaluate(()=>td().water));
// food grounded
await typ('صحن كبسة دجاج وبيبسي'); await p.waitForTimeout(800);
log('food sheet: '+await p.evaluate(()=>$("#sheetBody").innerText.replace(/\n+/g," | ").slice(0,300)));
await p.click('#foodSave'); await p.waitForTimeout(300); log('after food: '+await p.evaluate(()=>JSON.stringify(td().items)));
// task
await typ('واجب فيزياء الخميس الساعة ٨'); log('task preview: '+await p.evaluate(()=>$("#sheetBody").innerText.replace(/\n+/g," | ").slice(0,200)));
await p.click('#tpSave'); await p.waitForTimeout(300);
log('tasks: '+await p.evaluate(()=>JSON.stringify(A.tasks)));
log('task blocks: '+await p.evaluate(()=>JSON.stringify(A.events.filter(e=>e.auto).map(e=>[e.date,e.start,e.dur,e.title]))));
// many → AI parse
await typ('واجب فيزياء الخميس، اختبار تفاضل ٢٥/١١، واتصل على أبوي'); await p.waitForTimeout(800);
log('ai preview: '+await p.evaluate(()=>$("#sheetBody").innerText.replace(/\n+/g," | ").slice(0,300)));
await p.click('#tpSave'); await p.waitForTimeout(300);
log('exams: '+await p.evaluate(()=>JSON.stringify(A.exams))+' examMode='+await p.evaluate(()=>A.examMode));
log('exam blocks: '+await p.evaluate(()=>JSON.stringify(A.events.filter(e=>e.auto==="exam").map(e=>[e.date,e.start,e.dur,e.title]))));
// now card
await p.evaluate(()=>{ location.hash="#today"; }); await p.waitForTimeout(300);
log('now: '+await p.evaluate(()=>$("#t-now").innerText.replace(/\n+/g," | ")));
log('cands: '+await p.evaluate(()=>nowCands().map(c=>c.k+":"+c.score).join(", ")));
await p.click('[data-nwhy]'); await p.waitForTimeout(150); log('why: '+await p.evaluate(()=>($(".nwhy")||{}).innerText));
await p.screenshot({path:require('path').join(__dirname,'../out/today.png'),fullPage:true});
// focus session: start, simulate time end, break, done
await p.evaluate(()=>location.hash="#focus"); await p.waitForTimeout(300);
await p.screenshot({path:require('path').join(__dirname,'../out/focus.png'),fullPage:true});
await p.click('#startFocus'); await p.waitForTimeout(400);
await p.screenshot({path:require('path').join(__dirname,'../out/focus-run.png')});
await p.evaluate(()=>{ F.endAt=Date.now()-10; }); await p.waitForTimeout(1300);
log('focus phase: '+await p.evaluate(()=>F&&F.phase)+' break='+await p.evaluate(()=>F&&F.breakMin));
await p.screenshot({path:require('path').join(__dirname,'../out/focus-done.png')});
await p.click('[data-frate="3"]'); await p.click('[data-fov="close"]'); await p.waitForTimeout(200);
log('focus log: '+await p.evaluate(()=>JSON.stringify(A.focus)));
// dead via hidden
await p.evaluate(()=>startFocus(25)); await p.waitForTimeout(200);
await p.evaluate(()=>{ F.startAt-=5*60000; F.hiddenAt=Date.now()-15000; Object.defineProperty(document,'hidden',{value:false,configurable:true}); document.dispatchEvent(new Event('visibilitychange')); });
await p.waitForTimeout(300); log('after leaving: '+await p.evaluate(()=>F&&F.phase)+' '+await p.evaluate(()=>JSON.stringify(A.focus[A.focus.length-1])));
await p.click('[data-fov="close"]');
log('studyMin today '+await p.evaluate(()=>studyMin(TODAY))+' streak '+await p.evaluate(()=>streakInfo().n));
// workout: log sets, feedback
await p.evaluate(()=>{ P().days=[0,1,2,3,4,5,6]; save(); location.hash="#workout"; }); await p.waitForTimeout(300);
await p.screenshot({path:require('path').join(__dirname,'../out/workout.png'),fullPage:true});
await p.evaluate(()=>{ const l=exList(session||nextSession()); l.forEach(x=>{ for(let i=0;i<x.sets;i++) A.log.push({date:TODAY,session:session||nextSession(),ex:x.ex,set:i+1,w:40,reps:10,rpe:8,t:Date.now()}); }); save(); render(); });
await p.waitForTimeout(300); await p.screenshot({path:require('path').join(__dirname,'../out/workout-done.png'),fullPage:true});
const n=(await p.$$('[data-mfb$="|hard"]')).length; for(let i=0;i<n;i++){ await p.evaluate(i=>document.querySelectorAll('[data-mfb$="|hard"]')[i].click(),i); await p.waitForTimeout(80); }
log('feedback: '+await p.evaluate(()=>JSON.stringify([A.mfb,A.volAdj])));
// coach
await p.evaluate(()=>{ for(let k=2;k<=8;k+=3) A.log.push({date:addDays(TODAY,-k),session:"x",ex:"بنش بريس",set:1,w:50,reps:8,rpe:8}); A.coach=null; save(); render(); }); await p.waitForTimeout(1200);
await p.evaluate(()=>{ A.wView=TODAY; render(); }); await p.waitForTimeout(200);
log('coach: '+await p.evaluate(()=>JSON.stringify(A.coach)));
// food day sheet & close day
await p.evaluate(()=>{ location.hash="#today"; }); await p.waitForTimeout(200); await p.evaluate(()=>openFoodDay()); await p.waitForTimeout(200);
await p.screenshot({path:require('path').join(__dirname,'../out/foodday.png'),fullPage:true}); await p.click('#dayDone'); await p.waitForTimeout(200);
await p.evaluate(()=>openCloseDay()); await p.waitForTimeout(200); await p.fill('#cDump','لازم اشتري هدية لأمي، وأرتب غرفتي'); await p.click('#cSort'); await p.waitForTimeout(800);
log('dump preview: '+await p.evaluate(()=>$("#sheetBody").innerText.replace(/\n+/g," | ").slice(0,200)));
await p.evaluate(()=>sheet(false));
// openTasks & exam sheet
await p.evaluate(()=>openTasks()); await p.waitForTimeout(200); await p.screenshot({path:require('path').join(__dirname,'../out/tasks.png'),fullPage:true});
await p.evaluate(()=>openExam()); await p.waitForTimeout(200); await p.screenshot({path:require('path').join(__dirname,'../out/exams.png'),fullPage:true}); await p.evaluate(()=>sheet(false));
// progress
await p.evaluate(()=>location.hash="#progress"); await p.waitForTimeout(400); await p.screenshot({path:require('path').join(__dirname,'../out/progress.png'),fullPage:true});
// calendar
await p.evaluate(()=>location.hash="#calendar"); await p.waitForTimeout(400); await p.screenshot({path:require('path').join(__dirname,'../out/calendar.png'),fullPage:true});
console.log(L.join('\n')); console.log('ERRORS',errs);
await b.close();})();
