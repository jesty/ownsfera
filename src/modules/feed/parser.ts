import {XMLParser} from 'fast-xml-parser';
import {peerTubeFeed,peerTubeEmbed} from '../../shared/peertube.js';
import {commentEndpoint} from '../../comment-federation.js';
import {reactionEndpoint} from '../../interactions.js';
import type {Item} from './types.js';

export const feedParser=new XMLParser({processEntities:false,ignoreAttributes:false,attributeNamePrefix:'@_',textNodeName:'#text'});
export const clean=(v:unknown,max=5000)=>typeof v==='string'?v.trim().slice(0,max):'';
export const validMedia=(v:unknown)=>{const s=clean(v,2048);if(!s)return null;try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:null}catch{return null}};
export const arr=(v:any):any[]=>v==null?[]:Array.isArray(v)?v:[v];
const val=(v:any):string=>v==null?'':typeof v==='object'?(typeof v['#text']==='string'?v['#text']:typeof v['@_href']==='string'?v['@_href']:''):String(v);
const htmlEntities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—',hellip:'…',euro:'€',laquo:'«',raquo:'»',aacute:'á',Aacute:'Á',agrave:'à',Agrave:'À',eacute:'é',Eacute:'É',egrave:'è',Egrave:'È',igrave:'ì',Igrave:'Ì',ograve:'ò',Ograve:'Ò',ugrave:'ù',Ugrave:'Ù',uuml:'ü',Uuml:'Ü',ouml:'ö',Ouml:'Ö',auml:'ä',Auml:'Ä',ccedil:'ç',Ccedil:'Ç',ntilde:'ñ',Ntilde:'Ñ',copy:'©',reg:'®',trade:'™',middot:'·',bull:'•',times:'×',divide:'÷',deg:'°',pound:'£',cent:'¢',yen:'¥'};
export function decodeHtmlEntities(value:string):string{
 // RSS text can contain HTML entities escaped twice (e.g. &amp;#8217;).
 // Decode a bounded number of passes to support both layers safely.
 let text=value;
 for(let pass=0;pass<3;pass++){
  const decoded=text.replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z]+);/gi,(match,entity:string)=>{
   if(entity[0]==='#'){
    const hex=entity[1]?.toLowerCase()==='x';
    const point=Number.parseInt(entity.slice(hex?2:1),hex?16:10);
    return point>0&&point<=0x10ffff&&!(point>=0xd800&&point<=0xdfff)?String.fromCodePoint(point):match;
   }
   return Object.hasOwn(htmlEntities,entity)?htmlEntities[entity]:Object.hasOwn(htmlEntities,entity.toLowerCase())?htmlEntities[entity.toLowerCase()]:match;
  });
  if(decoded===text)break;
  text=decoded;
 }
 return text;
}
const plain=(v:unknown)=>decodeHtmlEntities(String(v??'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
/** RSS publishers often embed the lead photo in HTML instead of an enclosure. */
function feedImage(entry:any,articleUrl:string,feedUrl:string):string|null{
 const imageCandidate=(x:any):string=>val(arr(x)[0]?.['@_url']||arr(x)[0]?.['@_href']||arr(x)[0]);
 const group=arr(entry['media:group'])[0];
 const enclosure=arr(entry.enclosure).find(x=>String(x?.['@_type']||'').startsWith('image/'));
 const atomEnclosure=arr(entry.link).find(x=>x?.['@_rel']==='enclosure'&&String(x?.['@_type']||'').startsWith('image/'));
 const raw=val(enclosure?.['@_url'])||val(atomEnclosure?.['@_href'])||imageCandidate(entry['media:thumbnail'])||
  imageCandidate(entry['media:content'])||imageCandidate(group?.['media:thumbnail'])||
  imageCandidate(group?.['media:content'])||imageCandidate(entry['itunes:image'])||
  imageCandidate(entry['image']);
 const content=[entry['content:encoded'],entry.description,entry.summary,entry.content]
  .map(val).join(' ');
 const img=/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(content);
 const candidate=raw||img?.[1]||img?.[2]||img?.[3]||'';
 if(!candidate)return null;
 try{
  return validMedia(new URL(candidate.replaceAll('&amp;','&'),articleUrl||feedUrl).href);
 }catch{return null}
}
export function isOwnsferaFeedDocument(doc:any):boolean{
 const root=doc?.rss||doc?.feed;const channel=doc?.rss?.channel||doc?.feed;if(!root||!channel)return false;
 const namespaces=new Set(['https://ownsfera.com/ns/1']);
 for(const [key,value] of Object.entries({...root,...channel})){
  if(!key.startsWith('@_xmlns:')||!namespaces.has(String(value)))continue;
  const prefix=key.slice('@_xmlns:'.length);
  const marker=channel[prefix+':profile'];
  if(marker&&typeof marker==='object'&&val(marker['@_version'])==='1'&&/^u_[a-f0-9]{40}$/.test(val(marker[prefix+':id'])))return true;
 }
 return false;
}
export function parseFeed(xml:string,feedUrl=''):Item[]{return parseFeedDocument(feedParser.parse(xml),feedUrl)}
export function parseFeedDocument(doc:any,feedUrl:string):Item[]{
 const entries=[...arr(doc?.rss?.channel?.item),...arr(doc?.feed?.entry),...arr(doc?.['rdf:RDF']?.item)];
 if(!entries.length&&!doc?.rss&&!doc?.feed&&!doc?.['rdf:RDF'])throw Error('URL is not an RSS or Atom feed');
 return entries.slice(0,40).map((v:any,i)=>{
  const candidates=arr(v.link);
  const link=val(candidates.find(x=>x?.['@_rel']==='alternate')||candidates.find(x=>x?.['@_href'])||v.link)||val(v.guid)||'';
  const image=feedImage(v,validMedia(link)||'',feedUrl);
  const embedUrl=peerTubeFeed(feedUrl)?peerTubeEmbed(val(arr(v['media:embed'])[0]?.['@_url']),link)||undefined:undefined;
  const date=val(v.pubDate)||val(v.published)||val(v.updated);
  const ts=Date.parse(date);
  let reactionsUrl:string|undefined,commentsUrl:string|undefined,commentFeed:string|undefined,commentCount:number|undefined,type:Item['type'];
  try{const endpoint=commentEndpoint(link);if(val(v['ownsfera:comments'])===endpoint||new URL(feedUrl).origin===new URL(link).origin&&/^\/social\/u\/[a-f0-9]{40}\/(rss\.xml|atom\.xml)$/.test(new URL(feedUrl).pathname)){commentsUrl=endpoint;type=arr(v.category).some(c=>val(c)==='story'||c?.['@_term']==='story')?'story':'post'}}catch{}
  try{if(commentsUrl&&val(v['ownsfera:reactions'])===reactionEndpoint(link)&&new URL(feedUrl).origin===new URL(link).origin)reactionsUrl=reactionEndpoint(link)}catch{}
  const rawCount=val(v['slash:comments']||v['thr:total']);if(/^\d+$/.test(rawCount)&&Number.isSafeInteger(Number(rawCount)))commentCount=Number(rawCount);
  try{const raw=val(v['wfw:commentRss'])||val(arr(v.link).find(x=>x?.['@_rel']==='replies'&&/xml/.test(x?.['@_type']||'')));if(raw)commentFeed=validMedia(new URL(raw,feedUrl||link).href)||undefined}catch{}
  const editedAt=commentsUrl?validExpiry(val(v['ownsfera:editedAt'])):undefined;
  const maskedMedia=!!commentsUrl&&val(v['ownsfera:maskedMedia'])==='true';
  // Native galleries list their public image slots in order, even after unmasking.
  // Only accept author-owned public WebP URLs; never import a protected URL from a public feed.
  let publicGallery:string[]=[];
  if(commentsUrl&&type==='post'){
   try{
    const article=new URL(link),owner=/^\/social\/u\/([a-f0-9]{40})\/post\/[a-f0-9-]{36}$/.exec(article.pathname)?.[1];
    if(owner){const media=arr(v['media:content']).map(c=>val(c?.['@_url']));const candidates=media.length?media:arr(v.link).filter(c=>c?.['@_rel']==='enclosure').map(c=>val(c?.['@_href']));
     publicGallery=candidates.filter(value=>{try{const u=new URL(value);return u.origin===article.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/social/media/'+owner+'/[a-f0-9]{64}\\.webp$').test(u.pathname)}catch{return false}}).slice(0,10);
    }
   }catch{}
  }
  return {editedAt,expiresAt:commentsUrl&&type==='story'?validExpiry(val(v['ownsfera:expiresAt'])):undefined,maskedStory:commentsUrl&&val(v['ownsfera:maskedStory'])==='true'?true:undefined,maskedMedia:maskedMedia?true:undefined,...(publicGallery.length>1||maskedMedia&&publicGallery.length?{images:publicGallery}:{}),externalUrl:commentsUrl?validMedia(val(v['ownsfera:sharedLink']))||undefined:undefined,reactionsUrl,embedUrl,ageRating:peerTubeFeed(feedUrl)&&val(v['media:rating'])==='adult'?18:([18,16,13] as const).find(age=>arr(v.category).some(c=>val(c)===age+'+'||c?.['@_term']===age+'+')),aiGenerated:arr(v.category).some(c=>val(c)==='AI Generated'||c?.['@_term']==='AI Generated'),adv:arr(v.category).some(c=>val(c)==='ADV'||c?.['@_term']==='ADV'),commentsUrl,commentCount,commentFeed,type,id:clean(val(v.guid)||val(v.id)||link||'item-'+i,400),title:plain(val(v.title)).slice(0,300)||'Untitled',description:plain(val(v.description)||val(v.summary)||val(v['content:encoded'])).slice(0,1000),image,link:validMedia(link)||'',publishedAt:Number.isFinite(ts)?new Date(ts).toISOString():new Date(0).toISOString(),author:plain(val(v['dc:creator'])||val(v.author)).slice(0,100)};
 }).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}

function validExpiry(value:string){const ts=Date.parse(value);return Number.isFinite(ts)?new Date(ts).toISOString():undefined}
