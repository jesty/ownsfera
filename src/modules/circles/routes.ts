import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from '../../auth.js';
import {send,body} from '../../server/social-http.js';
import type {SocialMutate} from '../profiles/mutations.js';
import {baseUrl} from '../feed/public-urls.js';
import {DEMO} from '../../demo.js';
import {profileAge} from '../../family-store.js';
import {circles,createCircle,changeCircle,deleteCircle,uuidPattern} from './repository.js';
import {readPrivateFile} from './static-feeds.js';

export const circlesEnabled=()=>!DEMO&&(process.env.OWNSFERA_EXPERIMENTAL_CIRCLES===undefined||process.env.OWNSFERA_EXPERIMENTAL_CIRCLES==='1');
export async function handleCircles(req:IncomingMessage,res:ServerResponse,path:string,method:string,identity:Identity,mutate:SocialMutate){
 if(path!=='circles'&&!path.startsWith('circles/')&&!path.startsWith('private-feed/'))return false;
 if(!circlesEnabled()||identity.provider==='local'||identity.provider==='anonymous'){send(res,404,{error:'Feature unavailable'});return true}
 const owner=identity.id;
 if(path.startsWith('private-feed/')){
  const [,target,kind,...rest]=path.split('/');
  const bytes=method==='GET'&&!rest.length&&!!kind&&!kind.startsWith('post-')&&profileAge(owner)>=18?await readPrivateFile(target,kind,baseUrl(owner)):null;
  if(bytes){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'});res.end(bytes)}
  else send(res,404,{error:'Feed not found'});
  return true;
 }
 if(path==='circles'&&method==='GET'){send(res,200,{circles:circles(owner)});return true}
 if(path==='circles'&&method==='POST'){
  const input=await body(req);
  await mutate(owner,identity,()=>{createCircle(owner,input.name)});
  send(res,201,{circles:circles(owner)});return true;
 }
 const id=path.slice('circles/'.length);
 if(!uuidPattern.test(id)||!['PUT','DELETE'].includes(method)){send(res,404,{error:'Circle not found'});return true}
 const input=method==='PUT'?await body(req):null;
 await mutate(owner,identity,()=>{
  if(method==='PUT')changeCircle(owner,id,input.name,input.members);
  else if(!deleteCircle(owner,id))throw Error('Circle not found');
 });
 send(res,200,{circles:circles(owner)});return true;
}
