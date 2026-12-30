import {archivePage,deleteArchivedStory} from './story-archive.js';
import {storyExpired,storyExpiresAt} from '../../shared/publication-placement.js';
import {displayPrivateMedia} from '../circles/media-access.js';
import {storageReady} from '../../sqlite-store.js';
import {isPrivateMediaUrl} from '../circles/media-access.js';
import {isPublic,validateVisibility} from '../circles/repository.js';
import {circlesEnabled} from '../circles/routes.js';
import {privateItems} from '../circles/static-feeds.js';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {send,body} from '../../server/social-http.js';
import type {SocialMutate} from '../profiles/mutations.js';
import {randomUUID} from 'node:crypto';
import {DEMO,DEMO_MAX_POSTS} from '../../demo.js';
import {profileAge,urlBlocked} from '../../family-store.js';
import {ageAllowed} from '../../age-rating.js';
import {load} from '../profiles/repository.js';
import {postItems} from './render.js';
import {publicAdMarkup} from '../advertising/service.js';
import {baseUrl,publicBase} from '../feed/public-urls.js';
import {clean,validMedia} from '../feed/parser.js';
import {validateGallery,validateStoryDesign,validatePhotoMasks} from '../../shared/publication-design.js';
import {deletePostInteractions} from '../../interactions.js';
import {origin} from '../../comment-federation.js';
import {publicationReference,linkPreview} from '../../link-preview.js';
import {publicationPreview} from './preview.js';
import {prepareMaskedStory,prepareMaskedPhoto,rehomePublicationMedia} from '../../social-media.js';
import {hasMaskedMedia} from './masked-variants.js';
import {applyPublicationEdit} from './edit.js';
import type {Post} from '../feed/types.js';
export async function handlePublicationDetail(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate):Promise<boolean>{
 const id=identity.id;
  if(method==='GET'&&path==='stories/archive'){
   const page=storageReady()?archivePage(id,url.searchParams.get('cursor')):{posts:[],next:null};
   send(res,200,{...page,posts:page.posts.filter(p=>ageAllowed(profileAge(id),p)&&!urlBlocked(id,p.link,p.image,p.maskedVariant?.image,...(p.images||[]))).map(({maskedVariant,...p})=>displayPrivateMedia({...p,image:maskedVariant?.image||p.image,visibility:{kind:'private'}},id))});return true;
  }
  if(method==='GET'&&/^publication\/u_[a-f0-9]{40}\/[a-f0-9-]{36}$/.test(path)){
   const [,owner,pid]=path.split('/');const user=await load(owner);const publicItem=postItems(owner,user).find(p=>p.id===pid);const item=publicItem&&!publicItem.maskedStory&&!publicItem.maskedMedia?publicItem:(circlesEnabled()&&identity.provider!=='local'&&identity.provider!=='anonymous'?(await privateItems(owner,baseUrl(id))).find(p=>p.id===pid):undefined)||publicItem;if(!item||!ageAllowed(profileAge(id),item)||urlBlocked(id,item.link,item.externalUrl,item.image,item.embedUrl,...(item.images||[]))){send(res,404,{error:'Post not found'});return true}
   send(res,200,{item:{...item,title:user.posts.find(p=>p.id===pid)?.title||''},profile:user.profile,owner,adHtml:item.restricted?'':publicAdMarkup(owner,pid)});return true
  }
 return false;
}
export async function handlePublicationWrites(req:IncomingMessage,res:ServerResponse,url:URL,path:string,method:string,identity:Identity,mutate:SocialMutate):Promise<boolean>{
 const id=identity.id;
  if(method==='POST'&&path==='posts'){
   const input=await body(req);const type=input.type==='story'?'story':'post';
   const visibility=validateVisibility(id,input.visibility);
   if(visibility.kind!=='public'&&(!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous'||input.adProviderId))throw Error('Private publication media or feature unavailable');
   const text=clean(input.text,5000),title=clean(input.title,200);
   let images:string[]|undefined;
   let maskedImages:Post['maskedImages'];
   if(input.photoMasks!==undefined){
    if(type!=='post'||visibility.kind!=='public'||!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous'||input.mediaKind!=='image'||input.storyDesign!==undefined)throw Error('Face masks require a public photo post');
    const raw=input.images===undefined?[input.image]:input.images;
    if(!Array.isArray(raw))throw Error('Invalid photo gallery');
    const masks=validatePhotoMasks(input.photoMasks,raw.length);
    const byIndex=new Map(masks.map(m=>[m.index,m.mask]));
    // Validate the entire input before producing any public derivative.
    const sources=raw.map((v,index)=>validateGallery([v],id,publicBase().origin,byIndex.has(index))[0]);
    for(const {mask} of masks)validateVisibility(id,{kind:'circles',circleIds:[mask.circleId]});
    maskedImages=[];
    for(const {index,mask} of masks){
     const result=await prepareMaskedPhoto(id,sources[index],mask);
     sources[index]=result.publicImage;
     maskedImages.push({index,circleId:mask.circleId,image:result.privateImage});
    }
    images=sources;
   }else images=input.images===undefined?undefined:validateGallery(input.images,id,publicBase().origin,visibility.kind!=='public');
   let storyDesign=input.storyDesign===undefined?undefined:validateStoryDesign(input.storyDesign);
   if(type==='story'&&images&&images.length>1)throw Error('A story supports one image or video');
   if(type==='post'&&storyDesign)throw Error('Invalid story design for post');
   if(type==='story'&&input.mediaKind==='file')throw Error('Invalid story attachment');
   if(images&&input.mediaKind&&input.mediaKind!=='image')throw Error('Invalid gallery media type');
   let image=images?.[0]||validMedia(input.image);
   let maskedVariant:Post['maskedVariant'];
   if(storyDesign?.faceMask){
    if(type!=='story'||visibility.kind!=='public'||!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous'||!image||images||input.mediaKind!=='image'||storyDesign.duration!==undefined)throw Error('Face masks require a public photo story');
    const {circleId}=storyDesign.faceMask;
    validateVisibility(id,{kind:'circles',circleIds:[circleId]});
    const result=await prepareMaskedStory(id,image,storyDesign);
    image=result.publicImage;
    maskedVariant={circleId,image:result.privateImage};
    // The full 9:16 photo is now flattened; no mask geometry or private URL enters the public design.
    const {faceMask,imageTransform,...cleanDesign}=storyDesign;storyDesign=cleanDesign;
   }
   for(const value of [image,...(images||[])])if(value){const u=new URL(value);if(visibility.kind!=='public'&&!isPrivateMediaUrl(value,id)||visibility.kind==='public'&&u.pathname.startsWith('/social/private-media/'))throw Error('Invalid media visibility');if(u.origin===publicBase().origin&&u.pathname.startsWith('/social/media/')&&!u.pathname.startsWith('/social/media/'+id.slice(2)+'/'))throw Error('Invalid media owner')}
   if(!text&&!title&&!image&&!validMedia(input.link)&&!storyDesign?.layers.length)throw Error('Post cannot be empty');
   if(input.adv!==undefined&&typeof input.adv!=='boolean')throw Error('Invalid ADV flag');
   if(input.aiGenerated!==undefined&&typeof input.aiGenerated!=='boolean')throw Error('Invalid AI Generated flag');
   if(input.adProviderId!==undefined&&input.adProviderId!==null&&typeof input.adProviderId!=='string')throw Error('Invalid advertising provider');
   const adProviderId=clean(input.adProviderId,36)||undefined;
   if(input.ageRating!==undefined&&input.ageRating!==null&&![13,16,18].includes(input.ageRating))throw Error('Invalid age rating');
   const post:Post={...(maskedImages?{maskedImages}:{}),...(maskedVariant?{maskedVariant}:{}),...(visibility.kind==='public'?{}:{visibility}),ageRating:input.ageRating??undefined,aiGenerated:input.aiGenerated===true,adProviderId,adv:input.adv===true||!!adProviderId,id:randomUUID(),type,title,text,image,link:validMedia(input.link),mediaKind:input.mediaKind==='video'?'video':input.mediaKind==='file'?'file':'image',images,storyDesign,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
   post.expiresAt=storyExpiresAt(post);
   await mutate(id,identity,user=>{validateVisibility(id,visibility);if(maskedImages)for(const m of maskedImages)validateVisibility(id,{kind:'circles',circleIds:[m.circleId]});if(maskedVariant)validateVisibility(id,{kind:'circles',circleIds:[maskedVariant.circleId]});if(adProviderId&&!user.adProviders?.some(p=>p.id===adProviderId))throw Error('Invalid advertising provider');if(DEMO&&user.posts.length>=DEMO_MAX_POSTS)throw Error('Too many demo posts and stories');const activeStories=user.posts.filter(p=>p.type==='story'&&!storyExpired(p)).length;if(type==='story'&&activeStories>=500)throw Error('Too many active stories');user.posts.unshift(post);let count=0;user.posts=user.posts.filter(p=>p.type==='story'||++count<=500);});
   send(res,201,{post});return true;
  }
  if(method==='PUT'&&/^posts\/[a-f0-9-]{36}$/.test(path)){
   const pid=path.slice(6),input=await body(req);
   const post=await mutate(id,identity,async user=>{
    const current=user.posts.find(p=>p.id===pid);
    if(!current||storyExpired(current))throw Error('Post not found');
    const next=applyPublicationEdit({...current},input);
    if(input.visibility!==undefined){
     if(!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous')throw Error('Private publication media or feature unavailable');
     if(hasMaskedMedia(current))throw Error(current.type==='story'?'Masked stories must remain public':'Masked publications must remain public');
     const visibility=validateVisibility(id,input.visibility);
     const restricted=visibility.kind!=='public';
     if(isPublic(current)===restricted)Object.assign(next,await rehomePublicationMedia(id,current,restricted));
     validateVisibility(id,visibility);
     next.visibility=restricted?visibility:undefined;
     if(restricted)next.adProviderId=undefined;
     next.updatedAt=next.editedAt=new Date().toISOString();
    }
    return Object.assign(current,next);
   });
   send(res,200,{post});return true;
  }
  if(method==='PUT'&&/^posts\/[a-f0-9-]{36}\/visibility$/.test(path)){
   if(!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous')throw Error('Private publication media or feature unavailable');
   const input=await body(req);
   if(input.visibility===undefined)throw Error('Invalid visibility');
   const pid=path.split('/')[1];
   const post=await mutate(id,identity,async user=>{
    const current=user.posts.find(p=>p.id===pid);
    if(!current||storyExpired(current))throw Error('Post not found');
    if(hasMaskedMedia(current))throw Error(current.type==='story'?'Masked stories must remain public':'Masked publications must remain public');
    const visibility=validateVisibility(id,input.visibility);
    const restricted=visibility.kind!=='public';
    if(isPublic(current)===restricted)Object.assign(current,await rehomePublicationMedia(id,current,restricted));
    // Revalidate after the asynchronous file preparation, before committing.
    validateVisibility(id,visibility);
    current.visibility=restricted?visibility:undefined;
    if(restricted)current.adProviderId=undefined;
    current.updatedAt=new Date().toISOString();
    return current;
   });
   send(res,200,{post});return true;
  }
  if(method==='DELETE'&&path.startsWith('posts/')){
   const pid=path.slice(6);if(deleteArchivedStory(id,pid)){deletePostInteractions(baseUrl(id)+'post/'+pid);send(res,200,{ok:true});return true}await mutate(id,identity,user=>{if(!user.posts.some(p=>p.id===pid))throw Error('Post not found');user.posts=user.posts.filter(p=>p.id!==pid)});
   deletePostInteractions(baseUrl(id)+'post/'+pid);
   send(res,200,{ok:true});return true;
  }
  if(method==='POST'&&path==='preview'){
   const input=await body(req);
   const target=clean(input.url,2048);
   if(urlBlocked(id,target))throw Error('URL blocked by blacklist');
   const ref=publicationReference(target);
   // A chat link from a family member must not bypass a minor's content policy.
   if(input.chat===true&&profileAge(id)<18&&ref?.origin!==origin()){send(res,404,{error:'Preview unavailable'});return true}
   const preview=ref?.origin===origin()?await publicationPreview(target):await linkPreview(target);
   if(ref&&!preview.quote||preview.quote&&!ageAllowed(profileAge(id),preview.quote)||urlBlocked(id,preview.quote?.authorUrl,preview.image)){send(res,404,{error:'Preview unavailable'});return true}
   send(res,200,{...preview,quote:preview.quote?{...preview.quote,avatar:urlBlocked(id,preview.quote.avatar)?'':preview.quote.avatar}:undefined});return true;
  }
 return false;
}
