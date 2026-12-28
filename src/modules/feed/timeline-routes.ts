import {displayPrivateMedia} from '../circles/media-access.js';
import {remoteAuthor,readRemotePrivate,remoteDisplayItem} from '../circles/remote-sync.js';
import {publicBase} from './public-urls.js';
import {privateItems} from '../circles/static-feeds.js';
import {circlesEnabled} from '../circles/routes.js';
import {circles,canReadPost,isPublic,restrictedVersion,viewerCircles} from '../circles/repository.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {send,body} from '../../server/social-http.js';
import type {SocialMutate} from '../profiles/mutations.js';
import {readFile} from 'node:fs/promises';
import type {AuctionFeed} from '../../auction-feed.js';
import {storageReady,hasSocial} from '../../sqlite-store.js';
import {load,userPath} from '../profiles/repository.js';
import {feedsFor,normalizeRssSource} from './service.js';
import {postItems} from '../publications/render.js';
import {baseUrl} from './public-urls.js';
import {profileAge,urlBlocked,blacklistFor} from '../../family-store.js';
import {ageAllowed} from '../../age-rating.js';
import {createTimeline,timelinePage,parseCursor} from '../../timeline-pages.js';
import {storyItems,timelineItems} from '../../shared/publication-placement.js';
import {unread} from '../../interactions.js';
import {adDeliveryEnabled} from '../advertising/service.js';
import {socialStats} from '../profiles/stats.js';
import {commentPolicy} from '../../shared/comment-policy.js';
import {normalizeAlgorithm} from '../../shared/feed-algorithm.js';
import {clean} from './parser.js';
import type {Feed,Item} from './types.js';
const samePublicationMedia=(a:Pick<Item,'image'|'images'>,b:Pick<Item,'image'|'images'>)=>a.image===b.image&&JSON.stringify(a.images||[])===JSON.stringify(b.images||[]);
export async function handleTimeline(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate,auctions:AuctionFeed[],canManageAds:boolean):Promise<boolean>{
 const id=identity.id;
  const privateAllowed=circlesEnabled()&&identity.provider!=='local'&&identity.provider!=='anonymous';
 const circleState=()=>privateAllowed?{circles:circles(id)}:{};
  if(method==='GET'&&path==='timeline'){
   const scope=JSON.stringify([url.searchParams.get('feed')||'',url.searchParams.get('feeds')!=='0',url.searchParams.get('auctions')!=='0',profileAge(id),blacklistFor(id)]);
   const cursor=parseCursor(url.searchParams.get('cursor')||'');
   const result=cursor&&timelinePage<Item>(id,scope,cursor.token,cursor.offset);
   if(result&&result.items.some(({item})=>item.restricted)){
    if(!privateAllowed){send(res,409,{error:'Timeline expired',reset:true});return true}
    for(const {item} of result.items){if(!item.restricted)continue;const target=new URL(item.link);if(target.origin!==publicBase().origin){const author=remoteAuthor({type:'rss',url:target.href.replace(/post\/[a-f0-9-]{36}$/,'')});if(!author||!(await readRemotePrivate(id,author)).some(i=>i.link===item.link&&(!item.maskedMedia||samePublicationMedia(remoteDisplayItem(id,author,i),item)))){send(res,409,{error:'Timeline expired',reset:true});return true}continue}const match=/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})$/.exec(new URL(item.link).pathname);const owner=match?'u_'+match[1]:'';const saved=owner&&(await load(owner)).posts.find(p=>p.id===item.id);const current=saved?restrictedVersion(saved,id===owner?undefined:viewerCircles(owner,baseUrl(id))):undefined;if(!circlesEnabled()||!current||!canReadPost(owner,current,baseUrl(id))||item.maskedMedia&&!samePublicationMedia(displayPrivateMedia(current,id),item)){send(res,409,{error:'Timeline expired',reset:true});return true}}
   }
   if(!result){send(res,409,{error:'Timeline expired',reset:true});return true}send(res,200,result);return true;
  }
  if(method==='GET'&&path==='state'){
   // An account's first visit creates its publicly subscribable, static RSS/Atom profile.
   if(storageReady()){if(!hasSocial(id))await mutate(id,identity,()=>{});}else try{await readFile(userPath(id))}catch(error){
    if((error as NodeJS.ErrnoException).code==='ENOENT')await mutate(id,identity,()=>{});
    else throw error;
   }
   const user=await load(id,identity);const feeds=await feedsFor(user,id);
   const resolvedSources=user.sources.map(normalizeRssSource).map(source=>{const feed=feeds.find(f=>f.slug===source.slug);return {...source,ownsfera:source.type==='user'||(feed?.ownsfera??source.ownsfera??false),...(source.type==='user'&&feed&&!feed.error?{name:feed.name,handle:feed.handle,bio:feed.bio}:{})}});
   const classified=resolvedSources.filter(source=>source.type==='rss'&&source.ownsfera!==user.sources.find(old=>old.slug===source.slug)?.ownsfera&&feeds.some(feed=>feed.slug===source.slug&&!feed.error&&feed.ownsfera!==undefined));
   if(classified.length)await mutate(id,identity,current=>{for(const source of classified){const saved=current.sources.find(old=>old.slug===source.slug&&old.url===source.url);if(saved)saved.ownsfera=source.ownsfera}},false);
   const personal:Feed={slug:'me',name:user.profile.nick,handle:user.profile.nick,bio:user.profile.bio,avatar:user.profile.avatar,url:baseUrl(id),type:'user',items:[...new Map([...postItems(id,user),...(privateAllowed?await privateItems(id,baseUrl(id)):[])].map(item=>[item.link,item])).values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))};
   const age=profileAge(id);const all=[personal,...feeds,...auctions].filter(f=>!urlBlocked(id,f.url)).map(f=>({...f,items:f.items.filter(raw=>{const item:Item=raw;return (!item.restricted||privateAllowed)&&ageAllowed(age,item)&&!urlBlocked(id,item.link,item.externalUrl,item.image,item.embedUrl,...(item.images||[]))})}));
   if(storageReady()&&url.searchParams.get('paged')==='1'){
    const slug=url.searchParams.get('feed')||'',showFeeds=url.searchParams.get('feeds')!=='0',showAuctions=url.searchParams.get('auctions')!=='0';
    const scope=JSON.stringify([slug,showFeeds,showAuctions,age,blacklistFor(id)]);
    const selected=all.filter(f=>(!slug||f.slug===slug)&&(f.type==='auction'?showAuctions:showFeeds));
    const entries=selected.flatMap(f=>timelineItems<Item>(f.type,f.items).map(item=>({feed:{slug:f.slug},item})));
    const checking=url.searchParams.get('updates')==='1';
    const token=checking?'':createTimeline(id,scope,entries,user.algorithm,user.read);
    const page=checking?{items:[],cursor:null,token:'',total:entries.length}:timelinePage<Item>(id,scope,token,0)!;
    const preview=all.map(f=>({...f,items:f.type==='auction'?f.items:storyItems(f.type,f.items)}));
    send(res,200,{...circleState(),updateKeys:entries.map(({feed,item})=>({key:feed.slug+':'+item.id,at:item.publishedAt})),notificationUnread:unread(id),adProviders:user.adProviders||[],profileAdProviderId:user.profileAdProviderId||null,adsEnabled:adDeliveryEnabled(),canManageAds,stats:socialStats(id),commentPolicy:commentPolicy(user.commentPolicy),profile:user.profile,posts:user.posts.filter(post=>(isPublic(post)||privateAllowed)&&ageAllowed(age,post)&&!urlBlocked(id,post.link,post.image,...(post.images||[]))).map(p=>isPublic(p)?p:displayPrivateMedia(p,id)),sources:resolvedSources,seen:user.seen,read:user.read,algorithm:user.algorithm,publicUrl:baseUrl(id),feeds:preview,timeline:page.items,timelinePage:{cursor:page.cursor,token:page.token,total:page.total}});return true;
   }
   send(res,200,{...circleState(),notificationUnread:unread(id),adProviders:user.adProviders||[],profileAdProviderId:user.profileAdProviderId||null,adsEnabled:adDeliveryEnabled(),canManageAds,stats:socialStats(id),commentPolicy:commentPolicy(user.commentPolicy),profile:user.profile,posts:user.posts.filter(post=>(isPublic(post)||privateAllowed)&&ageAllowed(age,post)&&!urlBlocked(id,post.link,post.image,...(post.images||[]))).map(p=>isPublic(p)?p:displayPrivateMedia(p,id)),sources:resolvedSources,seen:user.seen,read:user.read,algorithm:user.algorithm,publicUrl:baseUrl(id),feeds:all,timeline:url.searchParams.get('compact')==='1'?[]:all.flatMap(f=>f.items.map(item=>({feedSlug:f.slug,item}))).sort((a,b)=>b.item.publishedAt.localeCompare(a.item.publishedAt)||a.feedSlug.localeCompare(b.feedSlug)||a.item.id.localeCompare(b.item.id))});return true;
  }
  if(method==='PUT'&&path==='algorithm'){
   const input=await body(req);
   if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid algorithm settings');
   const algorithm=normalizeAlgorithm(input);
   await mutate(id,identity,user=>{user.algorithm=algorithm},false);
   send(res,200,{algorithm});return true;
  }
  if(method==='POST'&&path==='read'){
   const input=await body(req);
   const keys=(Array.isArray(input.ids)?input.ids:[input.id]).map((v:unknown)=>clean(v,500));
   if(!keys.length||keys.length>100||keys.some((key:string)=>!key||!key.includes(':'))||typeof input.read!=='boolean')throw Error('Invalid read state');
   await mutate(id,identity,user=>{const values=new Set(user.read);for(const key of keys){if(input.read)values.add(key);else values.delete(key)}user.read=[...values].slice(-5000)},false);
   send(res,200,{ok:true});return true;
  }
 return false;
}
export async function handleSeen(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate):Promise<boolean>{
 const id=identity.id;
  if(method==='POST'&&path==='seen'){
   const input=await body(req);
   const keys=(Array.isArray(input.ids)?input.ids:[input.id]).map((v:unknown)=>clean(v,500));
   if(!keys.length||keys.length>1000||keys.some((key:string)=>!key||!key.includes(':')))throw Error('Invalid story seen state');
   await mutate(id,identity,user=>{user.seen=[...new Set([...user.seen,...keys])].slice(-20000)},false);
   send(res,200,{ok:true});return true;
  }
 return false;
}
