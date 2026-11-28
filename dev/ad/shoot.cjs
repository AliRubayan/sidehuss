const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ar-SA'});
const p=await ctx.newPage(); p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:8788/?demo=1');await p.waitForTimeout(600);
while(await p.evaluate(()=>!document.querySelector('#ob').hidden)){ await p.click('[data-ob=next]'); await p.waitForTimeout(150); }
const go=async v=>{ await p.evaluate(()=>{try{ if($("#sheet").classList.contains("on")) sheet(false);}catch(e){}}); await p.evaluate(v=>location.hash='#'+v,v); await p.waitForTimeout(700); };
const snap=async n=>{ await p.waitForTimeout(500); await p.screenshot({path:__dirname+`/shots/${n}.jpg`,type:'jpeg',quality:92}); };
await go('today'); await snap('today'); await go('calendar'); await snap('calendar');
await go('workout'); await p.getByText('أبي أتمرن اليوم').click(); await p.waitForTimeout(900); await snap('workout2');
await go('today'); const inp=p.locator('#t-input input, #t-input textarea').first(); await inp.fill('صحن كبسة دجاج وبيبسي'); await inp.press('Enter'); await p.waitForTimeout(2500); await snap('food');
await go('money'); await p.getByText('جرّب بثلاث حسابات تجريبية').click(); await p.waitForTimeout(7000); await snap('money2');
await go('focus'); await p.getByText('ابدأ 25 دقيقة').click(); await p.waitForTimeout(3000); await snap('focus2');
await b.close();})();
