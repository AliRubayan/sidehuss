const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:430,height:900}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8788/');await p.waitForTimeout(400);
while(await p.evaluate(()=>!document.querySelector('#ob').hidden)){ await p.click('[data-ob=next]'); await p.waitForTimeout(120); }
const r=await p.evaluate(()=>{ const out={};
  const base=JSON.parse(JSON.stringify(P()));
  for(const [lv,n] of [["beg",3],["mid",4],["mid",6],["adv",5],["adv",6]]){ const q={...base,level:lv,days:[...DAYPAT[n]],plan:null}; q.split=autoSplit(q); const r=planSets(q);
    out[lv+n+"-"+q.split]={vol:Object.fromEntries(MUS.map(([m])=>[m,Math.round((r.vol[m]||0)*10)/10+"/"+r.tgt[m]])),perSess:Object.fromEntries(Object.entries(r.plan).map(([k,v])=>[k,v.reduce((a,x)=>a+x.sets,0)]))}; }
  const inj={...base,level:"mid",days:[...DAYPAT[4]],split:"ul",inj:["knee","shoulder"],where:"gym"}; out.injury=Object.fromEntries(Object.entries(templateFor(inj)).map(([k,v])=>[k,v.map(x=>x[0]).join("، ")]));
  const home={...base,level:"mid",days:[...DAYPAT[3]],split:"fb",where:"home",inj:[]}; out.home=Object.fromEntries(Object.entries(templateFor(home)).map(([k,v])=>[k,v.map(x=>x[0]).join("، ")]));
  const ls={date:"2026-11-10",sets:[{ex:"بنش بريس",w:60,reps:10,rpe:7.5,session:"علوي"},{ex:"بنش بريس",w:60,reps:10,rpe:8,session:"علوي"}]};
  out.aim1=aimFor(ls,"بنش بريس"); out.aim2=aimFor({date:"x",sets:[{ex:"بنش بريس",w:60,reps:7,rpe:8,session:"علوي"}]},"بنش بريس"); out.aim3=aimFor({date:"x",sets:[{ex:"بنش بريس",w:60,reps:5,rpe:10,session:"علوي"}]},"بنش بريس");
  out.aimLat=aimFor({date:"x",sets:[{ex:"رفرفة جانبية",w:8,reps:20,rpe:8}]},"رفرفة جانبية");
  out.meso=mesoInfo();
  const cases=["واجب فيزياء الخميس الساعة ٨","مذاكرة فصل ٣ بكرة","اتصل على أبوي بعد بكرة ٥ م","جيم كل أحد وثلاثاء","مراجعة كل يوم","تقرير المختبر 20/11","اختبار تفاضل الأحد"];
  out.parse=cases.map(c=>{ const t=localTask(c); return c+" → "+JSON.stringify([t.title,t.due,t.time,t.est,t.cat,t.type,t.repeat]); });
  out.exam=localExam("اختبار تفاضل الأحد");
  out.today=TODAY; out.goals=G(); out.water=[waterFor(P(),TODAY)];
  return out; });
console.log(JSON.stringify(r,null,1)); console.log("errors:",errs);
await b.close();})();
