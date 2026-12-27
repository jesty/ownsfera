import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {send,body} from '../../server/social-http.js';
import type {SocialMutate} from '../profiles/mutations.js';
import type {AuctionFeed} from '../../auction-feed.js';
import {listBookmarks,saveBookmark,deleteBookmark,type Bookmark,type BookmarkInput} from '../../bookmarks.js';
import {profileAge,urlBlocked} from '../../family-store.js';
import {ageAllowed} from '../../age-rating.js';
import {origin} from '../../comment-federation.js';
import {load} from '../profiles/repository.js';
import {postItems} from '../publications/render.js';
import {validMedia} from '../feed/parser.js';
import {baseUrl} from '../feed/public-urls.js';
import {feedsFor} from '../feed/service.js';
import type {Item} from '../feed/types.js';
export async function handleBookmarks(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate,auctions:AuctionFeed[]):Promise<boolean>{
 const id=identity.id;
  if(path==='bookmarks'||path.startsWith('bookmarks/')){
   const allowed=(b:Bookmark)=>ageAllowed(profileAge(id),b)&&!urlBlocked(id,b.url,b.sourceUrl,b.externalUrl,b.image);
   if(method==='GET'&&path==='bookmarks'){
    const saved=listBookmarks(id),visible:Bookmark[]=[];
    for(const b of saved){
     if(!allowed(b))continue;
     if(b.kind==='post'){
      const u=new URL(b.url);const m=/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})$/.exec(u.pathname);
      if(u.origin===origin()&&m){const owner='u_'+m[1],user=await load(owner);const current=postItems(owner,user).find(p=>p.id===m[2]);if(!current||!ageAllowed(profileAge(id),current)||urlBlocked(id,current.link,current.externalUrl,current.image,...(current.images||[])))continue;visible.push({...b,title:current.title,description:current.description,image:current.image,ageRating:current.ageRating,externalUrl:current.externalUrl});continue}
     }
     visible.push(b);
    }
    send(res,200,{bookmarks:visible});return true;
   }
   if(method==='DELETE'&&/^bookmarks\/[a-f0-9]{64}$/.test(path)){deleteBookmark(id,path.slice(10));send(res,200,{ok:true});return true}
   if(method==='POST'&&path==='bookmarks'){
    const input=await body(req);
    let value:BookmarkInput|undefined;
    if(input.kind==='search'){
     const feed=auctions.find(f=>f.watchId===input.watchId);
     if(feed)value={kind:'search',title:feed.name,url:feed.url,sourceUrl:feed.url,sourceName:'Vinted',feedSlug:feed.slug};
    }else if(input.kind==='post'){
     const user=await load(id,identity);
     const local=typeof input.url==='string'?validMedia(input.url):null;
     const m=local&&new URL(local).origin===origin()?/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})$/.exec(new URL(local).pathname):null;
     if(m){const owner='u_'+m[1],author=await load(owner);const item=postItems(owner,author).find(i=>i.id===m[2]);if(item&&ageAllowed(profileAge(id),item)&&!urlBlocked(id,item.link,item.externalUrl,item.image,item.embedUrl,...(item.images||[])))value={kind:'post',title:item.title,url:item.link,sourceUrl:baseUrl(owner),sourceName:author.profile.nick,ageRating:item.ageRating,image:item.image,description:item.description.slice(0,1000),externalUrl:item.externalUrl,itemId:item.id}}
     else{const feeds=await feedsFor(user,id);const feed=[...feeds,...auctions].find(f=>f.slug===input.feedSlug);const item=feed?.items.flatMap(i=>('slides' in i&&Array.isArray(i.slides)?[i,...i.slides]:[i])).find(i=>i.id===input.itemId&&i.link===input.url) as Item|undefined;if(feed&&item&&!item.restricted&&validMedia(item.link)&&ageAllowed(profileAge(id),item)&&!urlBlocked(id,item.link,item.externalUrl,item.image,item.embedUrl,...(item.images||[])))value={kind:'post',title:item.title,url:item.link,sourceUrl:feed.url,sourceName:feed.name,ageRating:item.ageRating,image:item.image?.startsWith('/api/images/')?null:item.image,description:item.description.slice(0,1000),externalUrl:item.externalUrl,itemId:item.id,feedSlug:feed.slug}}
    }
    if(!value||urlBlocked(id,value.url,value.sourceUrl,value.externalUrl,value.image)){send(res,404,{error:'Content unavailable'});return true}
    send(res,201,{bookmark:saveBookmark(id,value)});return true;
   }
   send(res,405,{error:'Method not allowed'});return true;
  }
 return false;
}
