const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:400,height:860}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8788/');await p.waitForTimeout(400);
for(let i=0;i<7;i++){ if(i===4) await p.waitForTimeout(3200);
  if(i===3){ await p.click('[data-inj="knee"]'); await p.click('[data-focus="sdelt"]'); await p.click('[data-smin="75"]'); await p.waitForTimeout(100); }
  if(i===1){ await p.click('[data-goal="lose"]'); await p.waitForTimeout(100); }
  await p.evaluate(()=>{ const s=document.querySelector('#ob .ob-body'); }); await p.screenshot({path:require('path').join(__dirname,`../out/ob${i}.png`),fullPage:false});
  const h=await p.evaluate(()=>document.querySelector('#ob .ob-body').scrollHeight); if(h>700){ await p.evaluate(()=>{ document.querySelector('#ob .ob-body').scrollTop=9999; }); await p.waitForTimeout(100); await p.screenshot({path:require('path').join(__dirname,`../out/ob${i}b.png`)}); }
  await p.click('[data-ob=next]'); await p.waitForTimeout(300); }
console.log(errs); await b.close();})();
