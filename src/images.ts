import {imageQuality} from './image-quality.js';
import {safeHttp} from './safe-http.js';
import {boundedInt,imageGate} from './performance.js';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, rename, rm, readdir, stat, unlink} from 'node:fs/promises';
import sharp from 'sharp';
import {join} from 'node:path';
import type {APIRequestContext} from 'playwright';
import {ROOT} from './multi-store.js';
export const IMAGE_DIR = join(ROOT, 'shared', 'images');
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
// Default dimensions are suitable for full-screen stories; storage remains bounded.
export const THUMBNAIL_WIDTH = 1080;
export const THUMBNAIL_HEIGHT = 1440;
// Decimal GB/MB match Railway's quoted volume sizes: leave ~500 MB headroom on a 4.5 GB volume.
export const IMAGE_CACHE_LIMIT_BYTES = boundedInt('IMAGE_CACHE_MB',150,10,4000)*1_000_000;
export const IMAGE_CACHE_CLEANUP_BYTES = Math.min(20_000_000,Math.floor(IMAGE_CACHE_LIMIT_BYTES/10));
const IMAGE_FILE_NAME = /^[a-f0-9]{64}$/;
type CachedImage={name:string;size:number;mtimeMs:number};
let cachedImages:Map<string,CachedImage>|null=null;
let cachedBytes=0;
export const imageCacheStats=()=>({bytes:cachedBytes,entries:cachedImages?.size||0,limit:IMAGE_CACHE_LIMIT_BYTES});
let cacheQueue:Promise<void>=Promise.resolve();
export function imageKey(url: string): string {return createHash('sha256').update(url).digest('hex');}
function allowed(url: string): boolean {
 try {const u=new URL(url); return u.protocol==='https:' && (u.hostname==='vinted.net' || u.hostname.endsWith('.vinted.net') || u.hostname==='vinted.com' || u.hostname.endsWith('.vinted.com'));} catch {return false;}
}
function imageBuffer(body:Buffer, mime:string) {
 return body.length>0 && body.length<=MAX_IMAGE_BYTES && /^image\/(jpeg|png|webp|avif|gif)(?:;|$)/i.test(mime) && (body[0]===0xff || body[0]===0x89 || body.toString('ascii',0,4)==='RIFF' || body.toString('ascii',4,12).startsWith('ftypavif') || body.toString('ascii',0,3)==='GIF');
}
/** Convert untrusted downloaded images into small static thumbnails before saving to disk. */
export async function makeThumbnail(input: Buffer, settings=imageQuality()): Promise<Buffer> {
 return imageGate.run(()=>sharp(input,{limitInputPixels:40_000_000,animated:false})
  .rotate()
  .resize(settings.listingWidth,settings.listingHeight,{fit:'inside',withoutEnlargement:true})
  .webp({quality:settings.listingQuality,effort:4})
  .toBuffer());
}
/**
 * FIFO photo cache: evict oldest stored thumbnails first, never listing/user JSON.
 * mtime is insertion order: reading cached images does not update it.
 * The initial disk inventory runs once, then sizes are tracked in memory.
 */
