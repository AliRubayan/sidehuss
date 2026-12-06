// Local stand-in for Cloudflare Pages: serves public/ and runs functions/api with a fake KV,
// plus a fake DeepSeek so the whole flow can be tested without keys or network.
const REPO=new URL("../",import.meta.url).pathname.replace(/\/$/,"");
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=REPO+"/public";
const { onRequest } = await import(REPO+"/functions/api/[[path]].js");
const store=new Map();
const KV={ async get(k,t){ const v=store.get(k); if(v==null) return null; return t==="json"?JSON.parse(v):v; }, async put(k,v){ store.set(k,String(v)); },
  async list({prefix}){ return {keys:[...store.keys()].filter(k=>k.startsWith(prefix)).sort().map(name=>({name}))}; } };
globalThis.__KV=KV;
import { DatabaseSync } from "node:sqlite";
import { createHash, createPrivateKey, sign as nodeSign } from "node:crypto"; import { readFileSync } from "node:fs";
const sdb=new DatabaseSync(":memory:"); for(const m of fs.readdirSync(REPO+"/migrations").sort()) sdb.exec(fs.readFileSync(REPO+"/migrations/"+m,"utf8"));
const prep=sql=>{ let args=[]; const o={ bind:(...a)=>{ args=a.map(x=>x===undefined?null:x); return o; }, first:async()=>sdb.prepare(sql).get(...args)??null, all:async()=>({results:sdb.prepare(sql).all(...args)}), run:async()=>{ const r=sdb.prepare(sql).run(...args); return {meta:{changes:Number(r.changes)}}; } }; return o; };
const DB={prepare:prep,batch:async l=>{ const out=[]; for(const p of l) out.push(await p.run()); return out; }};
globalThis.__DB=sdb;
// fake Google: our own RSA key, served as Google's JWKS
const kp=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const pubJwk={...(await crypto.subtle.exportKey("jwk",kp.publicKey)),kid:"k1",alg:"RS256",use:"sig"};
const realFetch=globalThis.fetch; globalThis.fetch=(u,o)=>(String(u).startsWith("https://www.googleapis.com/oauth2/v3/certs")||String(u).startsWith("https://appleid.apple.com/auth/keys"))?Promise.resolve(new Response(JSON.stringify({keys:[pubJwk]}),{headers:{"content-type":"application/json"}})):realFetch(u,o);
const b64u=u8=>Buffer.from(u8).toString("base64url");
async function mint(sub,nonce,email,apple){ const h=b64u(Buffer.from(JSON.stringify({alg:"RS256",kid:"k1",typ:"JWT"}))), p=b64u(Buffer.from(JSON.stringify(apple?{iss:"https://appleid.apple.com",aud:"com.dabbir.app",sub,email,nonce,exp:Math.floor(Date.now()/1000)+600}:{iss:"https://accounts.google.com",aud:"test-client",sub,email,name:"علي الربيعان",nonce,exp:Math.floor(Date.now()/1000)+600}))); const sig=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",kp.privateKey,Buffer.from(h+"."+p))); return h+"."+p+"."+b64u(sig); }
// fake App Store: purchases signed by the test chain in dev/tests/fixtures/appstore
const FIX=new URL("./tests/fixtures/appstore/",import.meta.url), fixPem=f=>readFileSync(new URL(f,FIX),"utf8").replace(/-----[^-]+-----|\s/g,""), fixDer=f=>Buffer.from(fixPem(f),"base64");
function mintSub(q){ const now=Date.now(), h=b64u(Buffer.from(JSON.stringify({alg:"ES256",x5c:["leaf.pem","int.pem","root.pem"].map(fixPem)}))),
  p=b64u(Buffer.from(JSON.stringify({bundleId:"com.dabbir.app",productId:q.get("product")||"dabbir.plus.monthly",originalTransactionId:q.get("orig")||"1000",transactionId:"t"+now,
    purchaseDate:+(q.get("start")||now-864e5),expiresDate:+(q.get("exp")||now+29*864e5),signedDate:now})));
  return h+"."+p+"."+b64u(nodeSign("sha256",Buffer.from(h+"."+p),{key:createPrivateKey(readFileSync(new URL("leaf.p8",FIX))),dsaEncoding:"ieee-p1363"})); }
const env={ KV, DB, GOOGLE_CLIENT_ID:"test-client", DEEPSEEK_API_KEY:"test", DEEPSEEK_BASE:"http://127.0.0.1:8799", AI_VENDOR:"groq" /* the local stand-in plays the provider the Dabbir app names */, MAIL_DOMAIN:"routine.test", ADMIN_KEY:"adm", DEMO_OPEN:"1", DEV:"1", APPLE_ROOT_SHA256:createHash("sha256").update(fixDer("root.pem")).digest("hex"), ...(process.env.DEV_AI_FIXED ? { AI_KEY:"test", AI_BASE:"http://127.0.0.1:8799", AI_MODEL:"openai/gpt-oss-120b" } : {}) };
// fake DeepSeek
http.createServer(async (req,res)=>{ let b=""; for await (const c of req) b+=c; const j=JSON.parse(b), sys=j.messages[0].content, u=j.messages[j.messages.length-1].content;
  const hasImg=JSON.stringify(j.messages).includes("image_url");
  let out={};
  if(/timetables/.test(sys)) out={courses:[{t:"تفاضل وتكامل ١",days:[0,2],start:"8:00",dur:90},{t:"فيزياء ١٠١",days:[1,3],start:"10:00",dur:75},{t:"",days:[1]}]};
  else if(/Saudi shop or payee names/.test(sys)){ const names=JSON.parse(sys.split("Names: ")[1]); out={cats:Object.fromEntries(names.map(n=>[n,/HUNGER/i.test(n)?"food":"other"]))}; }
  else if(/bank statements/.test(sys)) out={bank:"الراجحي",opening:2500,closing:null,txs:[{date:"2026-11-02",desc:"هنقرستيشن",amount:-48},{date:"2026-11-03",desc:"راتب",amount:3000},{date:"2026-11-05",desc:"بنده",amount:-210.5},{date:"bad",desc:"x",amount:-1}]};
  else if(/CANDIDATES/.test(sys)){ const id=((sys.split("CANDIDATES:")[1]||"").match(/"id":"([^"]+)"/)||[])[1]; out={items:id?[{said:u,id,units:null,grams:350,est:null},{said:"بيبسي",id:null,est:{kcal:150,p:0,c:39,f:0}}]:[{said:u,id:null,est:{kcal:610,p:28,c:70,f:22}}],note:"افترضت صحن عادي"}; }
  else if(/into a personal app/.test(sys)) out={items:[{kind:"food",what:"قهوة",said:"شريت قهوة بـ18"},{kind:"gym",exercise:"سكوات",sets:3,reps:8,kg:80,said:"سكوات"},{kind:"task",title:"تسليم التقرير",due:"2026-11-29",time:null,said:"ذكرني"},{kind:"food",what:"شاورما",said:"تغديت شاورما"}]};
  else if(/app actions/.test(sys)) out={actions:[{kind:"task",title:"واجب فيزياء",cat:"uni",due:"2026-11-19",time:"20:00",est:90,type:"assignment"},{kind:"exam",course:"تفاضل",date:"2026-11-25"},{kind:"task",title:"اتصل على أبوي",cat:"life",due:null,est:10,type:"task"}]};
  else if(/hypertrophy coach/.test(sys)) out={items:[{type:"vol",m:"sdelt",d:2,text:"زد مجموعتين للكتف الجانبي"},{type:"swap",session:"دفع",from:"بنش بريس",to:"ضغط صدر بالدمبل",text:"بدّل البنش بالدمبل"},{type:"note",text:"كل شي ماشي زين"}]};
  else if(/nutrition/.test(sys)) out={name:"مطازيز",kcal:610,protein:28,carbs:70,fat:22,parts:[{n:"مطازيز",kcal:610,protein:28}],note:"افترضت صحن متوسط"};
  else if(/سند/.test(sys)) out={reply:"أسبوعك زين! بروتينك متوسط "+(sys.match(/متوسط بروتين ([\d.–]+)/)||[])[1]+" غ.\nزد وجبة بعد التمرين."};
  else if(/LMS/.test(sys)) out={tasks:[{title:"واجب ٢ برمجة",course:"CS101",due:"2026-11-20",kind:"assignment"},{title:"تنبيه عام",kind:"announcement"}]};
  res.writeHead(200,{"content-type":"application/json"}); res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(out)}}],_img:hasImg})); }).listen(8799);
