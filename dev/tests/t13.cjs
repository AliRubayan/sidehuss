const {chromium}=require('playwright');
async function phone(b,label,errs){ const ctx=await b.newContext({viewport:{width:400,height:860}});
  await ctx.route(/\/api\/auth\/start/,async route=>{ const resp=await route.fetch({maxRedirects:0}); const loc=resp.headers()["location"]; const u=new URL(loc), nonce=u.searchParams.get("nonce"), state=u.searchParams.get("state"), ru=u.searchParams.get("redirect_uri");
    const tok=await (await fetch(`http://localhost:8788/__mint?sub=ali-1&email=ali@x.com&nonce=${nonce}`)).text();
    route.fulfill({status:200,headers:{"content-type":"text/html","set-cookie":resp.headers()["set-cookie"]},body:`<form method="post" action="${ru}"><input name="id_token" value="${tok}"><input name="state" value="${state}"></form><script>document.forms[0].submit()</script>`}); });
  const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(label+': '+e.message)); return {ctx,p}; }
(async()=>{ const b=await chromium.launch(), errs=[], L=x=>console.log(x);
  // cookies: the Secure SameSite=None cookie on http://localhost — allow by using localhost (Chromium treats localhost as secure)
  const A1=await phone(b,"A",errs); const p=A1.p;
  await p.goto('http://localhost:8788/'); await p.waitForTimeout(800);
  L("welcome buttons: "+await p.evaluate(()=>[...document.querySelectorAll('[data-login]')].map(x=>x.dataset.login).join(",")));
  await p.click('[data-login="google"]'); await p.waitForURL(/localhost:8788\/(\?|$)/,{timeout:10000}).catch(()=>{}); await p.waitForTimeout(1500);
  L("after login url="+p.url()+" token="+!!(await p.evaluate(()=>localStorage.getItem("routine.token")))+" obStep="+await p.evaluate(()=>obStep)+" name="+await p.evaluate(()=>obP&&obP.name));
  while(await p.evaluate(()=>!document.querySelector('#ob').hidden)){ await p.click('[data-ob=next]'); await p.waitForTimeout(120); }
  await p.waitForTimeout(3500);
  L("A rev after onboarding: "+await p.evaluate(()=>A._rev)+" dirty="+await p.evaluate(()=>A._dirty)+" owner="+await p.evaluate(()=>A._owner));
  await p.evaluate(()=>{ change(()=>{ addTaskDraft({title:"مهمة من جوال أ",cat:"study",due:TODAY,est:30}); },"x"); }); await p.waitForTimeout(3500);
  L("A rev after task: "+await p.evaluate(()=>A._rev));
  // phone B signs in to same account
  const B1=await phone(b,"B",errs); const q=B1.p;
  await q.goto('http://localhost:8788/'); await q.waitForTimeout(800); await q.click('[data-login="google"]'); await q.waitForTimeout(2500);
  L("B: onboarding hidden="+await q.evaluate(()=>document.querySelector('#ob').hidden)+" tasks="+await q.evaluate(()=>A&&A.tasks.map(t=>t.title).join("|"))+" rev="+await q.evaluate(()=>A&&A._rev));
  // concurrent edits: both add tasks, B pushes first, then A
  await q.evaluate(()=>{ change(()=>{ addTaskDraft({title:"مهمة من جوال ب",cat:"study",due:TODAY,est:30}); td().water=1.5; },"x"); });
  await p.evaluate(()=>{ change(()=>{ addTaskDraft({title:"مهمة ثانية من أ",cat:"life",due:TODAY,est:15}); td().protein=50; },"x"); });
  await p.waitForTimeout(6000);
  await q.evaluate(()=>syncPull()); await p.evaluate(()=>syncPull()); await p.waitForTimeout(1500);
  L("A tasks: "+await p.evaluate(()=>A.tasks.map(t=>t.title).join("|"))+" water="+await p.evaluate(()=>td().water)+" protein="+await p.evaluate(()=>td().protein)+" rev="+await p.evaluate(()=>A._rev));
  L("B tasks: "+await q.evaluate(()=>A.tasks.map(t=>t.title).join("|"))+" water="+await q.evaluate(()=>td().water)+" protein="+await q.evaluate(()=>td().protein)+" rev="+await q.evaluate(()=>A._rev));
  // snapshots
  L("snapshots: "+await p.evaluate(async()=>JSON.stringify((await api("sync/snapshots")).days)));
  // claim flow: C starts sign-in (rid), sign-in completes in another context D using C's rid
  const C1=await phone(b,"C",errs); const c=C1.p; await c.goto('http://localhost:8788/'); await c.waitForTimeout(600);
  await c.evaluate(()=>localStorage.setItem("routine.rid","rid123|"+Date.now()));
  const D1=await phone(b,"D",errs); await D1.p.goto('http://localhost:8788/api/auth/start?p=google&rid=rid123'); await D1.p.waitForTimeout(1500);
  await c.waitForTimeout(5000);
  L("C claimed token="+!!(await c.evaluate(()=>localStorage.getItem("routine.token")))+" ob hidden="+await c.evaluate(()=>document.querySelector('#ob').hidden));
  // logout B, delete account A
  await q.evaluate(()=>doLogout()); await q.waitForTimeout(1000); L("B after logout token="+await q.evaluate(()=>localStorage.getItem("routine.token"))+" data="+!!(await q.evaluate(()=>localStorage.getItem("routine.v1"))));
  await p.evaluate(()=>doDeleteAccount()); await p.waitForTimeout(1000);
  const left=await (await fetch('http://localhost:8788/api/health')).json(); L("health "+JSON.stringify(left));
  console.log("ERRORS",errs); await b.close(); })();