async function inventoryCachedImages(){
 if(cachedImages)return;
 const items=new Map<string,CachedImage>();
 let names:string[];
 try{names=await readdir(IMAGE_DIR)}catch(err){if((err as NodeJS.ErrnoException).code==='ENOENT')names=[];else throw err}
 let total=0;
 for(const name of names){
  if(!IMAGE_FILE_NAME.test(name))continue;
  try{
   const info=await stat(join(IMAGE_DIR,name));
   if(!info.isFile())continue;
   items.set(name,{name,size:info.size,mtimeMs:info.mtimeMs});
   total+=info.size;
  }catch(err){if((err as NodeJS.ErrnoException).code!=='ENOENT')throw err}
 }
 cachedImages=items;
 cachedBytes=total;
}
async function cleanupCachedImages(){
 if(cachedBytes<IMAGE_CACHE_LIMIT_BYTES||!cachedImages)return;
 const ordered=[...cachedImages.values()].sort((a,b)=>a.mtimeMs-b.mtimeMs||a.name.localeCompare(b.name));
 let offset=0;
 // An existing cache may already exceed the threshold by more than 100 MB.
 // Repeated FIFO batches bring it back below 4 GB without touching other data.
 while(cachedBytes>=IMAGE_CACHE_LIMIT_BYTES&&offset<ordered.length){
  let removed=0;
  while(removed<IMAGE_CACHE_CLEANUP_BYTES&&offset<ordered.length){
   const file=ordered[offset++];
   try{await unlink(join(IMAGE_DIR,file.name))}
   catch(err){if((err as NodeJS.ErrnoException).code!=='ENOENT')throw err}
   cachedImages.delete(file.name);
   cachedBytes-=file.size;
   removed+=file.size;
  }
  console.info(`Image cache FIFO cleanup: removed ${(removed/1_000_000).toFixed(1)} MB; ${(cachedBytes/1_000_000_000).toFixed(2)} GB remaining`);
 }
}
function queueCacheTask(task:()=>Promise<void>):Promise<void>{
 const run=cacheQueue.catch(()=>{}).then(task);
 cacheQueue=run;
 return run;
}
/** Called at server boot: clean up photos if the existing cache is already full. */
export function enforceImageCacheLimit():Promise<void>{
 return queueCacheTask(async()=>{await inventoryCachedImages();await cleanupCachedImages()});
}
async function saveThumbnail(path:string,input:Buffer,settings=imageQuality()): Promise<boolean>{
 let thumbnail:Buffer;
 try{thumbnail=await makeThumbnail(input,settings)}catch(e){console.warn('Skipping unreadable listing image:',e);return false}
 // A queued write serializes initial inventory, insertion and FIFO eviction.
 try{
  await queueCacheTask(async()=>{
   await inventoryCachedImages();
   await mkdir(IMAGE_DIR,{recursive:true,mode:0o700});
   const tmp=`${path}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
   try{
    await writeFile(tmp,thumbnail,{mode:0o600,flag:'wx'});
    await rename(tmp,path);
   }finally{await rm(tmp,{force:true}).catch(()=>{})}
   const name=path.slice(path.lastIndexOf('/')+1);
   const previous=cachedImages!.get(name);
   if(previous)cachedBytes-=previous.size;
   // mtime is set on insertion, even when replacing an older cached image.
   const info=await stat(path);
   cachedImages!.set(name,{name,size:info.size,mtimeMs:info.mtimeMs});
   cachedBytes+=info.size;
   await cleanupCachedImages();
  });
  return true;
 }catch(err){console.warn('Unable to store listing thumbnail:',err);return false}
}
export function listingImagePath(url:string,settings=imageQuality()):string{return '/api/images/'+imageKey(url+'|'+settings.listingWidth+'x'+settings.listingHeight+'@'+settings.listingQuality)}
export async function cacheImage(url?: string, _request?:APIRequestContext): Promise<string | undefined> {
 if (!url || !allowed(url)) return undefined;
 const settings=imageQuality();
 const key=listingImagePath(url,settings).split('/').at(-1)!, path=join(IMAGE_DIR,key);
 try {await readFile(path); return `/api/images/${key}`;} catch {}
 let body:Buffer|undefined;
 try{const response=await safeHttp(url,{maxBytes:MAX_IMAGE_BYTES,allow:u=>allowed(u.href),headers:{'User-Agent':'Mozilla/5.0','Referer':'https://www.vinted.it/','Accept':'image/avif,image/webp,image/*;q=0.8'}});if(imageBuffer(response.body,response.contentType))body=response.body}catch{}
 if(!body)return undefined;
 if(!await saveThumbnail(path,body,settings))return undefined;
 return `/api/images/${key}`;
}
export async function readCachedImage(key:string):Promise<Buffer|null> {
 if(!/^[a-f0-9]{64}$/.test(key)) return null;
 try{return await readFile(join(IMAGE_DIR,key));}catch{return null;}
}
export function cachedImageMime(data:Buffer):string {
 if(data[0]===0x89)return 'image/png';
 if(data.toString('ascii',0,4)==='RIFF')return 'image/webp';
 if(data.toString('ascii',4,12).startsWith('ftypavif'))return 'image/avif';
 if(data.toString('ascii',0,3)==='GIF')return 'image/gif';
 return 'image/jpeg';
}

/** PNG fallback captured from the rendered listing image inside Chromium. */
export async function cacheScreenshotImage(id: string, buffer: Buffer): Promise<string | undefined> {
 if (!/^\d{1,24}$/.test(id) || !imageBuffer(buffer, 'image/png')) return undefined;
 const key = createHash('sha256').update('screenshot:'+id).digest('hex');
 if(!await saveThumbnail(join(IMAGE_DIR,key),buffer))return undefined;
 return `/api/images/${key}`;
}
