import {getRecord,putRecord,recordIds,storageReady} from './sqlite-store.js';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {DATA_DIR} from './store.js';
import type {Item,Watch,ScanSettings} from './model.js';
import {DEFAULT_SETTINGS,MAX_LATEST,MAX_SEEN} from './model.js';
import {canonicalSearchUrl,queryLabel} from './urls.js';
import {compareByPublication} from './publication.js';
// WATCH_DATA_DIR overrides the provider's mounted persistent storage.
export const ROOT=process.env.WATCH_DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||DATA_DIR;
export const SHARED_DIR=join(ROOT,'shared');
const USERS_DIR=join(ROOT,'users');
export type Shared={version:2;watches:Watch[];settings:ScanSettings};
export type Subscription={id:string;url:string;name:string};
export type UserData={version:2;subscriptions:Subscription[];paused?:boolean;};
const validId=(id:string)=>/^u_[a-f0-9]{40}$/.test(id);
export function userFolder(id:string){if(!validId(id))throw Error('Invalid user identifier');return join(USERS_DIR,id)}
async function readOr<T>(path:string,def:T):Promise<T>{try{return JSON.parse(await readFile(path,'utf8')) as T}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return def;throw e}}
async function atomic(path:string,value:unknown){await mkdir(dirname(path),{recursive:true,mode:0o700});const tmp=`${path}.${process.pid}.tmp`;await writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600});await rename(tmp,path)}
export async function loadShared():Promise<Shared>{
 const data=storageReady()?(getRecord<Shared>('shared','searches')||{version:2,watches:[],settings:DEFAULT_SETTINGS} as Shared):await readOr(join(SHARED_DIR,'searches.json'),{version:2,watches:[],settings:DEFAULT_SETTINGS} as Shared);
 const grouped=new Map<string,Watch>();
 for(const watch of data.watches){
  const key=canonicalSearchUrl(watch.url);
  const existing=grouped.get(key);
  if(!existing){grouped.set(key,{...watch,url:key,name:queryLabel(key)});continue}
  // Merge cache from equivalent previously-saved URLs instead of losing announcements.
  const items=new Map(existing.latest.map(i=>[i.id,i]));
  for(const item of watch.latest){
   const prior=items.get(item.id);
   if(!prior){items.set(item.id,item);continue}
   // Preserve the earliest discovery timestamp and any successfully cached photo.
   items.set(item.id,{...prior,...item,firstSeen:prior.firstSeen<item.firstSeen?prior.firstSeen:item.firstSeen,
    scanId:prior.firstSeen<=item.firstSeen?prior.scanId:item.scanId,
    imageUrl:item.imageUrl||prior.imageUrl,imagePath:item.imagePath||prior.imagePath,
    price:item.price||prior.price,title:item.title||prior.title,
    publishedAt:item.publishedAt||prior.publishedAt,publicationPrecision:item.publicationPrecision||prior.publicationPrecision,
    publicationCheckedAt:item.publicationCheckedAt||prior.publicationCheckedAt});
  }
  existing.latest=[...items.values()].sort(compareByPublication).slice(0,MAX_LATEST);
  existing.seenIds=[...new Set([...existing.seenIds,...watch.seenIds])].slice(-MAX_SEEN);
  existing.initialized=existing.initialized||watch.initialized;
  if((watch.lastChecked||'')>(existing.lastChecked||''))existing.lastChecked=watch.lastChecked;
 }
 data.watches=[...grouped.values()];return data;
}
export async function saveShared(data:Shared){if(storageReady())putRecord('shared','searches',data);else await atomic(join(SHARED_DIR,'searches.json'),data)}
export async function loadUser(id:string):Promise<UserData>{return storageReady()?(getRecord<UserData>('watch-user',id)||{version:2,subscriptions:[],paused:false}):readOr(join(userFolder(id),'state.json'),{version:2,subscriptions:[],paused:false})}
export async function saveUser(id:string,data:UserData){if(storageReady())putRecord('watch-user',id,data);else await atomic(join(userFolder(id),'state.json'),data)}
export async function listUserIds(){if(storageReady())return recordIds('watch-user');const {readdir}=await import('node:fs/promises');try{return (await readdir(USERS_DIR)).filter(validId)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e}}
export function userWatches(user:UserData,shared:Shared):Watch[]{return user.subscriptions.map(sub=>{const sharedWatch=shared.watches.find(w=>w.url===canonicalSearchUrl(sub.url));return sharedWatch?{...sharedWatch,id:sub.id,name:sub.name,url:sub.url}:{id:sub.id,name:sub.name,url:sub.url,latest:[],seenIds:[],initialized:false}})}
export function entriesFor(user:UserData,shared:Shared,ids:Set<string>|null){const seen=new Map<string,{item:Item;watchId:string;watchName:string}>();for(const watch of userWatches(user,shared)){if(ids&&!ids.has(watch.id))continue;for(const item of watch.latest){const prev=seen.get(item.id);if(!prev||compareByPublication(item,prev.item)<0)seen.set(item.id,{item,watchId:watch.id,watchName:watch.name})}}return [...seen.values()].sort((a,b)=>compareByPublication(a.item,b.item))}
