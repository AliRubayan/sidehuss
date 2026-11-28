const {chromium}=require('playwright');
(async()=>{const [html,out,secs]=process.argv.slice(2);const T=+secs,fps=30;const b=await chromium.launch();const p=await b.newPage({viewport:{width:540,height:960},deviceScaleFactor:2});
await p.goto('file://'+html.split('#')[0]+(html.includes('#')?'#'+html.split('#').slice(1).join('#'):''));await p.evaluate(()=>document.fonts.ready);
for(let i=0;i<Math.round(T*fps);i++){await p.evaluate(([t,T])=>render(t,T),[i/fps,T]);await p.screenshot({path:`${out}/f${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:90});}
await b.close()})();
