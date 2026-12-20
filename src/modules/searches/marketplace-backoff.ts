/** Marketplace cooldown, independent of browser, storage and scheduler. */
export type Cooldown = {failures:number;retryAt:number};
const delays = [5,15,30,60].map(minutes=>minutes*60_000);

export class MarketplaceHttpError extends Error {
 constructor(readonly status:number,readonly retryAfter?:string){super(`HTTP ${status} from Vinted`)}
}
export function throttledStatus(error:unknown):number|undefined{
 return error instanceof MarketplaceHttpError&&(error.status===403||error.status===429)?error.status:undefined;
}

/** Honor reasonable Retry-After values, without allowing an unbounded pause
 * from a malformed or malicious remote response. */
export function retryAfterTime(value:string|undefined,now:number):number{
 if(!value)return 0;
 const time=/^\d+$/.test(value.trim())?now+Number(value)*1000:Date.parse(value);
 return Number.isFinite(time)&&time>now?Math.min(time,now+24*60*60_000):0;
}
export type CooldownStore={read:(domain:string)=>Cooldown|undefined;write:(domain:string,state:Cooldown)=>void};
export class MarketplaceBackoff {
 private readonly states=new Map<string,Cooldown>();
 constructor(private readonly store:CooldownStore,private readonly clock=Date.now){}
 private state(domain:string):Cooldown{
  const cached=this.states.get(domain);
  if(cached)return cached;
  const saved=this.store.read(domain)??{failures:0,retryAt:0};
  this.states.set(domain,saved);
  return saved;
 }
 private update(domain:string,state:Cooldown){this.store.write(domain,state);this.states.set(domain,state)}
 retryAt(domain:string):number{return this.state(domain).retryAt}
 ready(domain:string):boolean{return this.retryAt(domain)<=this.clock()}
 blocked(domain:string,retryAfter?:string):Cooldown{
  const failures=Math.min(delays.length,this.state(domain).failures+1);
  const now=this.clock();
  const state={failures,retryAt:Math.max(now+delays[failures-1],retryAfterTime(retryAfter,now))};
  this.update(domain,state);
  return state;
 }
 /** A successful scan allows ordinary pacing; decay the failure history gradually. */
 succeeded(domain:string){
  const previous=this.state(domain);
  if(previous.failures>0)this.update(domain,{failures:previous.failures-1,retryAt:0});
 }
}
