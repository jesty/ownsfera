import {demoSystemSearchUrls} from './demo-presets.js';
import {demoActive} from './demo.js';
import {scanTiming,delayBetween} from './scan-settings.js';
import {randomUUID} from 'node:crypto';
import {VintedBrowser} from './scraper.js';
import {integrate} from './merge.js';
import {loadShared,loadUser,listUserIds,ROOT} from './multi-store.js';
import {canonicalSearchUrl,queryLabel} from './urls.js';
import {cacheImage,listingImagePath,cacheScreenshotImage,readCachedImage,enforceImageCacheLimit} from './images.js';
import {openStorage,metadata,waitForWebStorage} from './sqlite-store.js';
import {acquireLease,releaseLease,takeRequests,acknowledgeRequest,commitScan,setStatus} from './scan-queue.js';
import {startPerformanceMonitor} from './performance.js';
import type {Watch} from './model.js';
const owner=randomUUID(),browser=new VintedBrowser();
let stopped=false,scanning=false,currentUrl:string|null=null,nextCheck:string|null=null,message='Worker ready',started=0,held=false;
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function fileExists(path:string){const m=/^\/api\/images\/([a-f0-9]{64})$/.exec(path);return !!m&&!!await readCachedImage(m[1])}
function publish(){if(held)setStatus({scanning,message,nextCheck,currentUrl})}
async function subscriptions(){const urls=new Set<string>(demoSystemSearchUrls());for(const id of await listUserIds())if(demoActive(id))for(const s of (await loadUser(id)).subscriptions)urls.add(canonicalSearchUrl(s.url));return urls}
async function main(){
 const startup=new AbortController();
 const stop=()=>{stopped=true;startup.abort();void browser.close().catch(()=>{})};process.once('SIGINT',stop);process.once('SIGTERM',stop);
 if(!await waitForWebStorage(ROOT,{signal:startup.signal})||stopped)return;
 await openStorage(ROOT);
 if(metadata('json_import_v1')!=='complete')throw Error('Web storage migration marker missing');
 if(stopped)return;
 await enforceImageCacheLimit();
 startPerformanceMonitor(()=>({role:'scraper',scanning,currentUrl}));
 const heartbeat=setInterval(()=>{try{if(held&&!acquireLease(owner)){console.error('Scanner lease lost');process.exit(1)}if(held&&started&&Date.now()-started>60*60_000){console.error('Scanner watchdog timeout');process.exit(1)}publish()}catch(e){console.error('Scanner heartbeat failed',e);process.exit(1)}},5000);
 console.info('Scraper worker ready pid='+process.pid);
 let completed=0,lastUrl='',lastFinished=0;
 const pace=async(url:string)=>{while(!stopped&&lastUrl){const remaining=lastFinished+delayBetween(lastUrl,url,scanTiming())-Date.now();if(remaining<=0)break;await sleep(Math.min(remaining,1000))}};
 const finished=(url:string)=>{lastUrl=url;lastFinished=Date.now()};
 try{while(!stopped){
  if(process.env.SCAN_PAUSED==='true'){await sleep(2000);continue}
  if(!held){held=acquireLease(owner);if(!held){await sleep(2000);continue}}
  const shared=await loadShared(),active=await subscriptions(),requests=takeRequests();
  const due=completed+scanTiming().intervalSeconds*1000;
  const regular=Date.now()>=due||requests.some(r=>!r.url);
  const pending=new Set([...requests.map(r=>r.url).filter(u=>u&&active.has(u)),...(regular?[...active]:[])]);
  for(const r of requests)if(r.url&&!active.has(r.url))acknowledgeRequest(r.url,r.requested);
  if(!pending.size){for(const r of requests)if(!r.url)acknowledgeRequest(r.url,r.requested);if(regular||!active.size)completed=Date.now();nextCheck=active.size?new Date(Math.max(completed+scanTiming().intervalSeconds*1000,Date.now())).toISOString():null;publish();await sleep(1500);continue}
  scanning=true;nextCheck=null;const processed=new Set<string>();
  try{while(pending.size&&!stopped){
   const url=pending.values().next().value!;pending.delete(url);if(processed.has(url)||!(await subscriptions()).has(url))continue;processed.add(url);
   await pace(url);
   if(stopped)break;
   const freshShared=await loadShared();let watch:Watch=freshShared.watches.find(w=>w.url===url)||{id:randomUUID(),url,name:queryLabel(url),latest:[],seenIds:[],initialized:false};
   currentUrl=url;started=Date.now();message='Checking: '+watch.name;publish();
   try{
    const {items,request}=await browser.fetch(url,watch.seenIds);
    finished(url);
    try{
     const old=new Map(watch.latest.map(item=>[item.id,item]));const fresh=new Set(items.map(item=>item.id));const queue=[...items,...watch.latest.filter(item=>!fresh.has(item.id))];
     for(const item of queue){const prior=old.get(item.id);item.imageUrl ||=prior?.imageUrl;item.imagePath ||=prior?.imagePath;item.publishedAt ||=prior?.publishedAt;item.publicationPrecision ||=prior?.publicationPrecision;item.publicationCheckedAt ||=prior?.publicationCheckedAt;if(item.imagePath&&!await fileExists(item.imagePath))item.imagePath=undefined}
     // Only fetch a few detail pages per scan to avoid flooding Vinted.
     // Existing saved entries are backfilled over successive cycles.
     for(const item of queue.filter(item=>!item.publishedAt).sort((a,b)=>(a.publicationCheckedAt||'').localeCompare(b.publicationCheckedAt||'')).slice(0,6)){
      item.publicationCheckedAt=new Date().toISOString();
      await pace(item.url);if(stopped)break;
      const publication=await browser.publicationTime(request,item.url).finally(()=>finished(item.url));
      if(publication){item.publishedAt=publication.publishedAt;item.publicationPrecision=publication.publicationPrecision}
     }
     for(const item of queue.filter(item=>!item.imagePath||item.imageUrl&&item.imagePath!==listingImagePath(item.imageUrl)).slice(0,12)){
      if(item.imageUrl){await pace(item.imageUrl);if(stopped)break;item.imagePath=await cacheImage(item.imageUrl,request).finally(()=>finished(item.imageUrl!))||item.imagePath}
      if(!item.imagePath&&fresh.has(item.id)){const pic=await browser.screenshotImage(request,item.id);if(pic)item.imagePath=await cacheScreenshotImage(item.id,pic)}
     }

     const result=integrate(watch,queue,new Date().toISOString());
     commitScan(owner,result.watch,result.newItems.filter(x=>items.some(i=>i.id===x.id)));
     message=watch.name+': '+items.length+' listings, '+result.newItems.length+' new';
    }finally{await browser.release(request)}
   }catch(e){if(stopped)break;const detail=e instanceof Error?e.message:String(e);watch.error=detail;watch.lastChecked=new Date().toISOString();commitScan(owner,watch,[]);message='Error: '+watch.name+' — '+detail;console.error(message)}
   finally{if(!lastUrl||lastFinished<started)finished(url);currentUrl=null;started=0;publish()}
   if(!stopped)for(const r of requests)if(r.url===url)acknowledgeRequest(r.url,r.requested);
   for(const r of takeRequests()){const u=r.url;if(u&&!processed.has(u)){pending.delete(u);const rest=[...pending];pending.clear();pending.add(u);rest.forEach(x=>pending.add(x));if(!requests.some(x=>x.url===u&&x.requested===r.requested))requests.push(r)}}
  }if(!stopped)for(const r of requests)if(!r.url)acknowledgeRequest(r.url,r.requested);}finally{scanning=false;currentUrl=null;started=0;completed=Date.now();nextCheck=new Date(completed+scanTiming().intervalSeconds*1000).toISOString();publish()}
 }}finally{clearInterval(heartbeat);await browser.close().catch(()=>{});if(held){setStatus({scanning:false,message:'Worker stopped',nextCheck:null,currentUrl:null});releaseLease(owner)}}
}
main().catch(e=>{console.error('Scraper worker failed',e);process.exit(1)});
