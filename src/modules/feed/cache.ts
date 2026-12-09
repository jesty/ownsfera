import {bandcampArtistUrl,bandcampEnabled,parseBandcampMusic} from './bandcamp.js';
import {DEMO} from '../../demo.js';
import {DEMO_FEEDS,isDemoSystemFeed} from '../../demo-presets.js';
import {storageReady,getRecord,putRecord} from '../../sqlite-store.js';
import {ByteLru,boundedInt} from '../../performance.js';
import {clean,validMedia,feedParser,parseFeedDocument,isOwnsferaFeedDocument} from './parser.js';
import {readHttp} from './http-client.js';
import type {Source,Item} from './types.js';

type FetchResult={ownsfera?:boolean;expires:number;checkedAt:string;items:Item[];error?:string};
const rssCache=new ByteLru<FetchResult>(boundedInt('RSS_CACHE_MB',64,4,256)*1_000_000,1000,30*60_000);
setInterval(()=>rssCache.prune(),60000).unref();
export const rssCacheStats=()=>rssCache.stats();
const rssInflight=new Map<string,Promise<FetchResult>>();
export const cachedFeed=(url:string)=>rssCache.get(url);
function cachedExternalFeed(url:string){const cached=rssCache.get(url);if(cached)return cached;if(DEMO&&storageReady()&&isDemoSystemFeed(url)){const saved=getRecord<FetchResult>('demo-system-feed',url);if(saved){rssCache.set(url,saved);return saved}}return undefined}
export async function externalItems(source:Source,background=true):Promise<FetchResult>{
 const bandcamp=bandcampArtistUrl(source.url);
 if(bandcamp&&!bandcampEnabled())return {items:[],error:'Bandcamp integration is disabled',expires:Date.now()+60_000,checkedAt:new Date().toISOString()};
 const cached=cachedExternalFeed(source.url);
 if(cached&&cached.expires>Date.now())return cached;
 const pending=rssInflight.get(source.url);if(pending)return background&&cached?cached:pending;
 const work=(async()=>{
  try{
   const xml=await readHttp(source.url);const doc=bandcamp?null:feedParser.parse(xml);const items=bandcamp?parseBandcampMusic(xml,source.url):parseFeedDocument(doc,source.url);
   if(DEMO&&isDemoSystemFeed(source.url)&&!items.length&&cached?.items.length)throw Error('Feed temporarily returned no items');
   const data={ownsfera:isOwnsferaFeedDocument(doc),checkedAt:new Date().toISOString(),expires:Date.now()+(bandcamp?30:5)*60_000,items};rssCache.set(source.url,data);if(DEMO&&storageReady()&&isDemoSystemFeed(source.url)&&items.length)putRecord('demo-system-feed',source.url,data);return data;
  }catch(error){
   const data={checkedAt:new Date().toISOString(),expires:Date.now()+60_000,items:cached?.items||[],ownsfera:cached?.ownsfera,error:error instanceof Error?error.message:'RSS unavailable'};
   rssCache.set(source.url,data);return data;
  }
 })();
 rssInflight.set(source.url,work);
 void work.finally(()=>rssInflight.delete(source.url)).catch(()=>{});
 return background&&cached?cached:work;
}
export async function blueskyItems(source:Source,background=true):Promise<FetchResult>{
 const cached=rssCache.get(source.url);if(cached&&cached.expires>Date.now())return cached;
 const pending=rssInflight.get(source.url);if(pending)return background&&cached?cached:pending;
 const work=blueskyItemsInternal(source);rssInflight.set(source.url,work);
 void work.finally(()=>rssInflight.delete(source.url)).catch(()=>{});return background&&cached?cached:work;
}
async function blueskyItemsInternal(source:Source):Promise<FetchResult>{
 const cached=rssCache.get(source.url);
 if(cached&&cached.expires>Date.now())return cached;
 const actor=new URL(source.url).pathname.split('/')[2];
 try{
  const endpoint='https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor='+encodeURIComponent(decodeURIComponent(actor))+'&filter=posts_no_replies&limit=40';
  const data=JSON.parse(await readHttp(endpoint));
  if(!Array.isArray(data.feed))throw Error('Bluesky returned an invalid feed');
  const items:Item[]=data.feed.filter((x:any)=>!x?.reason&&!x?.post?.record?.reply&&x?.post?.record?.$type==='app.bsky.feed.post').slice(0,40).map((x:any)=>{
   const post=x.post,record=post.record||{};
   const link='https://bsky.app/profile/'+encodeURIComponent(post.author?.handle||post.author?.did||decodeURIComponent(actor))+'/post/'+encodeURIComponent(String(post.uri||'').split('/').pop()||'');
   const photo=record.embed?.images?.[0]?.fullsize||post.embed?.images?.[0]?.fullsize||post.embed?.images?.[0]?.thumb||post.embed?.media?.images?.[0]?.fullsize;
   const text=clean(record.text,5000);
   const date=Date.parse(record.createdAt||post.indexedAt||'');
   return {id:clean(post.uri,400),title:text.slice(0,140)||'Bluesky post',description:text.slice(0,1000),image:validMedia(photo),link,publishedAt:Number.isFinite(date)?new Date(date).toISOString():new Date(0).toISOString(),author:clean(post.author?.displayName||post.author?.handle,100)};
  }).sort((a:Item,b:Item)=>b.publishedAt.localeCompare(a.publishedAt));
  const result={items,checkedAt:new Date().toISOString(),expires:Date.now()+5*60_000};rssCache.set(source.url,result);return result;
 }catch(error){
  const result={items:cached?.items||[],error:error instanceof Error?error.message:'Bluesky unavailable',checkedAt:new Date().toISOString(),expires:Date.now()+60_000};
  rssCache.set(source.url,result);return result;
 }
}
let warmingDemoFeeds=false;
export async function refreshDemoSystemFeeds(){if(!DEMO||warmingDemoFeeds)return;warmingDemoFeeds=true;try{await Promise.allSettled(DEMO_FEEDS.map(f=>externalItems({...f,customName:true,bio:'',handle:'',type:'rss'},false)))}finally{warmingDemoFeeds=false}}
