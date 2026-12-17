import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {generateAccessKey,normalizeAccessUsername} from './access-key-repository.js';
const TTL=10*60_000;
const LIMIT=64;
const hash=(value:string)=>createHash('sha256').update(value).digest();
type Draft={principalId:string;username:string;digest:Buffer;expires:number};
/** Short-lived, digest-only prepared first-account credentials. */
export function createBootstrapDrafts(){
 const drafts=new Map<string,Draft>();
 return {
  prepare(value:unknown,now=Date.now()){
   const username=normalizeAccessUsername(value);
   if(!username)return null;
   for(const [id,draft] of drafts)if(draft.expires<=now)drafts.delete(id);
   if(drafts.size>=LIMIT)return null;
   const secret=generateAccessKey(),token=randomBytes(32).toString('base64url');
   drafts.set(hash(token).toString('hex'),{principalId:'u_'+randomBytes(20).toString('hex'),username,digest:secret.digest,expires:now+TTL});
   return {username,key:secret.key,token};
  },
  consume(token:unknown,key:unknown,username:unknown,now=Date.now()){
   if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||typeof key!=='string'||key.length!==46)return null;
   const id=hash(token).toString('hex'),draft=drafts.get(id);
   if(!draft)return null;
   if(draft.expires<=now){drafts.delete(id);return null}
   if(normalizeAccessUsername(username)!==draft.username||!timingSafeEqual(hash(key),draft.digest))return null;
   drafts.delete(id);return draft;
  }
 };
}
