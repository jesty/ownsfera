import {storyExpired} from '../../shared/publication-placement.js';
import {isPublic} from '../circles/repository.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {DEMO,requireDemoActive} from '../../demo.js';
import {instanceKeys,origin,INSTANCE_DISCOVERY_PATH,canonicalPost,commentEndpoint,authenticateEnvelope,authenticateReactionEnvelope,makeIntent,signedIntent,remoteJson,listComments,changeComments,rateLimit,type Author} from '../../comment-federation.js';
import {ensureProfileKey,readProfileKey,rotateProfileKey,rotateAllProfileKeys,publicKeyStatus,certifyProfileKey} from '../../profile-federation.js';
import {reactionEndpoint,validReaction,summary as reactionSummary,setReaction,notifications,unread,markNotifications} from '../../interactions.js';
import {commentPolicy,effectiveCommentPolicy,enforceCommentPolicy} from '../../shared/comment-policy.js';
import {profileAge,urlBlocked,federationProfileIds} from '../../family-store.js';
import {ageAllowed} from '../../age-rating.js';
import {socialIds} from '../../sqlite-store.js';
import {load} from '../profiles/repository.js';
import {socialStats} from '../profiles/stats.js';
import {baseUrl} from '../feed/public-urls.js';
import {clean,parseFeed} from '../feed/parser.js';
import {cachedFeed} from '../feed/cache.js';
import {readHttp} from '../feed/http-client.js';
import {publicationPreview} from '../publications/preview.js';
import type {SocialUser,Feed} from '../feed/types.js';
import {send,body} from '../../server/social-http.js';
async function existingPublication(post:string){const u=new URL(canonicalPost(post));if(u.origin!==origin())throw Error('Invalid local publication');const [, , ,owner,,pid]=u.pathname.split('/');const user=await load('u_'+owner);const publication=user.posts.find(p=>p.id===pid);if(!publication||storyExpired(publication)||!isPublic(publication))throw Error('Post not found');return {ageRating:publication.ageRating,owner:baseUrl('u_'+owner),policy:effectiveCommentPolicy(user.commentPolicy,publication.commentPolicy)}}
export async function publicComments(req:IncomingMessage,res:ServerResponse,url:URL):Promise<boolean>{
 const embedMatch=/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})\/oembed$/.exec(url.pathname);
 if(embedMatch&&req.method==='GET'){
  try{
   rateLimit('oembed:'+String(req.socket.remoteAddress),120);
   const target=new URL(url.pathname.slice(0,-7),origin()).href,preview=await publicationPreview(target),q=preview.quote!;
   // Link-type oEmbed never injects executable HTML. Restricted publications expose no preview media or text publicly.
   const restricted=!!q.ageRating;
   send(res,200,{version:'1.0',type:'link',provider_name:'ownsfera',provider_url:origin(),title:restricted?'Age-restricted publication':preview.title,description:restricted?'':preview.description,author_name:q.author,author_url:q.authorUrl,...(!restricted&&preview.image?{thumbnail_url:preview.image}:{}),_ownsfera_publication:true,_ownsfera_avatar:q.avatar,_ownsfera_published:q.publishedAt,_ownsfera_kind:q.kind,_ownsfera_age:q.ageRating,_ownsfera_adv:q.adv,_ownsfera_ai:q.aiGenerated});
  }catch{send(res,404,{error:'Post not found'})}return true
 }

 if(url.pathname===INSTANCE_DISCOVERY_PATH&&req.method==='GET'){send(res,200,{version:1,origin:origin(),publicKey:instanceKeys().publicKey,profileKeys:true,...(!DEMO?{messaging:1}:{})});return true}
 const keyMatch=/^\/social\/u\/([a-f0-9]{40})\/federation-key\.json$/.exec(url.pathname);
 if(keyMatch&&req.method==='GET'){
  try{rateLimit('profile-key:'+String(req.socket.remoteAddress),120);const id='u_'+keyMatch[1];requireDemoActive(id);const key=readProfileKey(id);if(!key){send(res,404,{error:'Profile key not found'});return true}send(res,200,certifyProfileKey(baseUrl(id),origin(),key,instanceKeys().privateKey))}catch{send(res,400,{error:'Profile key unavailable'})}return true
 }
 const statsMatch=/^\/social\/u\/([a-f0-9]{40})\/stats$/.exec(url.pathname);
 if(statsMatch&&req.method==='GET'){send(res,200,socialStats('u_'+statsMatch[1]));return true}
 if(/^\/social\/u\/[a-f0-9]{40}\/post\/[a-f0-9-]{36}\/reactions$/.test(url.pathname)){
  try{
   const post=new URL(url.pathname.slice(0,-10),origin()).href;
   rateLimit('reaction-public:'+String(req.socket.remoteAddress),120);
   const publication=await existingPublication(post);
   if(req.method==='GET'){send(res,200,{...reactionSummary(post),disabled:!!publication.policy.reactionsDisabled});return true}
   if(req.method!=='POST'||!String(req.headers['content-type']).startsWith('application/json')){send(res,405,{error:'Method not allowed'});return true}
   const input=await body(req);
   const intent=await authenticateReactionEnvelope(input.envelope,post);
   if(DEMO&&intent.issuer===origin())requireDemoActive('u_'+new URL(intent.author.profile).pathname.split('/')[3]);
   rateLimit('reaction-author:'+intent.author.profile,40);
   const raw=intent.text.slice('ownsfera-reaction:'.length);
   if(raw!=='remove'&&!validReaction(raw))throw Error('Invalid reaction');
   const current=await existingPublication(post);
   send(res,200,{...setReaction(post,intent.author,raw==='remove'?null:raw,!!current.policy.reactionsDisabled,intent.nonce,intent.issuer,intent.issued),disabled:!!current.policy.reactionsDisabled});
  }catch(e){send(res,400,{error:e instanceof Error?e.message:'Reactions unavailable'})}
  return true;
 }
 if(!/^\/social\/u\/[a-f0-9]{40}\/post\/[a-f0-9-]{36}\/comments$/.test(url.pathname))return false;
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return true}
 try{const post=new URL(url.pathname.slice(0,-9),origin()).href;rateLimit('public:'+String(req.socket.remoteAddress),120);const publication=await existingPublication(post);if(req.method==='GET'){send(res,200,{comments:await listComments(post),policy:publication.policy});return true}if(req.method!=='POST'||!String(req.headers['content-type']).startsWith('application/json')){send(res,405,{error:'Invalid comment request'});return true}const input=await body(req);if(DEMO&&!input.envelope)throw Error('Signed interaction required in demo mode');if(input.envelope){const intent=await authenticateEnvelope(input.envelope,post);rateLimit('author:'+intent.author.profile);const current=await existingPublication(post);if(intent.operation==='add')enforceCommentPolicy(current.policy,false);send(res,200,{...await changeComments(post,current.owner,intent.operation,intent.text,intent.comment,intent.author,undefined,intent),policy:current.policy})}else{rateLimit('anonymous:'+String(req.socket.remoteAddress));if(input.operation!=='add'&&input.operation!=='delete')throw Error('Invalid comment request');const current=await existingPublication(post);if(input.operation==='add')enforceCommentPolicy(current.policy,true);send(res,200,{...await changeComments(post,current.owner,input.operation,input.text,input.comment,null,typeof input.token==='string'?input.token:undefined),policy:current.policy})}}catch(e){send(res,400,{error:e instanceof Error?e.message:'Comments unavailable'})}return true
}

