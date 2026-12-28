import {archiveExpired,finishStoryRegeneration} from '../publications/story-archive.js';
import {storyExpired} from '../../shared/publication-placement.js';
import {generatePrivateFiles,invalidatePrivate} from '../circles/static-feeds.js';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ROOT} from '../../multi-store.js';
import {DEMO,demoActive,requireDemoActive} from '../../demo.js';
import {storageReady,readSocial,writeSocial,transaction} from '../../sqlite-store.js';
import {defaultAlgorithm,normalizeAlgorithm} from '../../shared/feed-algorithm.js';
import type {Identity} from '../../auth.js';
import type {SocialUser} from '../feed/types.js';
import {invalidatePublicAggregates} from '../publications/public-invalidation.js';
import {isPublic} from '../circles/repository.js';
import {generatePublicFiles} from '../publications/render.js';

const USERS=join(ROOT,'social','users');
const validId=(id:string)=>/^u_[a-f0-9]{40}$/.test(id);
const queues=new Map<string,Promise<void>>();
export function blank(identity?:Identity):SocialUser{return {version:1,profile:{nick:identity?.name||'ownsfera user',bio:'',link:'',displayName:identity?.name||'ownsfera user'},posts:[],sources:[],seen:[],read:[],algorithm:defaultAlgorithm()}}
export const userPath=(id:string)=>{if(!validId(id))throw Error('Invalid user');return join(USERS,id+'.json')};
export async function load(id:string,identity?:Identity):Promise<SocialUser>{
 if(DEMO&&!demoActive(id))return blank();
 try{const parsed=storageReady()?(readSocial<SocialUser>(id)||blank(identity)):JSON.parse(await readFile(userPath(id),'utf8'));return { ...blank(identity),...parsed,algorithm:normalizeAlgorithm(parsed.algorithm),read:Array.isArray(parsed.read)?parsed.read.filter((x:unknown)=>typeof x==='string').slice(-5000):[] }}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return blank(identity);throw error}
}
export async function save(id:string,record:SocialUser,regeneratePublic=true,previous?:SocialUser){
 requireDemoActive(id);
 if(regeneratePublic&&record.posts.some(p=>storyExpired(p)))await invalidatePublicAggregates(id);
 if(regeneratePublic&&previous){
  const wasPublic=new Set(previous.posts.filter(isPublic).map(p=>p.id));
  if(record.posts.some(p=>!isPublic(p)&&wasPublic.has(p.id)))await invalidatePublicAggregates(id);
 }
 if(storageReady())transaction(()=>{if(regeneratePublic){invalidatePrivate(id);record.posts=archiveExpired(id,record.posts)}writeSocial(id,record)});else{const target=userPath(id);await mkdir(dirname(target),{recursive:true,mode:0o700});
 const tmp=target+'.'+randomUUID()+'.tmp';
 await writeFile(tmp,JSON.stringify(record),{mode:0o600});await rename(tmp,target);}
 if(regeneratePublic){await generatePublicFiles(id,record,previous);await generatePrivateFiles(id,record);if(storageReady())finishStoryRegeneration(id)}
}
export async function mutateSocial<T>(id:string,identity:Identity,fn:(x:SocialUser)=>Promise<T>|T,regeneratePublic:boolean,afterSave:(id:string,user:SocialUser)=>void):Promise<T>{
 const prior=queues.get(id)||Promise.resolve();
 let release:()=>void=()=>{};
 const next=new Promise<void>(resolve=>{release=resolve});
 const queued=prior.catch(()=>{}).then(()=>next);
 queues.set(id,queued);
 await prior.catch(()=>{});
 try{
  const user=await load(id,identity);const previous=regeneratePublic?structuredClone(user):undefined;const result=await fn(user);await save(id,user,regeneratePublic,previous);afterSave(id,user);return result;
 }finally{release();if(queues.get(id)===queued)queues.delete(id)}
}
export async function waitForSocialMutation(id:string){await queues.get(id)?.catch(()=>{})}
