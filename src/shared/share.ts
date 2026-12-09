import {bandcampArtistUrl} from './bandcamp.js';
import {peerTubeFeed} from './peertube.js';
import {normalizeSearchUrl} from './urls.js';

// A platform share may supply the URL in `url`, `text`, or even `title`.
// This helper is strictly a parser. It does not fetch remote addresses or alter user state.
export function getSharedVintedSearch(params:URLSearchParams):string|null {
 for(const field of ['url','text','title']){
  const value=params.get(field);
  if(!value||value.length>8192)continue;
  const candidates=[value.trim(),...(value.match(/https:\/\/[^\s<>"']+/g)||[])];
  for(const candidate of candidates){
   // Strip punctuation commonly inserted by messengers after a shared link.
   const cleaned=candidate.replace(/[),.;!?]+$/g,'');
   try{return normalizeSearchUrl(cleaned)}catch{}
  }
 }
 return null;
}

/** Extract one safe, absolute web URL from Android PWA share fields. No network access. */
export function getSharedWebLink(params:URLSearchParams):string|null {
 for(const field of ['url','text','title']){
  const value=params.get(field);
  if(!value||value.length>8192)continue;
  const candidates=[value.trim(),...(value.match(/https?:\/\/[^\s<>"']+/gi)||[])];
  for(const candidate of candidates){
   const cleaned=candidate.replace(/[),.;!?]+$/g,'');
   try{
    const url=new URL(cleaned);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.href.length>2048)return null;
    return url.href;
   }catch{}
  }
 }
 return null;
}
/** Vinted links belong in Actions, even when they are not supported saved searches. */
export function isVintedLink(input:string):boolean{
 try{return /(^|\.)vinted\.(it|fr|com|co\.uk|de|es|nl|be|pt|pl|at|cz|lt|se|dk|fi|ro|hu|sk)$/.test(new URL(input).hostname.toLowerCase())}
 catch{return false}
}

/** A share can be a single web URL or ordinary text; caller decides the action. */
export function sharedPostText(params:URLSearchParams):string{
 const url=getSharedWebLink(params);
 const text=(params.get('text')||'').trim();
 if(text&&text!==url){
  const remainder=url?text.replace(url,'').trim():text;
  if(remainder)return remainder.slice(0,5000);
 }
 const title=(params.get('title')||'').trim();
 return title!==url?title.slice(0,5000):'';
}
export function obviousFeedLink(raw:string):boolean{
 try{
  const url=new URL(raw),host=url.hostname.toLowerCase(),path=url.pathname.toLowerCase();
  return !!bandcampArtistUrl(raw)||/(^|\.)(bsky\.app|substack\.com|mastodon\.social|open\.spotify\.com|podcasts\.apple\.com|youtube\.com|www\.youtube\.com|m\.youtube\.com)$/.test(host)
   ||host.endsWith('.substack.com')||/\/(rss(\.xml)?|atom(\.xml)?|feed(\.xml|\.json)?)(\/)?$/.test(path)
   ||/\.(rss|atom|xml)$/.test(path)||/\/social\/u\/[a-f0-9]{40}\//.test(path);
 }catch{return false}
}

export const isExplicitFeedLink=(raw:string):boolean=>{
 try{
  const u=new URL(raw),h=u.hostname.toLowerCase(),p=u.pathname.toLowerCase();
  return !!bandcampArtistUrl(raw)||peerTubeFeed(raw)||h==='bsky.app'||h.endsWith('.substack.com')||h==='podcasts.apple.com'
   ||(h==='open.spotify.com'&&p.startsWith('/show/'))
   ||(['youtube.com','www.youtube.com','m.youtube.com'].includes(h)&&/^\/(?:@|channel\/|user\/|c\/)/.test(p))
   ||/\/(?:rss(?:\.xml)?|atom(?:\.xml)?|feed(?:\.xml|\.json)?)\/?$/.test(p)
   ||/\.(?:rss|atom|xml)$/.test(p)
   ||/\/social\/u\/[a-f0-9]{40}\//.test(p);
 }catch{return false}
};

export type FollowLink={kind:'search'|'web'|'unsupported-vinted';url:string};
export function classifyFollowLink(params:URLSearchParams):FollowLink|null {
 const search=getSharedVintedSearch(params);
 if(search)return {kind:'search',url:search};
 const link=getSharedWebLink(params);
 if(!link)return null;
 return {kind:isVintedLink(link)?'unsupported-vinted':'web',url:link};
}
