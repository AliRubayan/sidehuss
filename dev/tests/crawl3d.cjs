const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=new Set();
const p=await (await b.newContext({viewport:{width:1100,height:940}})).newPage();
let ctx="";p.on('pageerror',e=>errs.add(ctx+' => '+e.message));
await p.goto('http://localhost:8788/?demo=1');await p.waitForTimeout(400);
while(await p.evaluate(()=>!document.querySelector('#ob').hidden)){ await p.click('[data-ob=next]'); await p.waitForTimeout(150); }
const reset=async()=>{ await p.evaluate(()=>{ try{ if($("#sheet").classList.contains("on")) sheet(false); }catch(e){} const f=$("#fov"); if(f&&!f.hidden){ f.hidden=true; document.body.classList.remove("fovon"); F=null; } }); await p.waitForTimeout(80); };
// money demo first so money paths are exercised

for(const v of ['today','workout','calendar','focus','money','progress']){
  await p.evaluate(v=>location.hash='#'+v,v);await p.waitForTimeout(300);
  const n=await p.evaluate(()=>document.querySelectorAll('#scroller button, #scroller a[href^="#"], header button').length);
  for(let i=0;i<n;i++){
    await reset(); await p.evaluate(v=>{ if(location.hash!=='#'+v) location.hash='#'+v; },v); await p.waitForTimeout(60);
    const info=await p.evaluate(i=>{ const el=[...document.querySelectorAll('#scroller button, #scroller a[href^="#"], header button')][i]; if(!el||el.disabled||el.offsetParent===null) return null; if(el.id==='upSt'||el.id==='photoBtn'||el.id==='ttBtn') return null; const t=(el.id||el.textContent||'').trim().slice(0,25); el.click(); return t; },i);
    if(!info) continue; ctx=v+' / '+info; await p.waitForTimeout(250);
    // also click every button inside an opened sheet once (one level)
    const sn=await p.evaluate(()=>$("#sheet").classList.contains("on")?document.querySelectorAll('#sheetBody button').length:0);
    for(let j=0;j<Math.min(sn,25);j++){ const t2=await p.evaluate(j=>{ if(!$("#sheet").classList.contains("on")) return null; const el=[...document.querySelectorAll('#sheetBody button')][j]; if(!el||el.disabled) return null; if(el.dataset.close!==undefined||el.dataset.back!==undefined||el.dataset.login||el.id==='logout'||el.id==='delAcc') return null; const t=(el.id||el.textContent||'').trim().slice(0,20); el.click(); return t; },j); if(t2){ ctx=v+' / '+info+' / '+t2; await p.waitForTimeout(200);} }
  }
}
// Sanad questions
await reset(); await p.evaluate(()=>location.hash='#today');await p.waitForTimeout(300);
for(const k of ['week','exam','money','gym','protein','prayer']){ ctx='sanad '+k; await reset(); await p.evaluate(()=>openSanad()); await p.waitForTimeout(200); await p.click(`[data-ask="${k}"]`); await p.waitForTimeout(1000); }
console.log([...errs].join('\n')||'no errors');await b.close();})();
