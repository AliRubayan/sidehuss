const REPO=new URL("../../",import.meta.url).pathname.replace(/\/$/,"");
import http from "node:http"; import {DatabaseSync} from "node:sqlite"; import fs from "node:fs";
const sq=new DatabaseSync(":memory:"); for(const f of fs.readdirSync(REPO+"/migrations").sort()) sq.exec(fs.readFileSync(REPO+"/migrations/"+f,"utf8"));
let q=0; const st=(sql,a=[])=>({sql,a,bind:(...x)=>st(sql,x),all:async()=>{q++;return {results:sq.prepare(sql).all(...a)}},first:async()=>{q++;return sq.prepare(sql).get(...a)||null},run:async()=>{q++;sq.prepare(sql).run(...a);return {}},_r(){sq.prepare(sql).run(...a)}});
const DB={prepare:s=>st(s),batch:async L=>{q++;L.forEach(x=>x._r());return []}};
const store=new Map(); const KV={get:async(k,t)=>{const v=store.get(k);return v==null?null:t==="json"?JSON.parse(v):v},put:async(k,v)=>store.set(k,String(v)),delete:async k=>store.delete(k)};
const {onRequest}=await import(REPO+"/functions/api/[[path]].js"); const env={KV,DB};
const call=async(path,body)=>{const r=await onRequest({request:new Request("http://x/api/"+path,{method:body?"POST":"GET",headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env,params:{path:path.split("/")}});return r.json()};
await call("push/key"); let got=0,fetches=0; const srv=http.createServer((rq,s)=>{got++;s.writeHead(201);s.end()}).listen(8899);
for(let i=0;i<100;i++) sq.prepare("INSERT INTO push_jobs (id, ep, at, msg, cancelled) VALUES (?,?,?,?,0)").run("j"+i,"http://127.0.0.1:8899/u"+i,Date.now()-1000,JSON.stringify({t:"x"+i,b:""}));
const cron=(await import(REPO+"/cron-worker/worker.js")).default;
const of=globalThis.fetch; globalThis.fetch=(...a)=>{fetches++;return of(...a)};
for(let m=0;m<3;m++){ q=0;fetches=0; await new Promise(r=>cron.scheduled({}, {KV,DB},{waitUntil:p=>p.then(r)})); console.log("run",m+1,"d1 queries",q,"fetches",fetches,"left",sq.prepare("SELECT count(*) n FROM push_jobs").get().n,"received",got); }
console.log("msg u5:",(await call("push/msg?h=x")).t); srv.close();
