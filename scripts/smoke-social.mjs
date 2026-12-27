import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const temp=await mkdtemp(join(tmpdir(),'ownsfera-smoke-'));
const port=await new Promise((resolve,reject)=>{
 const socket=createServer();
 socket.once('error',reject);socket.listen(0,'127.0.0.1',()=>{const p=socket.address().port;socket.close(()=>resolve(p))});
});
const origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--import','tsx','src/server.ts'],{
 env:{...process.env,PORT:String(port),HOST:'127.0.0.1',OPEN_BROWSER:'0',SCAN_PAUSED:'true',WATCH_DATA_DIR:temp,PUBLIC_URL:'',SESSION_SECRET:''},
 stdio:['ignore','pipe','pipe']
});
let logs='';child.stdout.on('data',d=>{logs+=d.toString()});child.stderr.on('data',d=>{logs+=d.toString()});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function get(path){
 const r=await fetch(origin+path,{signal:AbortSignal.timeout(5000)});return {status:r.status,text:await r.text(),headers:r.headers};
}
try{
 let ready=false;
 for(let attempt=0;attempt<80;attempt++){
  if(child.exitCode!==null)break;
  try{const r=await get('/social');if(r.status===200){assert.match(r.text,/social-root/);ready=true;break}}catch{}
  await pause(150);
 }
 assert.ok(ready,'Social route did not become ready: '+logs.slice(-3000));
 const [actions,js,css,state,missing]=await Promise.all([
  get('/'),get('/social-app.js'),get('/social.css'),get('/api/me'),get('/social/u/'+'a'.repeat(40)+'/rss.xml')
 ]);
 assert.equal(actions.status,200,'Signed-in root must open unified Feed');
 assert.match(actions.text,/social-root/);
 assert.match((await get('/auction')).text,/social-root/);
 assert.match((await get('/social/create/circles')).text,/social-root/);
 assert.match((await get('/?add='+encodeURIComponent('https://www.vinted.it/catalog?search_text=coat'))).text,/social-root/);
 assert.equal(js.status,200,'React bundle must be served');
 assert.ok(js.text.length>20_000);
 assert.equal(css.status,200);
 assert.equal(state.status,200,'ownsfera auth is shared with Social routes');
 assert.equal(missing.status,404,'Nonexistent public feeds must not be invented');
 const stale=await fetch(origin+'/api/me',{headers:{'X-SecondWatch-Profile':'old'}});assert.equal(stale.status,409);
 const discovery=await get('/.well-known/ownsfera.json');assert.equal(discovery.status,200);assert.match(JSON.parse(discovery.text).publicKey,/BEGIN PUBLIC KEY/);
 assert.equal((await get('/.well-known/secondwatch.json')).status,404);
 console.log('ownsfera smoke passed: unified Feed, legacy redirects, Social React, assets, shared session, public RSS routing');
}finally{
 child.kill('SIGTERM');
 await pause(350);
 if(child.exitCode===null)child.kill('SIGKILL');
 await rm(temp,{recursive:true,force:true});
}
