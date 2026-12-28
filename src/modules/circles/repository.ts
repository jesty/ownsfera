import {storyExpired} from '../../shared/publication-placement.js';
import {randomUUID} from 'node:crypto';
import {database,transaction,storageReady} from '../../sqlite-store.js';
import {profileId} from '../../profile-federation.js';
import {baseUrl,publicBase} from '../feed/public-urls.js';
import {followersOf} from '../profiles/stats.js';
import {hasMaskedMedia,maskedProjection} from '../publications/masked-variants.js';
import type {Post} from '../feed/types.js';

export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
import type {Circle,Visibility} from '../../shared/circles.js';
export type {Circle,Visibility} from '../../shared/circles.js';
export function isPublic(post:Post){return post.visibility===undefined||post.visibility?.kind==='public'}
export function canonicalMember(value:unknown){
 if(typeof value!=='string'||value.length>512)throw Error('Invalid member');
 const url=new URL(value);
 if(url.protocol!=='https:'&&url.origin!==publicBase().origin)throw Error('Invalid member origin');
 profileId(value,url.origin);
 if(value!==url.href||url.port&&url.origin!==publicBase().origin)throw Error('Invalid member URL');
 return value;
}
export function circles(owner:string):Circle[]{
 if(!storageReady())return [];
 const db=database();
 return db.prepare('SELECT id,owner,name FROM trusted_circles WHERE owner=? ORDER BY created,id').all(owner).map(r=>({
  id:String(r.id),owner:String(r.owner),name:String(r.name),
  members:db.prepare('SELECT member FROM trusted_circle_members WHERE circle=? ORDER BY member').all(r.id).map(m=>String(m.member))
 }));
}
function markStale(owner:string){database().prepare('UPDATE private_feed_versions SET ready=0 WHERE owner=?').run(owner)}
export function createCircle(owner:string,name:unknown){
 const title=typeof name==='string'?name.trim():'';
 if(!title||title.length>80)throw Error('Invalid circle name');
 return transaction(()=>{
  if(circles(owner).length>=3)throw Error('Too many circles (maximum 3)');
  const id=randomUUID();
  database().prepare('INSERT INTO trusted_circles VALUES(?,?,?,?)').run(id,owner,title,Date.now());
  markStale(owner);
  return id;
 });
}
export function changeCircle(owner:string,id:string,name:unknown,members:unknown){
 const title=typeof name==='string'?name.trim():'';
 if(!title||title.length>80||!Array.isArray(members)||members.length>500)throw Error('Invalid circle');
 const unique=[...new Set(members.map(canonicalMember))];
 transaction(()=>{
  const db=database();
  if(!db.prepare('SELECT 1 FROM trusted_circles WHERE owner=? AND id=?').get(owner,id))throw Error('Circle not found');
  const previous=new Set(db.prepare('SELECT member FROM trusted_circle_members WHERE circle=?').all(id).map(row=>String(row.member)));
  const followers=followersOf(owner);
  for(const member of unique){
   if(previous.has(member))continue; // Preserve existing grants until explicitly removed.
   const url=new URL(member);
   if(url.origin!==publicBase().origin||!followers?.has(profileId(member,url.origin)))throw Error('Only followers can be added to circles');
  }
  db.prepare('UPDATE trusted_circles SET name=? WHERE owner=? AND id=?').run(title,owner,id);
  db.prepare('DELETE FROM trusted_circle_members WHERE circle=?').run(id);
  const put=db.prepare('INSERT INTO trusted_circle_members VALUES(?,?)');
  for(const member of unique)put.run(id,member);
  markStale(owner);
 });
}
export function deleteCircle(owner:string,id:string){
 return transaction(()=>{const deleted=Number(database().prepare('DELETE FROM trusted_circles WHERE owner=? AND id=?').run(owner,id).changes)>0;if(deleted)markStale(owner);return deleted});
}
export function validateVisibility(owner:string,input:unknown):Visibility{
 if(input===undefined)return {kind:'public'};
 if(!input||typeof input!=='object')throw Error('Invalid visibility');
 const value=input as Visibility;
 if(value.kind==='public'||value.kind==='private')return {kind:value.kind};
 if(value.kind!=='circles'||!Array.isArray(value.circleIds)||!value.circleIds.length||value.circleIds.length>3)throw Error('Invalid circles');
 const ids=[...new Set(value.circleIds)];
 if(ids.some(id=>typeof id!=='string'||!circles(owner).some(c=>c.id===id)))throw Error('Invalid circle ownership');
 return {kind:'circles',circleIds:ids};
}
export function canReadCircle(owner:string,id:string,viewer:string){
 if(!storageReady())return false;
 return !!database().prepare(`SELECT 1 FROM trusted_circles c WHERE c.owner=? AND c.id=? AND
 (?=? OR EXISTS(SELECT 1 FROM trusted_circle_members m WHERE m.circle=c.id AND m.member=?))`).get(owner,id,viewer,baseUrl(owner),viewer);
}
export function canReadPost(owner:string,post:Post,viewer:string|null){
 if(storyExpired(post))return viewer===baseUrl(owner);
 if(isPublic(post))return true;
 if(!viewer)return false;
 if(viewer===baseUrl(owner))return true;
 return post.visibility?.kind==='circles'&&Array.isArray(post.visibility.circleIds)&&post.visibility.circleIds.some(id=>canReadCircle(owner,id,viewer));
}

/** A public masked story has a separate restricted projection, never a public reference to its original. */
export function restrictedVersion(post:Post,allowed?:ReadonlySet<string>):Post|undefined{
 if(storyExpired(post))return undefined;
 if(hasMaskedMedia(post))return maskedProjection(post,allowed);
 return isPublic(post)?undefined:post;
}
export function viewerCircles(owner:string,viewer:string){
 return new Set(circles(owner).filter(c=>viewer===baseUrl(owner)||c.members.includes(viewer)).map(c=>c.id));
}
