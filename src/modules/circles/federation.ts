import type {IncomingMessage,ServerResponse} from 'node:http';
import {origin,blocked,remoteJson,rateLimit,INSTANCE_DISCOVERY_PATH} from '../../comment-federation.js';
import {verifyProfileCertificate} from '../../profile-federation.js';
import {circles,canReadCircle} from './repository.js';
import {circlesEnabled} from './routes.js';
import {canReadPrivateMedia} from './media-access.js';
import {servePrivateMedia} from '../../social-media.js';
import {readPrivateFile,canReadPrivatePost} from './static-feeds.js';
import {parsePrivateGet,verifyPrivateGet} from './http-signatures.js';

export async function privateFederation(req:IncomingMessage,res:ServerResponse,url:URL,fetchJson:typeof remoteJson=remoteJson){
 if(!url.pathname.startsWith('/federation/private/'))return false;
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
 try{
  const path=/^\/federation\/private\/(u_[0-9a-f]{40})\/(manifest|[a-f0-9-]{36}|post-[a-f0-9-]{36}|media\/[a-f0-9]{64}\.(?:webp|mp4|webm|pdf|txt|zip|docx|xlsx))$/.exec(url.pathname);
  if(!circlesEnabled()||req.method!=='GET'||!path||url.search||!origin().startsWith('https:'))throw Error('Unavailable');
  const [,owner,kind]=path;
  const media=kind.startsWith('media/')?'/social/private-media/'+owner.slice(2)+'/'+kind.slice(6):null;
  const parsed=parsePrivateGet(origin()+url.pathname,req.headers),issuer=new URL(parsed.actor).origin;
  if(issuer===origin()||blocked(issuer)||!issuer.startsWith('https:'))throw Error('Invalid issuer');
  if(!(media?canReadPrivateMedia(media,parsed.actor):kind.startsWith('post-')?canReadPrivatePost(owner,kind.slice(5),parsed.actor):kind==='manifest'?circles(owner).some(c=>c.members.includes(parsed.actor)):canReadCircle(owner,kind,parsed.actor)))throw Error('Not authorized');
  rateLimit('private:'+issuer,60);
  const identity=await fetchJson(issuer+INSTANCE_DISCOVERY_PATH);
  if(identity?.origin!==issuer||identity.version!==1||identity.profileKeys!==true||typeof identity.publicKey!=='string'||identity.publicKey.length>512)throw Error('Invalid issuer');
  const certificate=await fetchJson(parsed.actor+'federation-key.json');
  const key=verifyProfileCertificate(certificate,issuer,parsed.actor,parsed.keyId,identity.publicKey);
  const actor=verifyPrivateGet(parsed,key);
  if(media){await servePrivateMedia(req,res,media,actor);return true}
  const bytes=await readPrivateFile(owner,kind,actor);
  if(!bytes)throw Error('Unavailable');
  res.writeHead(200,{...headers,'Content-Type':kind.startsWith('post-')?'text/html; charset=utf-8':'application/json; charset=utf-8'});res.end(bytes);
 }catch{res.writeHead(404,headers);res.end();}
 return true;
}
