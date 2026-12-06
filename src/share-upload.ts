import {requireDemoActive} from './demo.js';
/** Bounded one-time handoff of Android PWA shared files to the authenticated post editor. */
import type {IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,unlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const staging=mkdtempSync(join(tmpdir(),'secondwatch-share-'));
process.once('exit',()=>rmSync(staging,{recursive:true,force:true}));

type Pending={owner:string;bytes:Buffer;name:string;type:string;created:number};
const pending=new Map<string,Omit<Pending,'bytes'>&{path:string}>();
function remove(key:string){const entry=pending.get(key);if(entry){try{unlinkSync(entry.path)}catch{}pending.delete(key)}}
const MAX_FILE=15_000_000;
const MAX_IMAGE=25_000_000;
const MAX_REQUEST=26_500_000;
const MIME=new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf','text/plain','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
function cleanup(){
 const now=Date.now();
 for(const [key,value] of pending)if(now-value.created>10*60_000)remove(key);
 while(pending.size>10)remove(pending.keys().next().value!);
}
setInterval(cleanup,60000).unref();
export async function parseAndroidShare(req:IncomingMessage):Promise<{params:URLSearchParams;file?:{bytes:Buffer;name:string;type:string}}>{
 const contentType=String(req.headers['content-type']||'');
 if(!contentType.toLowerCase().startsWith('multipart/form-data;'))throw Error('Invalid shared file form');
 if(Number(req.headers['content-length']||0)>MAX_REQUEST)throw Error('Shared file exceeds size limit');
 const chunks:Buffer[]=[];let total=0;
 for await(const part of req){
  const chunk=Buffer.from(part);total+=chunk.byteLength;
  if(total>MAX_REQUEST)throw Error('Shared file exceeds size limit');
  chunks.push(chunk);
 }
 // Node 22's standards-compliant FormData parser preserves binary file bytes.
 const request=new Request('https://secondwatch.invalid/share-target',{method:'POST',headers:{'Content-Type':contentType},body:Buffer.concat(chunks)});
 const data=await request.formData();
 const params=new URLSearchParams();
 for(const key of ['url','text','title']){
  const value=data.get(key);
  if(typeof value==='string')params.set(key,value.slice(0,8192));
 }
 const uploaded=data.get('file');
 if(!uploaded||typeof uploaded==='string')return {params};
 const file=uploaded as File;
 if(file.size===0)throw Error('Shared file is empty');
 const type=file.type.toLowerCase();
 const image=type.startsWith('image/');
 if(file.size>(image?MAX_IMAGE:MAX_FILE))throw Error(image?'Shared image exceeds 25 MB':'Shared file exceeds 15 MB');
 if(!MIME.has(type))throw Error('This file format is not supported. Share a photo, video, PDF, text, ZIP, Word or Excel file.');
 return {params,file:{bytes:Buffer.from(await file.arrayBuffer()),name:file.name.slice(0,180)||'shared-file',type}};
}
export function stashSharedFile(owner:string,file:{bytes:Buffer;name:string;type:string}):string{
 requireDemoActive(owner);cleanup();
 const id=randomUUID();
 const path=join(staging,id);writeFileSync(path,file.bytes,{mode:0o600,flag:'wx'});
 pending.set(id,{path,name:file.name,type:file.type,owner,created:Date.now()});cleanup();
 return id;
}
export function takeSharedFile(owner:string,id:string):Pending|null{
 cleanup();
 if(!/^[a-f0-9-]{36}$/.test(id))return null;
 const file=pending.get(id);
 if(!file||file.owner!==owner)return null;
 try{return {...file,bytes:readFileSync(file.path)}}finally{remove(id)}
}

export function purgeDemoShares(owner:string){for(const [key,value] of pending)if(value.owner===owner)remove(key)}
