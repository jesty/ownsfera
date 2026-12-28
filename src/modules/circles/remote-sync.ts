import {storyExpired,storyExpiresAt} from '../../shared/publication-placement.js';
import {createHash} from 'node:crypto';
import {readFile,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../../multi-store.js';
import {storageReady,socialIds,readSocial} from '../../sqlite-store.js';
import {atomicText} from '../../infrastructure/atomic-text.js';
import {WorkGate} from '../../performance.js';
import {safeHttp} from '../../safe-http.js';
import {ensureProfileKey} from '../../profile-federation.js';
import {blocked} from '../../comment-federation.js';
import {baseUrl,publicBase} from '../feed/public-urls.js';
import {circlesEnabled} from './routes.js';
import {uuidPattern} from './repository.js';
import {isPrivateMediaUrl} from './media-access.js';
import {signPrivateGet} from './http-signatures.js';
import {urlBlocked} from '../../family-store.js';
import {validateStoryDesign} from '../../shared/publication-design.js';
import type {Item,SocialUser,Source} from '../feed/types.js';

const root=join(ROOT,'social','remote-private');
const ttl=120_000;
const transportGate=new WorkGate(4,24);
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function remoteAuthor(source:Pick<Source,'url'|'type'>){
 try{const u=new URL(source.url),m=/^\/social\/u\/([a-f0-9]{40})\/(?:rss\.xml|atom\.xml|feed\.json)?$/.exec(u.pathname);
  if(source.type!=='bluesky'&&m&&u.protocol==='https:'&&u.origin!==publicBase().origin&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&!blocked(u.origin))return {url:new URL('/social/u/'+m[1]+'/',u.origin).href,id:'u_'+m[1],origin:u.origin};
 }catch{}return null;
}
type Author=NonNullable<ReturnType<typeof remoteAuthor>>;
const file=(viewer:string,author:Author)=>join(root,viewer,digest(author.url)+'.json');
type Snapshot={recipient:string;owner:string;revision:string;expires:number;items:Item[]};
const endpoint=(author:Author,kind:string)=>author.origin+'/federation/private/'+author.id+'/'+kind;
export async function signedRemoteGet(viewer:string,author:Author,kind:string,maxBytes=4_000_000,transport:typeof safeHttp=safeHttp){
 const target=endpoint(author,kind),actor=baseUrl(viewer);
 if(!actor.startsWith('https:')||blocked(author.origin))throw Error('Private federation requires HTTPS');
 return transportGate.run(()=>transport(target,{headers:{...signPrivateGet(target,actor,ensureProfileKey(viewer)),Accept:'application/json, text/html, */*'},maxBytes,timeoutMs:10000,redirects:0}));
}
type FetchPrivate=(viewer:string,author:Author,kind:string,maxBytes?:number)=>Promise<{body:Buffer;contentType:string}>;
function checkedItem(value:unknown,author:Author):Item{
 const i=value as Item;
 if(!i||!uuidPattern.test(i.id)||i.link!==author.url+'post/'+i.id||i.restricted!==true||typeof i.title!=='string'||i.title.length>200||typeof i.description!=='string'||i.description.length>5000||!Number.isFinite(Date.parse(i.publishedAt))||!['post','story'].includes(i.type||''))throw Error('Invalid private item');
 const images=i.images??[],masked=i.maskedMedia===true;
 const publicPhoto=(value:string)=>{try{const u=new URL(value);return u.origin===author.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/social/media/'+author.id.slice(2)+'/[a-f0-9]{64}\\.webp$').test(u.pathname)}catch{return false}};
 const privatePhoto=(value:string)=>isPrivateMediaUrl(value,author.id,author.origin);
 if(!Array.isArray(images)||images.length>10||[i.image,...images].some(v=>v!==null&&(typeof v!=='string'||!privatePhoto(v)&&!(masked&&publicPhoto(v)))))throw Error('Invalid private attachment');
 if(masked&&(![i.image,...images].some(v=>typeof v==='string'&&privatePhoto(v))||i.mediaKind!=='image'))throw Error('Invalid masked media');
 // Select known fields only; never accept remote comments/reactions/ads or arbitrary embeds.
 const externalUrl=typeof i.externalUrl==='string'&&/^https?:\/\//i.test(i.externalUrl)?i.externalUrl:undefined;
 return {restrictedAudience:'circles',expiresAt:storyExpiresAt(i),maskedStory:i.maskedStory===true?true:undefined,maskedMedia:masked?true:undefined,id:i.id,link:i.link,title:i.title,description:i.description,publishedAt:i.publishedAt,restricted:true,type:i.type,image:i.image,images,mediaKind:['image','video','file'].includes(i.mediaKind||'')?i.mediaKind:undefined,author:typeof i.author==='string'?i.author.slice(0,100):undefined,ageRating:[13,16,18].includes(i.ageRating||0)?i.ageRating:undefined,aiGenerated:i.aiGenerated===true,adv:i.adv===true,externalUrl,storyDesign:i.storyDesign===undefined?undefined:validateStoryDesign(i.storyDesign)};
}
async function readJson(fetcher:FetchPrivate,viewer:string,author:Author,kind:string){
 const response=await fetcher(viewer,author,kind);if(!response.contentType.startsWith('application/json'))throw Error('Invalid private response');return JSON.parse(response.body.toString());
}
export async function syncRemotePrivate(viewer:string,author:Author,fetcher:FetchPrivate=signedRemoteGet){
 try{
  const actor=baseUrl(viewer),manifest=await readJson(fetcher,viewer,author,'manifest');
  if(manifest.version!==1||manifest.owner!==author.url||manifest.recipient!==actor||!uuidPattern.test(manifest.revision)||!Array.isArray(manifest.feeds)||!manifest.feeds.length||manifest.feeds.length>3||manifest.feeds.some((id:unknown)=>typeof id!=='string'||!uuidPattern.test(id)))throw Error('Invalid manifest');
  const items=new Map<string,Item>();
  for(const id of new Set<string>(manifest.feeds)){const feed=await readJson(fetcher,viewer,author,id);if(feed.version!==1||feed.revision!==manifest.revision||feed.owner!==author.url||!Array.isArray(feed.items)||feed.items.length>1000)throw Error('Inconsistent snapshot');for(const raw of feed.items){const item=checkedItem(raw,author);if(!storyExpired(item))items.set(item.link,item)}}
  const final=await readJson(fetcher,viewer,author,'manifest');
  if(final.revision!==manifest.revision||final.owner!==manifest.owner||final.recipient!==actor||JSON.stringify(final.feeds)!==JSON.stringify(manifest.feeds))throw Error('Manifest changed');
  const snapshot:Snapshot={recipient:actor,owner:author.url,revision:manifest.revision,expires:Date.now()+ttl,items:[...items.values()]};
  await atomicText(file(viewer,author),JSON.stringify(snapshot));
 }catch{await rm(file(viewer,author),{force:true});}
}
export async function readRemotePrivate(viewer:string,author:Author):Promise<Item[]>{
 if(!circlesEnabled()||!storageReady()||urlBlocked(viewer,author.url)||!readSocial<SocialUser>(viewer)?.sources.some(s=>remoteAuthor(s)?.url===author.url))return [];
 try{const snapshot=JSON.parse(await readFile(file(viewer,author),'utf8')) as Snapshot;
  if(snapshot.recipient!==baseUrl(viewer)||snapshot.owner!==author.url||snapshot.expires<=Date.now())return [];
  return snapshot.items.filter(i=>!storyExpired(i)).map(i=>({...i,restrictedAudience:'circles'}));
 }catch{return []}
}
let running=false,cursor=0;
export async function pollRemotePrivate(sync:typeof syncRemotePrivate=syncRemotePrivate){
 if(running||!circlesEnabled()||!storageReady()||publicBase().protocol!=='https:')return;
 running=true;
 try{
  const jobs:{viewer:string;author:Author}[]=[];
  for(const viewer of socialIds()){
   const authors=new Map<string,Author>();
   for(const source of readSocial<SocialUser>(viewer)?.sources||[]){const author=remoteAuthor(source);if(author&&!urlBlocked(viewer,author.url))authors.set(author.url,author)}
   const keep=new Set([...authors.values()].map(a=>digest(a.url)+'.json'));
   for(const entry of await readdir(join(root,viewer)).catch(()=>[]))if(/^[a-f0-9]{64}\.json$/.test(entry)&&!keep.has(entry))await rm(join(root,viewer,entry),{force:true});
   for(const author of authors.values())jobs.push({viewer,author});
  }
  if(!jobs.length)return;
  // Bounded concurrent network work, round-robin fairness. Expired snapshots fail closed.
  const count=Math.min(jobs.length,24);
  for(let n=0;n<count;n+=4)await Promise.all(Array.from({length:Math.min(4,count-n)},(_,i)=>{const job=jobs[(cursor+n+i)%jobs.length];return sync(job.viewer,job.author)}));
  cursor=(cursor+count)%jobs.length;
 }finally{running=false}
}
export function remoteAssetPath(viewer:string,author:Author,kind:string){
 return new URL('/social/private-remote/'+digest(author.url)+'/'+kind+'?profile='+encodeURIComponent(viewer),publicBase()).href;
}
export function remoteDisplayItem(viewer:string,author:Author,item:Item):Item{
 const media=(url:string)=>isPrivateMediaUrl(url,author.id,author.origin)?remoteAssetPath(viewer,author,'media/'+new URL(url).pathname.split('/').pop()):url;
 return {...item,image:item.image?media(item.image):null,images:item.images?.map(media),privateDetailUrl:remoteAssetPath(viewer,author,'post-'+item.id)};
}
export function followedRemoteAuthor(viewer:string,hash:string){
 return readSocial<SocialUser>(viewer)?.sources.map(remoteAuthor).find(a=>a&&digest(a.url)===hash)||null;
}
