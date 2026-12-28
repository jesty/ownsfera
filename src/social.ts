import {repairPublicFiles} from './modules/publications/public-files.js';
import {recoverPrivateSnapshot} from './modules/circles/static-feeds.js';
import {handleCircles} from './modules/circles/routes.js';
import {handleFederationKeys,handleInteractions} from './modules/federation/routes.js';
export {publicComments} from './modules/federation/routes.js';
import {initializeAdvertising,indexAds,purgeAdIndex,handleAdSettings,handleAdProviders} from './modules/advertising/service.js';
export {adSenseAdsTxt} from './modules/advertising/service.js';
import {send} from './server/social-http.js';
import {blank,userPath,load,save,waitForSocialMutation} from './modules/profiles/repository.js';
import {mutate} from './modules/profiles/mutations.js';
import {atomicText} from './infrastructure/atomic-text.js';
export {generatePublicFiles} from './modules/publications/render.js';
export {publicFile} from './modules/publications/public-files.js';
import {targetIds,syncEdges,initializeFeedReads,purgeProfileStats} from './modules/profiles/stats.js';
export {recordFeedRead} from './modules/profiles/stats.js';
export {rssCacheStats,refreshDemoSystemFeeds} from './modules/feed/cache.js';
export {sourceFromUrl,applePodcastFeed,spotifyMatches,verifiedSpotifyAppleShow,youtubeChannelIdFromHtml} from './modules/feed/discovery.js';
export {parseFeed,isOwnsferaFeedDocument,decodeHtmlEntities} from './modules/feed/parser.js';
import {feedsFor} from './modules/feed/service.js';
import {handleBookmarks} from './modules/bookmarks/routes.js';
import {handleProfileGraph,handleProfileUpdate} from './modules/profiles/routes.js';
import {handlePublicationDetail,handlePublicationWrites} from './modules/publications/routes.js';
import {handleTimeline,handleSeen} from './modules/feed/timeline-routes.js';
import {handleSources} from './modules/feed/source-routes.js';
import {storyExpired} from './shared/publication-placement.js';
import {DEMO} from './demo.js';
import {DEMO_FEEDS} from './demo-presets.js';
import {profileAge,urlBlocked} from './family-store.js';
import {ageAllowed} from './age-rating.js';
import {storageReady,socialIds,hasSocial} from './sqlite-store.js';
import {readdir,rm as removeDemoSocialFolder} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from './multi-store.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from './auth.js';
import type {AuctionFeed} from './auction-feed.js';

// Social facade: preserve public exports and dispatch authenticated routes in their original order.
const DIR=join(ROOT,'social');
const USERS=join(DIR,'users');
const PUBLIC=join(DIR,'public');
let statsReady:Promise<void>|undefined;
export function initializeSocialStats(){
 if(!statsReady)statsReady=(async()=>{
  await initializeAdvertising();
  for(const name of storageReady()?socialIds().map(id=>id+'.json'):await readdir(USERS).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return [];throw e})){const id=name.slice(0,-5);if(name.endsWith('.json')&&validId(id)){let user=await load(id);if(storageReady()&&user.posts.some(p=>storyExpired(p))){await mutate(id,{id,name:user.profile.nick,provider:'local'},()=>{});user=await load(id)}syncEdges(id,targetIds(user));indexAds(id,user);await repairPublicFiles(id,user);await recoverPrivateSnapshot(id,user)}}
  await initializeFeedReads(DIR,atomicText);
 })();
 return statsReady;
}
const validId=(id:string)=>/^u_[a-f0-9]{40}$/.test(id);
export async function handleSocial(req:IncomingMessage,res:ServerResponse,url:URL,identity:Identity,auctions:AuctionFeed[]=[],canManageAds=false):Promise<boolean>{
 if(!url.pathname.startsWith('/api/social/'))return false;
 const id=identity.id;const method=req.method||'GET';const path=url.pathname.slice('/api/social/'.length);
 if(DEMO&&/^(ad-providers|profile-ad-provider|adsense-settings)(?:\/|$)/.test(path)){send(res,403,{error:'Unavailable in demo mode'});return true}
 try{
  if(await handleCircles(req,res,path,method,identity,mutate))return true;
  if(await handleFederationKeys(req,res,path,method,identity,canManageAds))return true;
  if(await handleBookmarks(req,res,url,path,method,identity,mutate,auctions))return true;
  if(await handleAdSettings(req,res,path,method,canManageAds))return true;
  if(await handlePublicationDetail(req,res,url,path,method,identity,mutate))return true;
  if(await handleProfileGraph(req,res,url,path,method,identity,mutate))return true;
  if(await handleInteractions(req,res,url,path,method,identity,mutate,feedsFor))return true;
  if(await handleAdProviders(req,res,path,method,identity,mutate))return true;
  if(await handleTimeline(req,res,url,path,method,identity,mutate,auctions,canManageAds))return true;
  if(await handleProfileUpdate(req,res,url,path,method,identity,mutate))return true;
  if(await handlePublicationWrites(req,res,url,path,method,identity,mutate))return true;
  if(await handleSources(req,res,url,path,method,identity,mutate))return true;
  if(await handleSeen(req,res,url,path,method,identity,mutate))return true;
  send(res,404,{error:'Social endpoint not found'});return true;
 }catch(error){const message=error instanceof Error?error.message:'Social request failed';send(res,/invalid|empty|required|already|not found|url|feed|source|private|too many|exceeds|unavailable/i.test(message)?400:500,{error:message});return true}
}

export async function managedSources(id:string){return (await load(id)).sources.map(s=>({id:s.slug,name:s.name,url:s.url,kind:'feed' as const}))}
export async function removeManagedSource(id:string,slug:string){await mutate(id,{id,name:'Family member',provider:'passkey'},user=>{user.sources=user.sources.filter(s=>s.slug!==slug)},false)}

export async function pushSourceFeeds(owner:string,enabled:Set<string>){
 const user=await load(owner),read=new Set(user.read),age=profileAge(owner);
 const sources=user.sources.filter(s=>enabled.has('source:'+s.slug));
 const feeds=await feedsFor({...user,sources},owner);
 return feeds.map(f=>{
  const ids=[...new Set(f.items.filter(i=>ageAllowed(age,i)&&!urlBlocked(owner,i.link,i.externalUrl,i.image,...(i.images||[]))).map(i=>i.id))];
  return {key:'source:'+f.slug,name:f.name,error:f.error,ids,unread:ids.filter(id=>!read.has(f.slug+':'+id)).length};
 });
}
export async function pushSourceKeys(owner:string){return (await load(owner)).sources.map(s=>'source:'+s.slug)}

export async function seedDemoSocial(identity:Identity){if(hasSocial(identity.id))return;const user=blank(identity);user.sources=DEMO_FEEDS.map(f=>({...f,customName:true,bio:'',handle:'',type:'rss'}));await save(identity.id,user,false)}

export async function purgeDemoSocial(id:string){await waitForSocialMutation(id);purgeProfileStats(id);purgeAdIndex(id);await removeDemoSocialFolder(join(PUBLIC,id.slice(2)),{recursive:true,force:true});await removeDemoSocialFolder(userPath(id),{force:true})}

