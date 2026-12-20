import type {Watch} from './model.js';
export type ScanRequest={url:string;requested:number};

/** Do not reset a blocked search's durable request or start a spin loop. */
export function eligibleSearches(requests:ScanRequest[],active: Set<string>,regular:boolean,ready:(url:string)=>boolean){
 return new Set([...requests.map(r=>r.url).filter(u=>u&&active.has(u)),...(regular?[...active]:[])].filter(ready));
}
export function nextScanTime(active:Set<string>,requests:ScanRequest[],regularAt:number,retryAt:(url:string)=>number,now:number){
 if(!active.size)return null;
 const requested=new Set(requests.map(r=>r.url));
 const allRequested=requested.has('');
 let earliest=Infinity;
 for(const url of active)earliest=Math.min(earliest,Math.max(now,retryAt(url),allRequested||requested.has(url)?now:regularAt));
 return new Date(earliest).toISOString();
}
/** A newly followed shared search can have an incomplete or old cache. */
export function needsPriorityScan(watch:Watch|undefined,intervalMs:number,now=Date.now()){
 if(!watch?.initialized||!watch.lastChecked)return true;
 const checked=Date.parse(watch.lastChecked);
 return !Number.isFinite(checked)||now-checked>=intervalMs;
}
