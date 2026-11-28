const REPO=new URL("../../",import.meta.url).pathname.replace(/\/$/,"");
import http from "node:http";
const store=new Map(); const KV={get:async(k,t)=>{const v=store.get(k); return v==null?null:t==="json"?JSON.parse(v):v;},put:async(k,v)=>store.set(k,String(v)),delete:async k=>store.delete(k)};
const {onRequest}=await import(REPO+"/functions/api/[[path]].js");
const env={KV};
const call=async(path,body)=>{ const r=await onRequest({request:new Request("http://x/api/"+path,{method:body?"POST":"GET",headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,params:{path:path.split("/")}}); return r.json(); };
const key=(await call("push/key")).key;
let got=null; const srv=http.createServer((q,s)=>{ got=q.headers; s.writeHead(201); s.end(); }).listen(8899);
// endpoint must be https in API; schedule then rewrite job endpoint to local http for the test
await call("push/at",{sub:{endpoint:"https://push.example/abc"},at:Date.now()+40000,msg:{t:"خلصت جلسة التركيز",b:"x",tag:"focus"}});
for(const [k,v] of store) if(k.startsWith("pq:")){ const L=JSON.parse(v); L.forEach(j=>j.ep="http://127.0.0.1:8899/abc"); store.set(k,JSON.stringify(L)); }
const cron=(await import(REPO+"/cron-worker/worker.js")).default;
// move clock forward
const real=Date.now; Date.now=()=>real()+60000;
await new Promise(r=>cron.scheduled({}, {KV}, {waitUntil:p=>p.then(r)}));
Date.now=real;
console.log("auth:",got&&got.authorization.slice(0,60)+"…", "ttl:",got&&got.ttl);
const jwt=got.authorization.match(/t=([^,]+)/)[1], [h,p,sg]=jwt.split(".");
const b=s=>Buffer.from(s.replace(/-/g,"+").replace(/_/g,"/"),"base64");
const pub=await crypto.subtle.importKey("raw",b(key),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
console.log("signature valid:",await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,b(sg),new TextEncoder().encode(h+"."+p)), JSON.parse(b(p)));
const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("http://127.0.0.1:8899/abc"))).slice(0,12)].map(x=>x.toString(16).padStart(2,"0")).join("");
console.log("message stored:",store.get("pm:"+hash));
srv.close();
