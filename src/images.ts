import {boundedInt} from './performance.js';
import {readFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from './multi-store.js';

export const IMAGE_DIR=join(ROOT,'shared','images');
const IMAGE_FILE_NAME=/^[a-f0-9]{64}$/;
// Keep the old health-report limit field for compatibility. Historical images are
// read-only: the retired marketplace collector neither downloads nor evicts them.
const legacyLimit=boundedInt('IMAGE_CACHE_MB',150,10,4000)*1_000_000;
let inventory={bytes:0,entries:0};
export const imageCacheStats=()=>({...inventory,limit:legacyLimit});

export async function inventoryHistoricalImages():Promise<void>{
 let files;
 try{files=await readdir(IMAGE_DIR,{withFileTypes:true})}
 catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT'){inventory={bytes:0,entries:0};return}throw error}
 let bytes=0,entries=0;
 for(const file of files){
  if(!file.isFile()||!IMAGE_FILE_NAME.test(file.name))continue;
  try{const info=await stat(join(IMAGE_DIR,file.name));if(info.isFile()){bytes+=info.size;entries++}}
  catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
 }
 inventory={bytes,entries};
}
export async function readCachedImage(key:string):Promise<Buffer|null>{
 if(!IMAGE_FILE_NAME.test(key))return null;
 try{return await readFile(join(IMAGE_DIR,key))}catch{return null}
}
export function cachedImageMime(data:Buffer):string{
 if(data[0]===0x89)return 'image/png';
 if(data.toString('ascii',0,4)==='RIFF')return 'image/webp';
 if(data.toString('ascii',4,12).startsWith('ftypavif'))return 'image/avif';
 if(data.toString('ascii',0,3)==='GIF')return 'image/gif';
 return 'image/jpeg';
}
