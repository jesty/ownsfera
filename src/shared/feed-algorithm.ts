export type Priority='low'|'normal'|'high';
export type FrequencyBoost=0|25|50|75|100;
export type FeedAlgorithm={order:'chronological'|'priority'|'unread';balance:boolean;frequencyBoost?:FrequencyBoost;diversity:0|25|50|75|100;read:'show'|'last'|'hide';priorities:Record<string,Priority>};
export const defaultAlgorithm=():FeedAlgorithm=>({order:'chronological',balance:false,frequencyBoost:0,diversity:0,read:'show',priorities:{}});
export function normalizeAlgorithm(value:unknown):FeedAlgorithm{
 const d=defaultAlgorithm();
 if(!value||typeof value!=='object'||Array.isArray(value))return d;
 const v=value as Partial<FeedAlgorithm>;
 if(v.order==='priority'||v.order==='unread')d.order=v.order;
 d.balance=v.balance===true;
 if(v.frequencyBoost===25||v.frequencyBoost===50||v.frequencyBoost===75||v.frequencyBoost===100)d.frequencyBoost=v.frequencyBoost;
 if(v.diversity===25||v.diversity===50||v.diversity===75||v.diversity===100)d.diversity=v.diversity;
 if(v.read==='last'||v.read==='hide')d.read=v.read;
 if(v.priorities&&typeof v.priorities==='object'&&!Array.isArray(v.priorities)){
  for(const [key,priority] of Object.entries(v.priorities).slice(0,500)){
   if(/^(?:[a-z0-9-]{1,100})$/.test(key)&&key!=='constructor'&&key!=='prototype'&&(priority==='high'||priority==='low'))d.priorities[key]=priority;
  }
 }
 return d;
}
export function readKey(slug:string,id:string){return slug+':'+id}
const HOUR_MS=3_600_000;
const FREQUENCY_WINDOW_MS=7*24*HOUR_MS;
const MAX_BOOST_MS=12*HOUR_MS;
// Estimate frequency from all eligible cached entries, including read posts.
// A source with no recent observations receives no bonus; the cache is not a full publication history.
function frequencyScores<T extends {feed:{slug:string};item:{publishedAt:string}}>(entries:T[],strength:FrequencyBoost,now:number){
 const counts=new Map<string,number>();
 const times=entries.map(x=>Date.parse(x.item.publishedAt));
 for(const [i,x] of entries.entries()){
  const time=times[i];
  if(time>=now-FREQUENCY_WINDOW_MS&&time<=now)counts.set(x.feed.slug,(counts.get(x.feed.slug)||0)+1);
 }
 const scores=new Map<T,number>();
 for(const [i,x] of entries.entries()){
  const time=times[i],count=counts.get(x.feed.slug)||0;
  const bonus=count&&time<=now?MAX_BOOST_MS*(strength/100)/Math.sqrt(count):0;
  scores.set(x,Number.isFinite(time)?time+bonus:Number.NEGATIVE_INFINITY);
 }
 return scores;
}
export function rankFeed<F extends {slug:string},I extends {id:string;publishedAt:string}>(entries:{feed:F;item:I}[],preferences:FeedAlgorithm,readIds:Iterable<string>,now=Date.now()):{feed:F;item:I}[]{
 const p=normalizeAlgorithm(preferences),read=new Set(readIds);
 const wasRead=(x:{feed:F;item:I})=>read.has(readKey(x.feed.slug,x.item.id));
 const weight=(slug:string)=>p.priorities[slug]==='high'?2:p.priorities[slug]==='low'?0:1;
 const group=(x:{feed:F;item:I})=>(p.order==='unread'||p.read==='last')?Number(wasRead(x)):0;
 const strength=p.frequencyBoost??0;
 const scores=strength?frequencyScores(entries,strength,now):undefined;
 const sorted=entries.filter(x=>p.read!=='hide'||!wasRead(x)).sort((a,b)=>group(a)-group(b)||(p.order==='priority'?weight(b.feed.slug)-weight(a.feed.slug):0)||(scores?scores.get(b)!-scores.get(a)!:0)||b.item.publishedAt.localeCompare(a.item.publishedAt)||a.feed.slug.localeCompare(b.feed.slug)||a.item.id.localeCompare(b.item.id));
 // Only rearrange within the same read/priority group; never drop items.
 // A bounded look-ahead preserves recency while progressively alternating sources.
 const window=p.diversity?1+Math.round(p.diversity/5):p.balance?8:1;
 const maxRun=p.balance?1:p.diversity>=75?1:p.diversity>=50?2:3;
 if(window===1)return sorted;
 const result:typeof sorted=[];let last='',run=0;
 while(sorted.length){
  let index=0;
  if(sorted[0].feed.slug===last&&run>=maxRun){
   const first=sorted[0];
   const candidate=sorted.findIndex((x,i)=>i>0&&i<window&&group(x)===group(first)&&(p.order!=='priority'||weight(x.feed.slug)===weight(first.feed.slug))&&x.feed.slug!==last);
   if(candidate>0)index=candidate;
  }
  const [next]=sorted.splice(index,1);
  if(next.feed.slug===last)run++;else{last=next.feed.slug;run=1}
  result.push(next);
 }
 return result;
}
