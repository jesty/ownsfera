import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readdir,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {openStorage,closeStorage,putRecord,getRecord,setMetadata,waitForWebStorage} from './sqlite-store.js';
import {enqueueScan,takeRequests,acknowledgeRequest,acquireLease,releaseLease,ensureWatch,commitScan,readScanCooldown,writeScanCooldown} from './scan-queue.js';
import {LOCAL_USER_ID} from './auth.js';
import type {Shared} from './multi-store.js';
import type {Watch} from './model.js';
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function until<T>(fn:()=>T|undefined|Promise<T|undefined>,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v!==undefined)return v;await sleep(100)}throw Error('Timed out waiting for worker or web server')}
test('durable scan commands and fenced commits',async()=>{
 const root=await mkdtemp(join(tmpdir(),'sw-queue-'));
 try{
 await openStorage(root);
 const url='https://www.vinted.it/catalog?search_text=test',watch:Watch={id:'a',url,name:'test',latest:[],seenIds:[],initialized:false};
 putRecord('shared','searches',{version:2,watches:[],settings:{pollMs:180000,betweenSearchMs:5000}});
 enqueueScan(url);const request=takeRequests()[0];assert.equal(takeRequests().length,1);
 await sleep(2);enqueueScan(url);acknowledgeRequest(url,request.requested);assert.equal(takeRequests().length,1);
 assert.equal(acquireLease('one'),true);assert.equal(acquireLease('two'),false);
 ensureWatch(watch);assert.throws(()=>commitScan('two',watch,[]),/lease/);
 const cooldown={failures:2,retryAt:Date.now()+900000};
 assert.throws(()=>writeScanCooldown('two','vinted.it',cooldown),/lease/);
 writeScanCooldown('one','vinted.it',cooldown);assert.deepEqual(readScanCooldown('vinted.it'),cooldown);assert.equal(readScanCooldown('vinted.de'),undefined);
 commitScan('one',{...watch,initialized:true},[]);
 assert.equal(getRecord<Shared>('shared','searches')!.watches[0].initialized,true);
 const next=takeRequests()[0];acknowledgeRequest(url,next.requested);assert.equal(takeRequests().length,0);
 releaseLease('one');assert.equal(acquireLease('two'),true);releaseLease('two');
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
test('worker waits for migration marker and can stop or time out before it exists',async()=>{
 const root=await mkdtemp(join(tmpdir(),'sw-ready-'));
 try{
  const controller=new AbortController();
  const aborted=waitForWebStorage(root,{timeoutMs:1000,pollMs:10,signal:controller.signal});
  controller.abort();assert.equal(await aborted,false);
  await assert.rejects(waitForWebStorage(root,{timeoutMs:30,pollMs:10}),/Timed out/);
  let ready=false;
  const waiting=waitForWebStorage(root,{timeoutMs:5000,pollMs:10}).then(value=>{ready=value;return value});
  await openStorage(root);
  await sleep(30);assert.equal(ready,false);
  setMetadata('json_import_v1','complete');assert.equal(await waiting,true);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
test('supervisor never launches the scanner; existing search history stays readable and messaging restarts',{timeout:90000,skip:process.platform==='win32'},async()=>{
 const root=await mkdtemp(join(tmpdir(),'sw-process-'));
 const listener=createServer();await new Promise<void>(r=>listener.listen(0,'127.0.0.1',r));const port=(listener.address() as {port:number}).port;await new Promise<void>(r=>listener.close(()=>r()));
 const url='https://www.vinted.it/catalog?search_text=coat';
 const key='a'.repeat(64),pic=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR+sAAAAASUVORK5CYII=','base64');
 const imageDir=join(root,'shared','images');await mkdir(imageDir,{recursive:true});await writeFile(join(imageDir,key),pic);
 const item={id:'123',title:'Saved listing',url:'https://www.vinted.it/items/123',firstSeen:'2026-11-30T00:00:00Z',imagePath:'/api/images/'+key};
 const watch:Watch={id:'shared-watch',url,name:'Coat',latest:[item],seenIds:[item.id],initialized:true};
 await openStorage(root);
 const historical={version:2 as const,watches:[watch],settings:{pollMs:240000,betweenSearchMs:7310}};
 putRecord('shared','searches',historical);
 putRecord('watch-user',LOCAL_USER_ID,{version:2,subscriptions:[{id:'saved-watch',url,name:'My saved search'}]});
 setMetadata('json_import_v1','complete');closeStorage();
 const child=spawn(process.execPath,['--import','tsx','src/supervisor.ts'],{env:{...process.env,SERVICE_ROLE:'all',SCAN_PAUSED:'false',SCAN_INTERVAL_SECONDS:'retired',SCAN_DELAY_SECONDS:'retired',WATCH_DATA_DIR:root,PORT:String(port),HOST:'127.0.0.1',PUBLIC_URL:'',SESSION_SECRET:'',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',FACEBOOK_APP_ID:'',FACEBOOK_APP_SECRET:'',DEMO_MODE:'false',OPEN_BROWSER:'0'},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);
 const workerPids=()=>[...output.matchAll(/Supervisor started scraper pid=(\d+)/g)].map(m=>Number(m[1]));
 const messagingPids=()=>[...output.matchAll(/Messaging worker ready pid=(\d+)/g)].map(m=>Number(m[1]));
 const webPids=()=>[...output.matchAll(/Supervisor started web pid=(\d+)/g)].map(m=>Number(m[1]));
 const get=async(path='/',init?:RequestInit)=>{try{return await fetch('http://127.0.0.1:'+port+path,init)}catch{return undefined}};
 try{
 await until(async()=>{const r=await get();return r&&r.status<500?true:undefined});
 const pid=await until(()=>messagingPids().at(-1));const web=webPids()[0];
 assert.deepEqual(workerPids(),[]);
 const state=await (await get('/api/state'))!.json();
 assert.equal(state.scanning,false);assert.equal(state.nextCheck,null);assert.equal(state.betweenSearchMs,7310);
 assert.equal(state.watches.length,1);assert.equal(state.watches[0].id,'saved-watch');assert.equal(state.watches[0].cachedCount,1);
 const feed=await (await get('/api/feed'))!.json();assert.deepEqual(feed.items[0].item,item);
 const image=await get('/api/images/'+key);assert.equal(image?.status,200);assert.equal(image?.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await image!.arrayBuffer()),pic);
 assert.equal((await get('/api/images/'+'b'.repeat(64)))?.status,404);
 for(const path of ['/api/watches','/api/scan','/api/cache/clear']){
  const rejected=await get(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,name:'New search'})});
  assert.equal(rejected?.status,410);
 }
 assert.equal((await get('/api/watches',{method:'POST',headers:{Origin:'https://unrelated.example','Content-Type':'application/json'},body:JSON.stringify({url})}))?.status,403);
 const saved=await (await get('/api/state'))!.json();assert.deepEqual(saved.watches,state.watches);
 process.kill(pid,'SIGKILL');
 const response=await get();assert.ok(response&&response.status<500,'HTTP remains available after messaging crash');
 const replacement=await until(()=>messagingPids().find(p=>p!==pid));assert.notEqual(replacement,pid);
 assert.deepEqual(webPids(),[web]);assert.deepEqual(workerPids(),[]);assert.ok((await get())!.status<500);
 assert.deepEqual(await readFile(join(imageDir,key)),pic);
 await openStorage(root);try{assert.deepEqual(getRecord<Shared>('shared','searches'),historical)}finally{closeStorage()}
 }catch(e){throw Error(String(e)+'\n'+output.slice(-8000))}finally{
 child.kill('SIGTERM');await Promise.race([new Promise<void>(r=>child.once('exit',()=>r())),sleep(12000)]);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await rm(root,{recursive:true,force:true});
 }
});

test('legacy scanner entry points are idle and stop cleanly without touching storage',{timeout:30000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'sw-retired-'));
 try{
  for(const entry of ['src/scraper-worker.ts','src/supervisor.ts']){
   const child=spawn(process.execPath,['--import','tsx',entry],{env:{...process.env,SERVICE_ROLE:'scraper',WATCH_DATA_DIR:root,SCAN_PAUSED:'false'},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);
   const done=new Promise<number|null>(resolve=>child.once('exit',code=>resolve(code)));
   try{
    await until(()=>output.includes('Marketplace collection disabled')?true:undefined,5000);
    assert.deepEqual(await readdir(root),[]);
    assert.doesNotMatch(output,/Supervisor started|Scraper worker ready/);
    child.kill('SIGTERM');
    assert.equal(await done,0);
   }finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await done}
  }
 }finally{await rm(root,{recursive:true,force:true})}
});
