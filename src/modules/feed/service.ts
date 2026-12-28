import {storyExpired} from '../../shared/publication-placement.js';
import {remoteAuthor,readRemotePrivate,remoteDisplayItem} from '../circles/remote-sync.js';
import {privateItems} from '../circles/static-feeds.js';
import {baseUrl} from './public-urls.js';
import {circlesEnabled} from '../circles/routes.js';
import type {Source,SocialUser,Feed} from './types.js';
import {decodeHtmlEntities} from './parser.js';
import {externalItems,blueskyItems} from './cache.js';
import {load} from '../profiles/repository.js';
import {followersOf,followingOf} from '../profiles/stats.js';
import {postItems} from '../publications/render.js';
import {urlBlocked} from '../../family-store.js';
import {withArticleImages} from '../../rss-article-images.js';
/** Normalize native profiles and supported networks to a single source model. */
/** Reuse Social Engine's RSS autodiscovery UX, but validate each URL server-side. */
export function normalizeRssSource(source:Source):Source{return source.type==='rss'?{...source,name:decodeHtmlEntities(source.name),handle:decodeHtmlEntities(source.handle),bio:decodeHtmlEntities(source.bio)}:source}
export async function feedsFor(user:SocialUser,id?:string):Promise<Feed[]>{
 const sources=user.sources.map(normalizeRssSource).filter(s=>!id||!urlBlocked(id,s.url));
 const unique=[...new Map(sources.map(s=>[s.url,s])).values()];
 return Promise.all(unique.map(async source=>{try{
  if(source.type==='bluesky'){
   const result=await blueskyItems(source);return {...source,...result};
  }
  if(source.type==='user'){
   const match=/\/social\/u\/([a-f0-9]{40})\//.exec(source.url);
   if(!match)return {...source,items:[],error:'Invalid profile'};
   const otherId='u_'+match[1];const other=await load(otherId);
   return {...source,name:source.customName&&source.name!=='ownsfera author'?source.name:other.profile.nick,handle:other.profile.nick,bio:other.profile.bio,avatar:other.profile.avatar,authorProfile:{nick:other.profile.nick,displayName:other.profile.displayName,link:other.profile.link,avatar:other.profile.avatar,followers:followersOf(otherId)?.size||0,following:followingOf(otherId)?.size||0},items:[...new Map([...postItems(otherId,other),...(id&&circlesEnabled()?await privateItems(otherId,baseUrl(id)):[])].map(item=>[item.link,item])).values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,40),checkedAt:new Date().toISOString()};
  }
  const result=await externalItems(source);const ownsfera=result.ownsfera??source.ownsfera??false;const author=id&&remoteAuthor(source);const restricted=author&&id?(await readRemotePrivate(id,author)).map(item=>remoteDisplayItem(id,author,item)):[];return {...source,...result,ownsfera:ownsfera||restricted.length>0,items:restricted.length?[...new Map([...withArticleImages(result.items.filter(i=>!storyExpired(i)&&(!id||!urlBlocked(id,i.link,i.externalUrl)))),...restricted].map(i=>[i.link,i])).values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)):withArticleImages(result.items.filter(i=>!storyExpired(i)&&(!id||!urlBlocked(id,i.link,i.externalUrl)))),...(ownsfera||restricted.length||result.items.some(i=>i.commentsUrl)?{type:'user' as const}:{})};
 }catch(error){return {...source,items:[],error:error instanceof Error?error.message:'Source unavailable'};}}));
}
