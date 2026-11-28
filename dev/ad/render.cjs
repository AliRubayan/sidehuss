const {chromium}=require('playwright'); const {spawn}=require('child_process'); const fs=require('fs');
(async()=>{const b=await chromium.launch({args:['--allow-file-access-from-files']});
const p=await b.newPage({viewport:{width:1080,height:1920}});
await p.goto('file://'+__dirname+'/ad.html'); await p.evaluate(()=>document.fonts.ready);
const S=await p.evaluate(()=>SCENES); const FPS=30; fs.mkdirSync(__dirname+'/scenes',{recursive:true});
for(let i=0;i<S.length;i++){
  const n=Math.round(S[i].d*FPS), tmp=__dirname+`/scenes/tmp${i}.mp4`;
  const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-vf','format=yuv420p','-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-r','30',tmp]);
  const done=new Promise(r=>ff.on('close',r));
  for(let f=0;f<n;f++){ await p.evaluate(([i,t])=>render(i,t),[i,f/FPS]); const buf=await p.screenshot({type:'jpeg',quality:92}); if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r)); }
  ff.stdin.end(); const code=await done; if(code===0) fs.renameSync(tmp,__dirname+`/scenes/s${i}.mp4`); console.log('scene',i,n,'frames',code);
}
await b.close();})();
