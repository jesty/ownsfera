import {database,storageReady} from '../../sqlite-store.js';
import {STORY_LIFETIME,storyExpired,storyExpiry,storyExpiresAt} from '../../shared/publication-placement.js';
import type {Post} from '../feed/types.js';

export function archiveExpired(owner:string,posts:Post[],now=Date.now()){
 const db=database(),expired=posts.filter(p=>storyExpired(p,now));
 if(!expired.length)return posts;
 const put=db.prepare('INSERT OR IGNORE INTO archived_stories VALUES(?,?,?,?)');
 const media=db.prepare('INSERT OR IGNORE INTO archived_story_media VALUES(?,?,?)');
 for(const p of expired){put.run(owner,p.id,p.createdAt,JSON.stringify({...p,expiresAt:storyExpiresAt(p),archivedAt:new Date(storyExpiry(p)).toISOString()}));for(const url of new Set([p.image,...(p.images||[]),p.maskedVariant?.image]))if(url)media.run(owner,p.id,url)}
 db.prepare('INSERT OR IGNORE INTO story_regeneration VALUES(?)').run(owner);
 return posts.filter(p=>!storyExpired(p,now));
}
export function dueStoryOwners(now=Date.now()){
 const db=database(),jobs=db.prepare('SELECT owner FROM story_regeneration LIMIT 100').all();
 const due=db.prepare("SELECT owner FROM publications WHERE kind='story' AND created<=? ORDER BY created LIMIT 200").all(new Date(now-STORY_LIFETIME).toISOString());
 return [...new Set([...jobs,...due].map(r=>String(r.owner)))];
}
export function finishStoryRegeneration(owner:string){database().prepare('DELETE FROM story_regeneration WHERE owner=?').run(owner)}
export function archivePage(owner:string,cursor:string|null,limit=30){
 let rows;const db=database();
 if(cursor){
  let key:unknown;try{key=JSON.parse(Buffer.from(cursor,'base64url').toString())}catch{throw Error('Invalid archive cursor')}
  if(!Array.isArray(key)||key.length!==2||typeof key[0]!=='string'||typeof key[1]!=='string')throw Error('Invalid archive cursor');
  rows=db.prepare('SELECT data,created,id FROM archived_stories WHERE owner=? AND (created,id)<(?,?) ORDER BY created DESC,id DESC LIMIT ?').all(owner,key[0],key[1],limit+1);
 }else rows=db.prepare('SELECT data,created,id FROM archived_stories WHERE owner=? ORDER BY created DESC,id DESC LIMIT ?').all(owner,limit+1);
 const page=rows.slice(0,limit),last=page.at(-1);
 return {posts:page.map(r=>JSON.parse(String(r.data)) as Post),next:rows.length>limit&&last?Buffer.from(JSON.stringify([last.created,last.id])).toString('base64url'):null};
}
export function deleteArchivedStory(owner:string,id:string){return storageReady()&&Number(database().prepare('DELETE FROM archived_stories WHERE owner=? AND id=?').run(owner,id).changes)>0}
export function expiredPublication(owner:string,id:string){
 if(!storageReady())return false;
 if(database().prepare('SELECT 1 FROM archived_stories WHERE owner=? AND id=?').get(owner,id))return true;
 const row=database().prepare("SELECT data FROM publications WHERE owner=? AND id=? AND kind='story'").get(owner,id);
 return !!row&&storyExpired(JSON.parse(String(row.data)));
}
export function archivedMediaReferenced(owner:string,url:string){
 if(!storageReady())return false;
 if(database().prepare('SELECT 1 FROM archived_story_media WHERE owner=? AND url=?').get(owner,url))return true;
 for(const row of database().prepare("SELECT data FROM publications WHERE owner=? AND kind='story'").iterate(owner)){
  const p=JSON.parse(String(row.data)) as Post;
  if((p.archivedAt||storyExpired(p))&&(p.image===url||p.images?.includes(url)||p.maskedVariant?.image===url))return true;
 }
 return false;
}
export function setStoryDeadline(owner:string,kind:'public'|'private',items:{type?:'post'|'story';publishedAt?:string;createdAt?:string;expiresAt?:string}[]){
 if(!storageReady())return;
 const expiry=items.reduce((min,p)=>Math.min(min,storyExpiry(p)),Infinity);
 database().prepare('INSERT INTO story_snapshot_deadlines VALUES(?,?,?) ON CONFLICT(owner,kind) DO UPDATE SET deadline=excluded.deadline').run(owner,kind,Number.isFinite(expiry)?expiry:null);
}
export function snapshotDeadline(owner:string,kind:'public'|'private'){
 if(!storageReady())return null;
 const row=database().prepare('SELECT deadline FROM story_snapshot_deadlines WHERE owner=? AND kind=?').get(owner,kind);
 return row?.deadline==null?null:Number(row.deadline);
}
export function snapshotFresh(owner:string,kind:'public'|'private'){const deadline=snapshotDeadline(owner,kind);return deadline===null||deadline>Date.now()}
export function snapshotTracked(owner:string,kind:'public'|'private'){return !storageReady()||!!database().prepare('SELECT 1 FROM story_snapshot_deadlines WHERE owner=? AND kind=?').get(owner,kind)}
