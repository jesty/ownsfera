import {renderMaskedStory,renderMaskedPhoto} from './modules/publications/masked-story.js';
import type {FaceMask,StoryDesign} from './shared/publication-design.js';
import {archivedMediaReferenced} from './modules/publications/story-archive.js';
import {storyExpiry} from './shared/publication-placement.js';
import {isPrivateMediaUrl,privateMediaPattern,privateMediaReferenced,canReadPrivateMedia} from './modules/circles/media-access.js';
import {isPublic} from './modules/circles/repository.js';
import {prepareVideo} from './modules/publications/video-preparation.js';
import {MAX_VIDEO_INPUT} from './shared/video-quality.js';
import {imageQuality} from './image-quality.js';
import {DEMO,DEMO_MAX_MEDIA_BYTES,requireDemoActive} from './demo.js';
import {rm as removeDemoMediaFolder} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {imageGate,uploadGate} from './performance.js';
/** Public, immutable user-owned Social media, separate from evictable Actions image cache. */
import {createHash,randomUUID} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {mkdir,readFile,readdir,stat,rename,writeFile,statfs,unlink,copyFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import sharp from 'sharp';
import {database} from './sqlite-store.js';
import {ROOT} from './multi-store.js';
import type {Post} from './modules/feed/types.js';
import {publicBase} from './modules/feed/public-urls.js';
const DIR=join(ROOT,'social','media');
const MAX_UPLOAD=15_000_000;
const MAX_ACCOUNT=DEMO?DEMO_MAX_MEDIA_BYTES:200_000_000;
const RESERVE=64_000_000;
const GLOBAL_LIMIT=Number(process.env.MEDIA_GLOBAL_LIMIT_BYTES)||250_000_000;
let writeQueue=Promise.resolve();
function serialized<T>(fn:()=>Promise<T>):Promise<T>{const work=writeQueue.then(fn);writeQueue=work.then(()=>{},()=>{});return work}
function mediaPublicDeadline(path:string){const m=fileFromUrl(path);if(!m)return 0;const owner='u_'+m[1];const d=database();const suffix=path;const matches=(v:unknown)=>{if(typeof v!=='string')return false;try{return new URL(v).origin===new URL(process.env.PUBLIC_URL||'http://localhost:3000').origin&&new URL(v).pathname===suffix}catch{return false}};const profile=d.prepare('SELECT data FROM profiles WHERE id=?').get(owner);if(profile&&matches(JSON.parse(String(profile.data)).profile?.avatar))return Infinity;let deadline=0;for(const r of d.prepare('SELECT data FROM publications WHERE owner=?').iterate(owner)){const p=JSON.parse(String(r.data));if(isPublic(p)&&(matches(p.image)||Array.isArray(p.images)&&p.images.some(matches)))deadline=Math.max(deadline,storyExpiry(p))}return deadline}
export function mediaPublished(path:string){return mediaPublicDeadline(path)>Date.now()}
async function globalOccupied(){let total=0;for(const folder of await readdir(DIR,{withFileTypes:true}).catch(()=>[])){if(!folder.isDirectory()||!/^(?:private-)?[a-f0-9]{40}$/.test(folder.name))continue;for(const entry of await readdir(join(DIR,folder.name),{withFileTypes:true})){if(entry.isFile())total+=(await stat(join(DIR,folder.name,entry.name))).size}}return total}
export async function pruneOrphanMedia(){await serialized(async()=>{for(const folder of await readdir(DIR,{withFileTypes:true}).catch(()=>[])){if(!folder.isDirectory()||!/^(?:private-)?[a-f0-9]{40}$/.test(folder.name))continue;for(const entry of await readdir(join(DIR,folder.name),{withFileTypes:true})){const restricted=folder.name.startsWith('private-');const path=(restricted?'/social/private-media/':'/social/media/')+folder.name.replace(/^private-/,'')+'/'+entry.name;if(!entry.isFile()||!(restricted?privateMediaPattern.test(path):fileFromUrl(path)))continue;const file=join(DIR,folder.name,entry.name);const info=await stat(file).catch(()=>null);if(info&&Date.now()-info.mtimeMs>7*86400_000&&!(restricted?privateMediaReferenced(path):mediaPublished(path))&&!archivedMediaReferenced('u_'+folder.name.replace(/^private-/,''),new URL(path,process.env.PUBLIC_URL||'http://localhost:3000').href))await unlink(file).catch(()=>{})}}})}
const validId=(id:string)=>/^u_[a-f0-9]{40}$/.test(id);
const directory=(id:string,restricted=false)=>{if(!validId(id))throw Error('Invalid account');return join(DIR,(restricted?'private-':'')+id.slice(2))};
const types:Record<string,string>={webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',txt:'text/plain',zip:'application/zip',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const fileExtensions:Record<string,string>={pdf:'pdf',txt:'txt',zip:'zip',docx:'docx',xlsx:'xlsx'};
const fileFromUrl=(url:string)=>/^\/social\/media\/([a-f0-9]{40})\/([a-f0-9]{64})\.(webp|mp4|webm|pdf|txt|zip|docx|xlsx)$/.exec(url);
const videoType=(b:Buffer):'mp4'|'webm'|null=>{
 if(b.length>12&&b.toString('ascii',4,8)==='ftyp')return 'mp4';
 if(b.length>4&&b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3)return 'webm';
 return null;
};
function result(res:ServerResponse,status:number,object:unknown){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(object));
}
export async function uploadMedia(req:IncomingMessage,res:ServerResponse,id:string,restricted=false){
 try{await uploadGate.run(()=>uploadMediaInternal(req,res,id,restricted))}catch{req.resume();result(res,503,{error:'Server busy; please retry'})}
}
async function uploadMediaInternal(req:IncomingMessage,res:ServerResponse,id:string,restricted:boolean){
 try{
  const header=req.headers['content-type']||'';
  if(!['image/jpeg','image/png','image/webp','image/gif',...Object.values(types)].includes(header))throw Error('Unsupported media type');
  const video=header.startsWith('video/');
  const limit=video?MAX_VIDEO_INPUT:MAX_UPLOAD;
  if(Number(req.headers['content-length']||0)>limit)throw Error(video?'Video exceeds 60 MB':'Media file exceeds 15 MB');
  const chunks:Buffer[]=[];let total=0;
  for await(const part of req){const b=Buffer.from(part);total+=b.length;if(total>limit)throw Error(video?'Video exceeds 60 MB':'Media file exceeds 15 MB');chunks.push(b)}
  if(!total)throw Error('Empty media file');
  const raw=Buffer.concat(chunks);
  let extension:string,bytes:Buffer,duration:number|undefined;
  if(header.startsWith('image/')){
   // Full-resolution camera images commonly exceed 30 MP. libvips can shrink JPEGs
   // while decoding; keep a bounded 150 MP safety limit for direct API uploads.
   try{
    const settings=imageQuality();
    bytes=await imageGate.run(()=>sharp(raw,{limitInputPixels:40_000_000,animated:false,sequentialRead:true})
     .rotate().resize(settings.publicationSize,settings.publicationSize,{fit:'inside',withoutEnlargement:true})
     .webp({quality:settings.publicationQuality,effort:4}).toBuffer());
   }catch(error){
    const detail=error instanceof Error?error.message:'';
    if(/pixel limit|image too large/i.test(detail))throw Error('Photo resolution exceeds the supported limit. Try a smaller image.');
    throw Error('The photo could not be processed. Please choose another one.');
   }
   extension='webp';
  }else if(header.startsWith('video/')){
   const kind=videoType(raw);
   if(!kind||header!==types[kind])throw Error('Invalid video data');
   const prepared=await prepareVideo(raw,req.headers['x-ownsfera-video-story']==='1',req.headers['x-ownsfera-video-trim']==='1');
   if(prepared.confirmationRequired){result(res,409,{error:'Story video needs trimming',duration:prepared.duration});return}
   extension='mp4';bytes=prepared.bytes;duration=prepared.duration;
  }else{
   const kind=Object.keys(fileExtensions).find(k=>types[k]===header);
   if(!kind)throw Error('Unsupported file format');
   if(kind==='pdf'&&!raw.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error('Invalid PDF file');
   if(kind==='zip'||kind==='docx'||kind==='xlsx'){
    if(raw.length<4||raw[0]!==0x50||raw[1]!==0x4b)throw Error('Invalid ZIP or document file');
   }
   extension=kind;bytes=raw;
  }
  const url=await storeMediaBytes(id,restricted,extension,bytes);
  result(res,201,{url,kind:extension==='webp'?'image':['mp4','webm'].includes(extension)?'video':'file',size:bytes.length,...(duration===undefined?{}:{duration})});
 }catch(error){const message=error instanceof Error?error.message:'Media upload failed';result(res,/unsupported|invalid|limit|empty|exceeds|could not be processed/i.test(message)?400:500,{error:message})}
}
async function storeMediaBytes(id:string,restricted:boolean,extension:string,bytes:Buffer){
 return serialized(async()=>{
  requireDemoActive(id);
  const folder=directory(id,restricted);
  await mkdir(folder,{recursive:true,mode:0o700});
  const folders=[directory(id),directory(id,true)];
  const stats=(await Promise.all(folders.map(async f=>Promise.all((await readdir(f,{withFileTypes:true}).catch(()=>[])).filter(e=>e.isFile()).map(e=>stat(join(f,e.name))))))).flat();
  const occupied=stats.reduce((n,st)=>n+st.size,0);
  if(occupied+bytes.length>MAX_ACCOUNT)throw Error('Media storage limit reached ('+MAX_ACCOUNT/1000000+' MB)');
  const key=createHash('sha256').update(bytes).digest('hex');
  const target=join(folder,key+'.'+extension);
  try{await stat(target)}catch{
   const disk=await statfs(ROOT);if(disk.bavail*disk.bsize<RESERVE+bytes.length||await globalOccupied()+bytes.length>GLOBAL_LIMIT)throw Error('Global media storage limit reached');
   const tmp=target+'.'+randomUUID()+'.tmp';
   await writeFile(tmp,bytes,{mode:0o600,flag:'wx'});
   await rename(tmp,target);
  }
  return new URL((restricted?'/social/private-media/':'/social/media/')+id.slice(2)+'/'+key+'.'+extension,publicBase()).href;
 });
}
/** Source must already be in the owner's protected upload namespace; no public original is ever written. */
export async function prepareMaskedStory(id:string,source:string,design:StoryDesign){
 return prepareMaskedMedia(id,source,input=>renderMaskedStory(input,design),'Invalid masked story photo');
}
export async function prepareMaskedPhoto(id:string,source:string,mask:FaceMask){
 return prepareMaskedMedia(id,source,input=>renderMaskedPhoto(input,mask),'Invalid masked post photo');
}
async function prepareMaskedMedia(id:string,source:string,render:(input:Buffer)=>Promise<{masked:Buffer;unmasked:Buffer}>,invalid:string){
 if(!isPrivateMediaUrl(source,id)||!source.endsWith('.webp'))throw Error(invalid);
 const match=privateMediaPattern.exec(new URL(source).pathname)!;
 const input=await readFile(join(directory(id,true),match[2]+'.webp'));
 const {masked,unmasked}=await imageGate.run(()=>render(input));
 const privateImage=await storeMediaBytes(id,true,'webp',unmasked);
 const publicImage=await storeMediaBytes(id,false,'webp',masked);
 return {privateImage,publicImage};
}
/** Copy only locally owned immutable attachments to the target ACL namespace. */
export async function rehomePublicationMedia(id:string,post:Post,restricted:boolean){
 return serialized(async()=>{
  const from=directory(id,!restricted),to=directory(id,restricted);
  const urls=new Map<string,string>(),files=new Map<string,number>();
  for(const value of [post.image,...(post.images||[])]){
   if(!value||urls.has(value))continue;
   const u=new URL(value);const match=(restricted?fileFromUrl(u.pathname):privateMediaPattern.exec(u.pathname));
   if(u.origin!==publicBase().origin||u.username||u.password||u.search||u.hash||match?.[1]!==id.slice(2))throw Error('External media cannot change visibility');
   const name=match[2]+'.'+match[3],source=await stat(join(from,name));
   if(!source.isFile())throw Error('Invalid media file');
   const target=await stat(join(to,name)).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
   if(target&&!target.isFile())throw Error('Invalid media file');
   if(!target)files.set(name,source.size);
   urls.set(value,new URL((restricted?'/social/private-media/':'/social/media/')+id.slice(2)+'/'+name,publicBase()).href);
  }
  if(files.size){
   const bytes=[...files.values()].reduce((a,b)=>a+b,0);
   const sizes=(await Promise.all([from,to].map(async folder=>Promise.all((await readdir(folder,{withFileTypes:true}).catch(e=>{if(e.code!=='ENOENT')throw e;return []})).filter(e=>e.isFile()).map(e=>stat(join(folder,e.name))))))).flat();
   if(sizes.reduce((a,b)=>a+b.size,0)+bytes>MAX_ACCOUNT)throw Error('Media storage limit reached');
   const disk=await statfs(ROOT);
   if(disk.bavail*disk.bsize<RESERVE+bytes||await globalOccupied()+bytes>GLOBAL_LIMIT)throw Error('Global media storage limit reached');
   await mkdir(to,{recursive:true,mode:0o700});
   const created:string[]=[];
   try{for(const name of files.keys()){
    const target=join(to,name),tmp=target+'.'+randomUUID()+'.tmp';
    try{await copyFile(join(from,name),tmp);await rename(tmp,target);created.push(target)}
    finally{await unlink(tmp).catch(()=>{})}
   }}catch(error){await Promise.all(created.map(file=>unlink(file).catch(()=>{})));throw error}
  }
  return {image:post.image?urls.get(post.image)!:null,images:post.images?.map(value=>urls.get(value)!)};
 });
}
export async function serveMedia(req:IncomingMessage,res:ServerResponse,path:string,ownerAllowed=false):Promise<boolean>{
 const match=fileFromUrl(path);if(!match)return false;
 const deadline=mediaPublicDeadline(path),published=deadline>Date.now();if(!published&&!ownerAllowed){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return true}
 return serveStoredMedia(req,res,match,false,published,()=>ownerAllowed||mediaPublished(path),deadline);
}
export async function servePrivateMedia(req:IncomingMessage,res:ServerResponse,path:string,viewer:string):Promise<boolean>{
 const match=privateMediaPattern.exec(path);if(!match)return false;
 if(!canReadPrivateMedia(path,viewer)){res.writeHead(404,{'Cache-Control':'private, no-store'});res.end();return true}
 return serveStoredMedia(req,res,match,true,false,()=>canReadPrivateMedia(path,viewer));
}
async function serveStoredMedia(req:IncomingMessage,res:ServerResponse,match:RegExpExecArray,restricted:boolean,published:boolean,authorized=()=>true,deadline=Infinity){
 const file=join(DIR,(restricted?'private-':'')+match[1],match[2]+'.'+match[3]);
 let size:number;
 try{const info=await stat(file);if(!info.isFile())throw Error('Not a file');size=info.size}catch{res.writeHead(404,{'Cache-Control':'no-store'});res.end();return true}
 if(!authorized()){res.writeHead(404,{'Cache-Control':'private, no-store'});res.end();return true}
 const mime=types[match[3]];const etag='"'+match[2]+'"';
 const common={'Content-Type':mime,...(!['webp','mp4','webm'].includes(match[3])?{'Content-Disposition':'attachment; filename="ownsfera-attachment.'+match[3]+'"'}:{}),'Cache-Control':published&&deadline>Date.now()&&!DEMO?'public, max-age='+Math.max(0,Math.min(60,Math.floor((deadline-Date.now())/1000)))+', must-revalidate':'private, no-store','X-Content-Type-Options':'nosniff','ETag':etag,'Accept-Ranges':'bytes'};
 if(req.headers['if-none-match']===etag){res.writeHead(304,common);res.end();return true}
 const range=req.headers.range;
 if(range){
  const found=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(found){
   let start=found[1]?Number(found[1]):0;
   let end=found[2]?Number(found[2]):size-1;
   if(!found[1]&&found[2]){start=Math.max(0,size-Number(found[2]));end=size-1}
   if(start<=end&&start<size&&end<size){
    res.writeHead(206,{...common,'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':end-start+1});await pipeline(createReadStream(file,{start,end}),res).catch(()=>res.destroy());return true;
   }
  }
  res.writeHead(416,{...common,'Content-Range':'bytes */'+size});res.end();return true;
 }
 res.writeHead(200,{...common,'Content-Length':size});await pipeline(createReadStream(file),res).catch(()=>res.destroy());return true;
}

export async function purgeDemoMedia(id:string){await serialized(()=>removeDemoMediaFolder(directory(id),{recursive:true,force:true}))}
