import {demoSystemSearchUrls} from './demo-presets.js';
import {demoActive} from './demo.js';
import {scanTiming,delayBetween,scanDomain} from './scan-settings.js';
import {randomUUID} from 'node:crypto';
import {RetiredMarketplaceBrowser} from './scraper.js';
import {MarketplaceBackoff} from './modules/searches/marketplace-backoff.js';
import {eligibleSearches,nextScanTime} from './modules/searches/scan-scheduling.js';
import {executeScheduledSearch,scanIdentity} from './modules/searches/scan-execution.js';
import {enrichSearch} from './modules/searches/enrich-search.js';
import {loadShared,loadUser,listUserIds,ROOT} from './multi-store.js';
import {canonicalSearchUrl,queryLabel} from './urls.js';
import {cacheImage,listingImagePath,cacheScreenshotImage,readCachedImage,enforceImageCacheLimit} from './images.js';
import {openStorage,metadata,waitForWebStorage} from './sqlite-store.js';
import {acquireLease,releaseLease,takeRequests,acknowledgeRequest,commitScan,setStatus,readScanCooldown,writeScanCooldown} from './scan-queue.js';
import {startPerformanceMonitor} from './performance.js';
import type {Watch} from './model.js';
const owner=randomUUID(),browser=new RetiredMarketplaceBrowser();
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
 startPerformanceMonitor(()=>({role:'scraper',scanning,currentSearch:currentUrl?scanIdentity(currentUrl):null}));
 const heartbeat=setInterval(()=>{try{if(held&&!acquireLease(owner)){console.error('Scanner lease lost');process.exit(1)}if(held&&started&&Date.now()-started>60*60_000){console.error('Scanner watchdog timeout');process.exit(1)}publish()}catch(e){console.error('Scanner heartbeat failed',e);process.exit(1)}},5000);
 console.info('Scraper worker ready pid='+process.pid);
 let completed=0,lastUrl='',lastFinished=0;
 const backoff=new MarketplaceBackoff({read:readScanCooldown,write:(domain,state)=>writeScanCooldown(owner,domain,state)});
 const retryAt=(url:string)=>backoff.retryAt(scanDomain(url));
 const ready=(url:string)=>backoff.ready(scanDomain(url));
 const pace=async(url:string)=>{while(!stopped&&lastUrl){const remaining=lastFinished+delayBetween(lastUrl,url,scanTiming())-Date.now();if(remaining<=0)break;await sleep(Math.min(remaining,1000))}};
 const finished=(url:string)=>{lastUrl=url;lastFinished=Date.now()};
 try{while(!stopped){
  if(true){await sleep(2000);continue}
  if(!held){held=acquireLease(owner);if(!held){await sleep(2000);continue}}
  const active=await subscriptions(),requests=takeRequests();
  const due=completed+scanTiming().intervalSeconds*1000;
  const regular=Date.now()>=due||requests.some(r=>!r.url);
  const pending=eligibleSearches(requests,active,regular,ready);
  for(const r of requests)if(r.url&&!active.has(r.url))acknowledgeRequest(r.url,r.requested);
  if(!pending.size){for(const r of requests)if(!r.url)acknowledgeRequest(r.url,r.requested);if(regular||!active.size)completed=Date.now();nextCheck=nextScanTime(active,takeRequests(),completed+scanTiming().intervalSeconds*1000,retryAt,Date.now());publish();await sleep(1500);continue}
  scanning=true;nextCheck=null;const processed=new Set<string>();
  try{while(pending.size&&!stopped){
   const url=pending.values().next().value!;pending.delete(url);if(processed.has(url)||!(await subscriptions()).has(url))continue;processed.add(url);
   if(!ready(url))continue;
   await pace(url);
   if(stopped)break;
   const freshShared=await loadShared();const watch:Watch=freshShared.watches.find(w=>w.url===url)||{id:randomUUID(),url,name:queryLabel(url),latest:[],seenIds:[],initialized:false};
   currentUrl=url;started=Date.now();message='Checking: '+watch.name;publish();
   let blocked=false;
   try{
    const shouldYield=()=>stopped||takeRequests().some(r=>r.url&&r.url!==url&&!processed.has(r.url)&&ready(r.url));
    const outcome=await executeScheduledSearch(watch,scanDomain(url),{
     fetch:(target,seen)=>browser.fetch(target,seen).finally(()=>finished(target)),
     release:request=>browser.release(request),
     commit:(saved,items)=>commitScan(owner,saved,items),
     enrich:(items,fresh,request)=>enrichSearch(items,fresh,request,{
      pace,finished,shouldYield,now:Date.now,fileExists,listingImagePath,
      publicationTime:(req,target)=>browser.publicationTime(req,target),cacheImage,
      screenshot:(req,id)=>browser.screenshotImage(req,id),cacheScreenshot:cacheScreenshotImage
     }),
     log:event=>console.info('Legacy marketplace scan',JSON.stringify(event)),now:Date.now
    },backoff,(domain,status,state)=>console.warn('Legacy marketplace cooldown',JSON.stringify({domain,status,failures:state.failures,retryAt:new Date(state.retryAt).toISOString()})));
    blocked=!!outcome.blocked;
    message=blocked?'Marketplace temporarily unavailable':outcome.ok?watch.name+': '+outcome.listings+' listings':'Error: '+watch.name;
   }finally{if(!lastUrl||lastFinished<started)finished(url);currentUrl=null;started=0;publish()}
   if(!stopped&&!blocked)for(const r of requests)if(r.url===url)acknowledgeRequest(r.url,r.requested);
   for(const r of takeRequests()){const u=r.url;if(u&&!processed.has(u)&&ready(u)){pending.delete(u);const rest=[...pending];pending.clear();pending.add(u);rest.forEach(x=>pending.add(x));if(!requests.some(x=>x.url===u&&x.requested===r.requested))requests.push(r)}}
  }if(!stopped)for(const r of requests)if(!r.url)acknowledgeRequest(r.url,r.requested);}finally{scanning=false;currentUrl=null;started=0;completed=Date.now();nextCheck=nextScanTime(await subscriptions(),takeRequests(),completed+scanTiming().intervalSeconds*1000,retryAt,Date.now());publish()}
 }}finally{clearInterval(heartbeat);await browser.close().catch(()=>{});if(held){setStatus({scanning:false,message:'Worker stopped',nextCheck:null,currentUrl:null});releaseLease(owner)}}
}
main().catch(e=>{console.error('Scraper worker failed',e);process.exit(1)});