export async function handleFederationKeys(req:IncomingMessage,res:ServerResponse,path:string,method:string,identity:Identity,canManageAds:boolean):Promise<boolean>{
 const id=identity.id;
  if(path==='federation/key'){
   if(DEMO){send(res,403,{error:'Unavailable in demo mode'});return true}
   if(identity.provider==='local'){send(res,403,{error:'Authenticated account required'});return true}
   if(method==='GET'){send(res,200,publicKeyStatus(ensureProfileKey(id)));return true}
   if(method==='POST'){rateLimit('key-rotation:'+id,3);send(res,200,publicKeyStatus(rotateProfileKey(id)));return true}
   send(res,405,{error:'Method not allowed'});return true
  }
  if(path==='federation/rotate-all'){
   if(DEMO){send(res,403,{error:'Unavailable in demo mode'});return true}
   if(!canManageAds){send(res,403,{error:'Instance administrator required'});return true}
   if(method!=='POST'){send(res,405,{error:'Method not allowed'});return true}
   rateLimit('key-rotation-all',2);send(res,200,{rotated:rotateAllProfileKeys([...federationProfileIds(),...socialIds()])});return true
  }
 return false;
}
type Mutate=<T>(id:string,identity:Identity,fn:(x:SocialUser)=>Promise<T>|T,regeneratePublic?:boolean)=>Promise<T>;
export async function handleInteractions(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:Mutate,feedsFor:(user:SocialUser,id?:string)=>Promise<Feed[]>):Promise<boolean>{
 const id=identity.id;
  if(method==='GET'&&path==='notifications'){const result=notifications(id,Math.max(0,Math.min(10000,Number(url.searchParams.get('offset'))||0)));send(res,200,result);return true}
  if(method==='POST'&&path==='notifications/read'){const input=await body(req);markNotifications(id,typeof input.id==='string'?input.id:undefined);send(res,200,{unread:unread(id)});return true}
  if(method==='POST'&&path==='reactions'){
   const input=await body(req);rateLimit('reaction-local:'+id,120);
   const user=await load(id,identity),author:Author={profile:baseUrl(id),name:clean(user.profile.nick,100)||'ownsfera user'};
   const posts=input.operation==='list'?Array.isArray(input.posts)?input.posts.slice(0,40):[input.post]:[input.post];
   const result:Record<string,unknown>={};
   if(input.operation!=='list'&&input.operation!=='set')throw Error('Invalid reaction operation');
   if(input.operation==='set'&&input.value!==null&&!validReaction(input.value))throw Error('Invalid reaction');
   for(const raw of [...new Set(posts)]){
    try{
     if(typeof raw!=='string')throw Error('Invalid publication');
     const post=canonicalPost(raw),endpoint=reactionEndpoint(post),local=new URL(post).origin===origin();
     if(urlBlocked(id,post,endpoint))throw Error('Reactions unavailable');
     if(local){
      const publication=await existingPublication(post);
      if(!ageAllowed(profileAge(id),publication))throw Error('Reactions unavailable');
      const disabled=!!publication.policy.reactionsDisabled;
      result[post]={...(input.operation==='set'?setReaction(post,author,input.value,disabled):reactionSummary(post,author.profile)),disabled};
     }else{
      // Remote writes require an advertised source and the same age checks as comments.
      const source=user.sources.find(source=>cachedFeed(source.url)?.items.some(i=>i.reactionsUrl===endpoint&&ageAllowed(profileAge(id),i)));
      if(!source)throw Error('Reactions unavailable');
      if(DEMO&&input.operation==='set')throw Error('Remote interaction unavailable in demo mode');
      if(input.operation==='set')result[post]=await remoteJson(endpoint,{envelope:signedIntent(makeIntent(post,author,'add','ownsfera-reaction:'+(input.value??'remove')))});
      else result[post]=await remoteJson(endpoint);
     }
    }catch(e){if(input.operation==='set')throw e}
   }
   send(res,200,{results:result});return true
  }
  if(method==='PUT'&&path==='comment-policy'){const input=await body(req);const policy=commentPolicy(input);await mutate(id,identity,user=>{user.commentPolicy=policy},false);send(res,200,{policy});return true}
  if(method==='PUT'&&/^posts\/[a-f0-9-]{36}\/comment-policy$/.test(path)){const pid=path.split('/')[1];const policy=commentPolicy(await body(req));await mutate(id,identity,user=>{const p=user.posts.find(p=>p.id===pid);if(!p)throw Error('Post not found');p.commentPolicy=policy},false);send(res,200,{policy});return true}
  if(method==='POST'&&path==='comments'){
   const input=await body(req);const operation=input.operation;rateLimit('local:'+id,40);
   if(operation==='external'){const user=await load(id,identity);const source=user.sources.find(s=>s.slug===input.feed);const item=source&&cachedFeed(source.url)?.items.find(i=>i.id===input.item);if(!item?.commentFeed||urlBlocked(id,source?.url,item.link,item.commentFeed)||!ageAllowed(profileAge(id),item))throw Error('Comments unavailable');const comments=parseFeed(await readHttp(item.commentFeed,512000),item.commentFeed).map(i=>({id:i.id,text:i.description||i.title,createdAt:i.publishedAt,author:{name:i.author||'Anonymous'}}));send(res,200,{comments});return true}
   const post=canonicalPost(input.post);const endpoint=commentEndpoint(post);if(urlBlocked(id,post,endpoint))throw Error('Comments unavailable');const local=new URL(post).origin===origin();
   if(local&&!ageAllowed(profileAge(id),await existingPublication(post)))throw Error('Comments unavailable');
   if(!local&&profileAge(id)<18){const user=await load(id,identity);const feeds=await feedsFor(user,id);if(!feeds.some(f=>f.items.some(i=>i.commentsUrl===endpoint&&ageAllowed(profileAge(id),i))))throw Error('Comments unavailable')}
   if(operation==='list'){const result=local?{comments:await listComments(post),policy:(await existingPublication(post)).policy}:await remoteJson(endpoint);if(input.limit!==undefined){const limit=Math.max(1,Math.min(100,Number(input.limit)||30));const offset=Math.max(0,Math.floor(Number(input.offset)||0));const total=result.comments.length;send(res,200,{...result,comments:result.comments.slice(offset,offset+limit),total,hasMore:offset+limit<total})}else send(res,200,result);return true}
   if(operation!=='add'&&operation!=='delete')throw Error('Invalid comment request');const text=operation==='add'?input.text:'';if(operation==='add'&&(typeof text!=='string'||!text.trim()||text.length>2000))throw Error('Invalid comment');const comment=operation==='delete'?clean(input.comment,36):'';const user=await load(id,identity);const author:Author={profile:baseUrl(id),name:clean(user.profile.nick,100)||'ownsfera user'};const token=typeof input.token==='string'?input.token:undefined;const anonymous=!DEMO&&(input.anonymous===true||!!token);
   if(local){const publication=await existingPublication(post);if(operation==='add')enforceCommentPolicy(publication.policy,anonymous);send(res,200,{...await changeComments(post,publication.owner,operation,text,comment,anonymous?null:author,token),policy:publication.policy})}else{if(DEMO)throw Error('Remote interaction unavailable in demo mode');const payload=anonymous?{operation,text,comment,token}:{envelope:signedIntent(makeIntent(post,author,operation,text,comment))};send(res,200,await remoteJson(endpoint,payload))}return true;
  }
 return false;
}
