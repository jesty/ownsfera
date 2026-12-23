import {monitorEventLoopDelay} from 'node:perf_hooks';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

export function boundedInt(name:string,fallback:number,min:number,max:number):number{
 const n=Number(process.env[name]??fallback);
 return Number.isSafeInteger(n)&&n>=min&&n<=max?n:fallback;
}
export class WorkGate{
 private active=0;
 private queue:Array<()=>void>=[];
 constructor(readonly limit:number,readonly maxWaiting:number){}
 async run<T>(task:()=>Promise<T>):Promise<T>{
  if(this.active>=this.limit){
   if(this.queue.length>=this.maxWaiting)throw Error('Server busy; please retry');
   await new Promise<void>(resolve=>this.queue.push(resolve));
  }else this.active++;
  try{return await task()}finally{
   const next=this.queue.shift();if(next)next();else this.active--;
  }
 }
 stats(){return {active:this.active,waiting:this.queue.length,limit:this.limit}}
}
export const rssGate=new WorkGate(boundedInt('RSS_CONCURRENCY',4,1,16),120);
export const imageGate=new WorkGate(boundedInt('SHARP_JOBS',1,1,4),8);
export const uploadGate=new WorkGate(boundedInt('MEDIA_UPLOAD_CONCURRENCY',2,1,8),8);
sharp.concurrency(boundedInt('SHARP_THREADS',1,1,4));
sharp.cache({memory:16,files:0,items:50});
export class ByteLru<T>{
 private entries=new Map<string,{value:T;bytes:number;last:number}>();
 private bytes=0;
 private hits=0;private misses=0;private evictions=0;
 constructor(readonly budget:number,readonly maxEntries:number,readonly idleMs:number){}
 get(key:string):T|undefined{
  const entry=this.entries.get(key);
  if(!entry){this.misses++;return undefined}
  if(Date.now()-entry.last>this.idleMs){this.remove(key);this.misses++;return undefined}
  this.hits++;entry.last=Date.now();this.entries.delete(key);this.entries.set(key,entry);return entry.value;
 }
 private remove(key:string){const entry=this.entries.get(key);if(!entry)return;this.bytes-=entry.bytes;this.entries.delete(key);this.evictions++}
 set(key:string,value:T){
  // UTF-16 serialized size plus conservative object overhead allowance.
  const bytes=Buffer.byteLength(JSON.stringify(value),'utf16le')*2+key.length*2+256;
  if(this.entries.has(key)){this.bytes-=this.entries.get(key)!.bytes;this.entries.delete(key)}
  if(bytes>this.budget)return;
  this.entries.set(key,{value,bytes,last:Date.now()});this.bytes+=bytes;
  while(this.bytes>this.budget||this.entries.size>this.maxEntries){const first=this.entries.keys().next().value;if(first===undefined)break;this.remove(first)}
 }
 prune(){const now=Date.now();for(const [key,e] of this.entries){if(now-e.last>this.idleMs)this.remove(key)}}
 stats(){return {entries:this.entries.size,estimatedBytes:this.bytes,budget:this.budget,hits:this.hits,misses:this.misses,evictions:this.evictions}}
}
export function startPerformanceMonitor(extra:()=>unknown){
 const loop=monitorEventLoopDelay({resolution:20});loop.enable();let busy=false;
 const tick=async()=>{if(busy)return;busy=true;try{
 const memory=process.memoryUsage();
 const cgroup=await readFile('/sys/fs/cgroup/memory.current','utf8').catch(()=> '');
 console.info('PERF '+JSON.stringify({memory,chromium:null,cgroupBytes:cgroup.trim()?Number(cgroup):null,eventLoopP95Ms:Math.round(loop.percentile(95)/1e6*10)/10,rssQueue:rssGate.stats(),imageQueue:imageGate.stats(),uploadQueue:uploadGate.stats(),sharp:sharp.counters(),extra:extra()}));loop.reset();
 }catch(e){console.warn('Performance sample failed',e)}finally{busy=false}};
 void tick();setInterval(()=>void tick(),60000).unref();
}
