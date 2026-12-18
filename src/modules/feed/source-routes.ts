import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {send,body} from '../../server/social-http.js';
import type {SocialMutate} from '../profiles/mutations.js';
import {DEMO,DEMO_MAX_SOURCES} from '../../demo.js';
import {sourceFromUrl,discoverSources} from './discovery.js';
import {clean} from './parser.js';
import {urlBlocked} from '../../family-store.js';
import {assertPublicUrl} from '../../safe-http.js';
import {load} from '../profiles/repository.js';
import {baseUrl} from './public-urls.js';
import {blueskyItems,externalItems} from './cache.js';
import {normalizeRssSource} from './service.js';
import {enableNewPushSource} from '../../web-push.js';
import {socialStats} from '../profiles/stats.js';
import type {Source} from './types.js';
const validId=(id:string)=>/^u_[a-f0-9]{40}$/.test(id);
export async function handleSources(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate):Promise<boolean>{
 const id=identity.id;
  if(method==='POST'&&path==='discover'){
   const input=await body(req);
   const target=clean(input.url,2048);
   const normalized=sourceFromUrl(target);if(urlBlocked(id,normalized.url))throw Error('URL blocked by blacklist');
   if(normalized.type==='rss')await assertPublicUrl(normalized.url);
   const candidates=await discoverSources(target,async id=>(await load(id)).profile.nick);
   send(res,200,{candidates:candidates.filter(c=>!urlBlocked(id,c.url))});return true;
  }
  if(method==='POST'&&path==='sources'){
   const input=await body(req);const source=sourceFromUrl(input.url);if(urlBlocked(id,input.url,source.url))throw Error('URL blocked by blacklist');
   if(source.type==='user'){
    const target='u_'+source.url.match(/\/social\/u\/([a-f0-9]{40})\//)![1];
    if(target===id)throw Error('Cannot follow your own profile');
    const other=await load(target);
    if(!other.posts.length&&other.profile.nick==='ownsfera user')throw Error('Profile not found');
    source.name=other.profile.nick;source.handle=other.profile.nick;source.bio=other.profile.bio;
   }else if(source.type==='bluesky'){
    const feed=await blueskyItems(source,false);if(feed.error)throw Error(feed.error);
   }else{
    await assertPublicUrl(source.url);
    const fetchResult=await externalItems(source,false);if(fetchResult.error)throw Error(fetchResult.error);source.ownsfera=!!fetchResult.ownsfera;
   }
   const requestedName=clean(input.name,100);const customName=requestedName&&!(source.type==='user'&&(requestedName==='ownsfera author'||requestedName===source.name));source.customName=Boolean(customName);source.name=customName?requestedName:source.name;source.handle=source.type==='user'?source.handle:source.name;source.bio=clean(input.bio,500)||source.bio;
   Object.assign(source,normalizeRssSource(source));
   await mutate(id,identity,user=>{if(user.sources.some(s=>s.url===source.url))throw Error('Already following this feed');user.sources.push(source);if(user.sources.length>(DEMO?DEMO_MAX_SOURCES:100))throw Error('Too many followed sources')},false);
   enableNewPushSource(id,'source:'+source.slug);send(res,201,{source});return true;
  }
  if(method==='POST'&&path==='follow'){
   const input=await body(req);const target=clean(input.userId,42);
   if(!validId(target)||target===id||urlBlocked(id,baseUrl(target)))throw Error('Invalid profile');
   const other=await load(target);if(!other.posts.length&&other.profile.nick==='ownsfera user')throw Error('Profile not found');
   const source:Source={slug:'user-'+target.slice(2),name:other.profile.nick,handle:other.profile.nick,bio:other.profile.bio,url:baseUrl(target),type:'user'};
   let added=false;await mutate(id,identity,user=>{if(user.sources.some(s=>s.url===source.url))return;if(user.sources.length>=(DEMO?DEMO_MAX_SOURCES:100))throw Error('Too many followed sources');user.sources.push(source);added=true},false);if(added)enableNewPushSource(id,'source:'+source.slug);
   send(res,201,{source,stats:socialStats(id),targetStats:socialStats(target)});return true;
  }
  if(method==='PATCH'&&/^sources\/[^/]+$/.test(path)){
   const input=await body(req);if(typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>100)throw Error('Invalid source name');
   const slug=path.slice(8);await mutate(id,identity,user=>{const source=user.sources.find(s=>s.slug===slug);if(!source)throw Error('Source not found');source.name=input.name.trim();source.customName=true;},false);
   send(res,200,{ok:true});return true;
  }
  if(method==='DELETE'&&path.startsWith('sources/')){
   const slug=path.slice(8);await mutate(id,identity,user=>{user.sources=user.sources.filter(s=>s.slug!==slug)},false);
   send(res,200,{ok:true});return true;
  }
 return false;
}
