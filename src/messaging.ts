import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from './auth.js';
import {correctOrigin} from './auth.js';
import {profileAllowed,profileAge} from './family-store.js';
import {pushSessionValid} from './device-sessions.js';
import {RateLimiter} from './security.js';
import {WorkGate} from './performance.js';
import {origin} from './comment-federation.js';
import {profileId} from './profile-federation.js';
import {unread} from './interactions.js';
import {assertEligible,eligible,assertFamilyPeer,canonicalPeer,listThreads,history,localDirectory,localName,thread,sendMessage,threadAction,markThreadRead,messageUnread,revision,messageSettings,setMessageSettings,receiveMessage} from './messaging-store.js';
import {peerProfile,remotePeerAvatar} from './modules/messaging/peer-profile.js';
import {verifyMessage,signAck,type SignedMessage} from './messaging-federation.js';
const limits=new RateLimiter(5000),profileLimits=new RateLimiter(5000),gate=new WorkGate(4,24);
const json=(res:ServerResponse,status:number,value:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))};
async function body(req:IncomingMessage){let size=0;const chunks:Buffer[]=[];for await(const part of req){const b=Buffer.from(part);size+=b.length;if(size>32768)throw Error('Request too large');chunks.push(b)}const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid request');return v}
export async function federationMessages(req:IncomingMessage,res:ServerResponse,url:URL){
 if(url.pathname!=='/api/federation/messages')return false;
 if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
 const ip=req.socket.remoteAddress||'unknown';if(!limits.allow('ip:'+ip,120,60000)){json(res,429,{error:'Too many requests'});return true}
 try{const env=await body(req) as SignedMessage;const issuer=env?.intent?.issuer;if(typeof issuer!=='string'||issuer.length>512||!limits.allow('issuer:'+issuer,60,60000))throw Error('Invalid issuer');
 const p=await gate.run(()=>verifyMessage(env)),owner=profileId(p.recipient,origin());if(!limits.allow('recipient:'+owner,120,60000)){json(res,429,{error:'Too many requests'});return true}
 receiveMessage(owner,p,issuer,env.intent.nonce,env.intent.issued);json(res,200,signAck(p))
 }catch{json(res,403,{error:'Message not accepted'})}return true
}
let streams=0;const perProfile=new Map<string,number>();
function stream(req:IncomingMessage,res:ServerResponse,owner:string,principal:Identity){
 if(streams>=200||(perProfile.get(owner)||0)>=4){json(res,429,{error:'Too many streams'});return}
 streams++;perProfile.set(owner,(perProfile.get(owner)||0)+1);
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no','Connection':'keep-alive'});res.flushHeaders();
 let last='',closed=false,heartbeat=0;
 const cleanup=()=>{if(closed)return;closed=true;clearInterval(timer);streams--;const n=(perProfile.get(owner)||1)-1;if(n)perProfile.set(owner,n);else perProfile.delete(owner)};
 const tick=()=>{try{if(!principal.sessionId||!pushSessionValid(principal.id,principal.sessionId)||!profileAllowed(principal.id,owner,principal.profileScope)||!eligible(owner)){res.end();cleanup();return}if(res.writableNeedDrain){res.end();cleanup();return}const data=JSON.stringify({familyOnly:profileAge(owner)<18,revision:revision(owner),unread:messageUnread(owner),interactions:unread(owner)});if(data!==last){last=data;res.write('data: '+data+'\n\n')}else if(++heartbeat%15===0)res.write(': heartbeat\n\n')}catch{res.end();cleanup()}};
 const timer=setInterval(tick,2000);res.once('close',cleanup);res.once('error',cleanup);tick();
}
export async function handleMessaging(req:IncomingMessage,res:ServerResponse,url:URL,identity:Identity,principal:Identity){
 if(!url.pathname.startsWith('/api/social/messages'))return false;
 const owner=identity.id,path=url.pathname.slice('/api/social/messages'.length),method=req.method;
 try{
  if(!principal.sessionId||!correctOrigin(req)||!profileAllowed(principal.id,owner,principal.profileScope))throw Error('Messaging unavailable');
  if(path==='/status'&&method==='GET'){json(res,200,{available:eligible(owner),familyOnly:profileAge(owner)<18,revision:eligible(owner)?revision(owner):0,unread:eligible(owner)?messageUnread(owner):0,interactions:unread(owner)});return true}
  assertEligible(owner);
  if(path==='/events'&&method==='GET'){stream(req,res,owner,principal);return true}
  if((path==='/peer-profile'||path==='/peer-avatar')&&method==='GET'){
   if(!profileLimits.allow('profile:'+owner,250,60000)){json(res,429,{error:'Too many requests'});return true}
   const peer=canonicalPeer(url.searchParams.get('peer'));
   if(path==='/peer-avatar'){
    const image=await remotePeerAvatar(owner,peer);
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(image);return true
   }
   const value=await peerProfile(owner,peer);
   const avatar=value.avatar?(new URL(peer).origin===origin()?new URL(value.avatar).pathname:'/api/social/messages/peer-avatar?'+new URLSearchParams({peer,profile:owner})):'';
   json(res,200,{name:value.name,avatar});return true
  }
  if(!limits.allow('local:'+owner,120,60000)){json(res,429,{error:'Too many requests'});return true}
  if(path===''&&method==='GET'){json(res,200,{threads:listThreads(owner),settings:messageSettings(owner)});return true}
  if(path==='/directory'&&method==='GET'){json(res,200,{profiles:localDirectory(owner,(url.searchParams.get('q')||'').slice(0,100))});return true}
  if(path==='/history'&&method==='GET'){const peer=canonicalPeer(url.searchParams.get('peer')),raw=url.searchParams.get('before'),before=raw?Number(raw):undefined;assertFamilyPeer(owner,peer);const current=thread(owner,peer);json(res,200,{thread:current?{...current,name:new URL(peer).origin===origin()?localName(profileId(peer,origin()),current.name):current.name}:null,messages:history(owner,peer,Number.isSafeInteger(before)?before:undefined,(url.searchParams.get('beforeId')||'').slice(0,36))});return true}
  if(method==='POST'){
   const v=await body(req);
   if(path==='/send'){if(!limits.allow('send:'+owner,30,60000)){json(res,429,{error:'Too many messages'});return true}json(res,200,sendMessage(owner,v.peer,v.text,identity.name,v.id));return true}
   if(path==='/action'){json(res,200,threadAction(owner,canonicalPeer(v.peer),v.action));return true}
   if(path==='/read'){json(res,200,markThreadRead(owner,canonicalPeer(v.peer),v.ids));return true}
   if(path==='/settings'){json(res,200,setMessageSettings(owner,v.push));return true}
  }
  json(res,404,{error:'Invalid messaging request'});
 }catch(e){if(!res.headersSent)json(res,400,{error:e instanceof Error?e.message:'Messaging unavailable'});else res.end()}
 return true
}