const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".png":"image/png",".webmanifest":"application/manifest+json",".json":"application/json"};
http.createServer(async (req,res)=>{ const u=new URL(req.url,"http://x");
  if(u.pathname==="/__mintsub"){ res.end(mintSub(u.searchParams)); return; }
  if(u.pathname==="/__mint"){ res.end(await mint(u.searchParams.get("sub"),u.searchParams.get("nonce"),u.searchParams.get("email"),u.searchParams.get("apple"))); return; }
  if(u.pathname==="/__push"){ const code=u.searchParams.get("code"); const items=[{id:"a1",title:"واجب ٢ برمجة",course:"CS101",due:"2026-11-20",kind:"assignment"},{id:"v1",kind:"verify",link:"https://mail-settings.google.com/mail/vf-test"}]; store.set("inbox:"+code,JSON.stringify(items)); res.end("ok"); return; }
  if(u.pathname.startsWith("/api/")){ let body=[]; for await (const c of req) body.push(c); body=Buffer.concat(body);
    const r=new Request("http://localhost:8788"+req.url,{method:req.method,headers:{...req.headers,"cf-connecting-ip":"1.2.3.4"},body:["GET","HEAD"].includes(req.method)?undefined:body});
    const out=await onRequest({request:r,env,params:{path:u.pathname.slice(5).split("/")}}); res.writeHead(out.status,Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); return; }
  let f=path.join(ROOT,u.pathname==="/"?"index.html":u.pathname); if(!f.startsWith(ROOT)||!fs.existsSync(f)){ res.writeHead(404); res.end("nf"); return; }
  res.writeHead(200,{"content-type":types[path.extname(f)]||"application/octet-stream"}); fs.createReadStream(f).pipe(res); }).listen(8788,()=>console.log("dev on 8788"));
