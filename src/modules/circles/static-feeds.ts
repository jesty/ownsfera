import {storyExpired,storyExpiresAt} from '../../shared/publication-placement.js';
import {setStoryDeadline,snapshotFresh,snapshotTracked} from '../publications/story-archive.js';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../../multi-store.js';
import {database,storageReady} from '../../sqlite-store.js';
import {atomicText} from '../../infrastructure/atomic-text.js';
import {baseUrl} from '../feed/public-urls.js';
import {displayPrivateMedia} from './media-access.js';
import {renderPublicationPage} from '../publications/render.js';
import {ageAllowed} from '../../age-rating.js';
import {profileAge,urlBlocked} from '../../family-store.js';
import {hasMaskedMedia} from '../publications/masked-variants.js';
import type {Item,Post,SocialUser} from '../feed/types.js';
import {circles,canReadCircle,canReadPost,isPublic,restrictedVersion,uuidPattern,viewerCircles} from './repository.js';

const root=join(ROOT,'social','private');
const validOwner=(owner:string)=>/^u_[a-f0-9]{40}$/.test(owner);
const folder=(owner:string,version:string)=>{
 if(!validOwner(owner)||!uuidPattern.test(version))throw Error('Invalid private snapshot');
 return join(root,owner,version);
};
const membershipKey=(ids:Iterable<string>)=>createHash('sha256').update([...ids].sort().join(',')).digest('hex');
const manifestName=(member:string)=>'manifest-'+createHash('sha256').update(member).digest('hex')+'.json';
function item(owner:string,author:string,p:Post):Item{
 return {restrictedAudience:p.visibility?.kind==='circles'?'circles':'private',expiresAt:storyExpiresAt(p),maskedStory:p.maskedVariant?true:undefined,maskedMedia:hasMaskedMedia(p)?true:undefined,id:p.id,title:p.title||p.text.slice(0,90)||'Update',description:p.text,image:p.image,images:p.images,mediaKind:p.mediaKind,storyDesign:p.storyDesign,externalUrl:p.link||undefined,link:new URL('post/'+p.id,baseUrl(owner)).href,publishedAt:p.createdAt,editedAt:p.editedAt,type:p.type,author,ageRating:p.ageRating,aiGenerated:p.aiGenerated,adv:p.adv,restricted:true};
}
export function invalidatePrivate(owner:string){
 if(!storageReady())return;
 database().prepare('UPDATE private_feed_versions SET ready=0 WHERE owner=?').run(owner);
}
function revision(owner:string){
 if(!storageReady())return undefined;
 return database().prepare('SELECT version,ready FROM private_feed_versions WHERE owner=?').get(owner);
}
/** Only mutation paths may call this function. Readers never repair a snapshot. */
export async function generatePrivateFiles(owner:string,user:SocialUser){
 if(!storageReady())return;
 const groups=circles(owner);
 const posts=user.posts.map(p=>restrictedVersion(p)).filter((p):p is Post=>!!p);
 const prior=revision(owner);
 if(!groups.length&&!posts.length&&!prior)return;
 const version=randomUUID(),dir=folder(owner,version);
 database().prepare('INSERT INTO private_feed_versions VALUES(?,?,0) ON CONFLICT(owner) DO UPDATE SET version=excluded.version,ready=0').run(owner,version);
 const own=posts.map(p=>item(owner,user.profile.nick,p));
 const members=new Map<string,string[]>();
 for(const group of groups){
  for(const member of group.members){const ids=members.get(member)||[];ids.push(group.id);members.set(member,ids)}
 }
 await atomicText(join(dir,'personal.json'),JSON.stringify({version:1,iconVersion:1,permalinkVersion:1,photoMaskVersion:1,revision:version,owner:baseUrl(owner),items:own}));
 // A membership set has one static projection. Every circle feed for that viewer uses the
 // same photo versions, so deduplication never replaces a more authorized gallery with a partial one.
 const sets=new Map<string,string[]>([...members.values(),groups.map(g=>g.id)].map(ids=>[membershipKey(ids),ids]));
 for(const [key,ids] of sets){
  const allowed=new Set(ids);
  const projected=user.posts.map(p=>restrictedVersion(p,allowed)).filter((p):p is Post=>!!p);
  for(const group of groups.filter(g=>allowed.has(g.id))){
   const entries=projected.filter(p=>p.visibility?.kind==='circles'&&p.visibility.circleIds.includes(group.id)).map(p=>item(owner,user.profile.nick,p));
   await atomicText(join(dir,group.id+'-'+key+'.json'),JSON.stringify({version:1,revision:version,owner:baseUrl(owner),items:entries}));
  }
  for(const post of projected){if(!uuidPattern.test(post.id)||post.visibility?.kind!=='circles'||!post.visibility.circleIds.some(id=>allowed.has(id)))continue;
   await atomicText(join(dir,'post-'+post.id+'-'+key+'.html'),renderPublicationPage(owner,user.profile,item(owner,user.profile.nick,post),post.title||''));
  }
 }
 for(const post of posts){if(!uuidPattern.test(post.id))continue;await atomicText(join(dir,'post-'+post.id+'.html'),renderPublicationPage(owner,user.profile,item(owner,user.profile.nick,post),post.title||''));}
 for(const [member,ids] of members)await atomicText(join(dir,manifestName(member)),JSON.stringify({version:1,revision:version,owner:baseUrl(owner),recipient:member,feeds:ids}));
 setStoryDeadline(owner,'private',own);
 database().prepare('UPDATE private_feed_versions SET ready=1 WHERE owner=? AND version=?').run(owner,version);
 for(const old of await readdir(join(root,owner)).catch(()=>[]))if(old!==version&&uuidPattern.test(old))await rm(folder(owner,old),{recursive:true,force:true});
}
export function restrictedPost(owner:string,id:string,includeMasked=false,viewer?:string){
 if(!storageReady()||!validOwner(owner)||!uuidPattern.test(id))return undefined;
 const row=database().prepare('SELECT data FROM publications WHERE owner=? AND id=?').get(owner,id);
 const post=row?JSON.parse(String(row.data)) as Post:undefined;return post?(includeMasked?restrictedVersion(post,viewer&&viewer!==baseUrl(owner)?viewerCircles(owner,viewer):undefined):isPublic(post)?undefined:post):undefined;
}
export function canReadPrivatePost(owner:string,id:string,viewer:string){
 const post=restrictedPost(owner,id,true,viewer);if(!post||!canReadPost(owner,post,viewer))return false;
 const u=new URL(viewer);if(u.origin!==new URL(baseUrl(owner)).origin)return true;
 const actor='u_'+u.pathname.split('/')[3];return ageAllowed(profileAge(actor),post)&&!urlBlocked(actor,post.link,post.image,...(post.images||[]));
}
export async function readPrivateFile(owner:string,kind:string,viewer:string):Promise<Buffer|null>{
 if(!validOwner(owner))return null;
 const postId=kind.startsWith('post-')?kind.slice(5):null;
 const authorized=()=>postId?canReadPrivatePost(owner,postId,viewer):kind==='personal'?viewer===baseUrl(owner):kind==='manifest'?circles(owner).some(c=>c.members.includes(viewer)):uuidPattern.test(kind)&&canReadCircle(owner,kind,viewer);
 if(!authorized())return null;
 const rev=revision(owner);if(!rev||!rev.ready||!snapshotFresh(owner,'private'))return null;
 const key=membershipKey(viewerCircles(owner,viewer));
 const name=kind==='manifest'?manifestName(viewer):kind+(kind==='personal'||postId&&viewer===baseUrl(owner)?'':'-'+key)+(postId?'.html':'.json');
 const bytes=await readFile(join(folder(owner,String(rev.version)),name)).catch(()=>null);
 // Reject stale bytes if a write or membership change raced the disk read.
 const after=revision(owner);
 return after?.ready&&after.version===rev.version&&snapshotFresh(owner,'private')&&authorized()&&key===membershipKey(viewerCircles(owner,viewer))?bytes:null;
}
export async function privateItems(owner:string,viewer:string):Promise<Item[]>{
 const before=revision(owner);if(!before?.ready)return [];
 const kinds=viewer===baseUrl(owner)?['personal']:circles(owner).filter(c=>c.members.includes(viewer)).map(c=>c.id);
 const map=new Map<string,Item>();
 for(const kind of kinds){
  const bytes=await readPrivateFile(owner,kind,viewer);
  if(bytes)for(const value of (JSON.parse(bytes.toString()) as {items:Item[]}).items)map.set(value.id,value);
 }
 const after=revision(owner);if(!after?.ready||after.version!==before.version)return [];
 const actor=new URL(viewer).origin===new URL(baseUrl(owner)).origin?'u_'+new URL(viewer).pathname.split('/')[3]:null;
 return [...map.values()].filter(i=>!storyExpired(i)).map(item=>actor?displayPrivateMedia(item,actor):item).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}

export async function recoverPrivateSnapshot(owner:string,user:SocialUser){
 const rev=revision(owner);
 if(rev){const personal=await readFile(join(folder(owner,String(rev.version)),'personal.json'),'utf8').then(s=>JSON.parse(s)).catch(()=>null);if(!snapshotTracked(owner,'private')||!snapshotFresh(owner,'private')||!rev.ready||personal?.revision!==rev.version||personal?.iconVersion!==1||personal?.permalinkVersion!==1||personal?.photoMaskVersion!==1)await generatePrivateFiles(owner,user)}
 else if(circles(owner).length||user.posts.some(p=>restrictedVersion(p)))await generatePrivateFiles(owner,user);
}
