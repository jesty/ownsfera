import type {IncomingMessage,ServerResponse} from 'node:http';
import {ageAllowed} from '../../age-rating.js';
import {profileAge,urlBlocked} from '../../family-store.js';
import {isPrivateMediaUrl} from './media-access.js';
import {followedRemoteAuthor,readRemotePrivate,signedRemoteGet} from './remote-sync.js';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
export async function serveRemoteAsset(req:IncomingMessage,res:ServerResponse,path:string,viewer:string,fetchAsset:typeof signedRemoteGet=signedRemoteGet){
 const m=/^\/social\/private-remote\/([a-f0-9]{64})\/(post-[a-f0-9-]{36}|media\/[a-f0-9]{64}\.(webp|mp4|webm|pdf|txt|zip|docx|xlsx))$/.exec(path);
 if(!m)return false;
 try{
  const author=followedRemoteAuthor(viewer,m[1]);if(!author)throw Error('Unavailable');
  const items=await readRemotePrivate(viewer,author),kind=m[2];
  const media=kind.startsWith('media/'),filename=kind.slice(6);
  const allowed=items.some(i=>ageAllowed(profileAge(viewer),i)&&!urlBlocked(viewer,i.link,i.externalUrl,i.image,...(i.images||[]))&&(media?[i.image,...(i.images||[])].some(v=>v&&isPrivateMediaUrl(v,author.id,author.origin)&&new URL(v).pathname.endsWith('/'+filename)):i.id===kind.slice(5)));
  if(!allowed)throw Error('Unavailable');
  // Fetch only a signed asset of a currently followed, previously authorized author.
  const result=await fetchAsset(viewer,author,kind,media?20_000_000:64_000);
  const mime:Record<string,string>={webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',txt:'text/plain',zip:'application/zip',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
  const type=media?mime[m[3]]:'text/html';
  if(result.contentType.split(';')[0]!==type)throw Error('Invalid asset');
  res.writeHead(200,{...headers,'Content-Type':type,'Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'",'Content-Disposition':media&&!['webp','mp4','webm'].includes(m[3])?'attachment':'inline'});res.end(result.body);
 }catch{res.writeHead(404,headers);res.end()}
 return true;
}
