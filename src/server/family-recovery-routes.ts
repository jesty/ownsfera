import type {IncomingMessage,ServerResponse} from 'node:http';
import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {isIP} from 'node:net';
import {correctOrigin,type Identity} from '../auth.js';
import {consumeSensitiveAction,revokeAllSessions,initializeSessionStorage} from '../device-sessions.js';
import {familyView,isAuthorizedPrincipal} from '../family-store.js';
import {createAccessKeyRepository} from '../modules/auth/access-key-repository.js';
import {createFamilyRecovery} from '../modules/auth/family-recovery.js';
import {database} from '../sqlite-store.js';
import {authRequestAllowed,RateLimiter} from './security.js';
import {body,json} from './http.js';
const requests=new RateLimiter();
let lastDb:DatabaseSync|undefined;
let service:ReturnType<typeof createFamilyRecovery>|undefined;
function recovery(){
 const db=database();
 if(lastDb!==db||!service){
  const keys=createAccessKeyRepository(db);
  initializeSessionStorage();
  service=createFamilyRecovery(db,process.env.SESSION_SECRET||'',{
   lookup:name=>{const account=keys.findUsername(name);return account&&isAuthorizedPrincipal(account.principalId)?account:null},
   canManage:(manager,target)=>{const family=familyView(manager).family;return isAuthorizedPrincipal(manager)&&isAuthorizedPrincipal(target)&&family?.role==='admin'&&family.members.some(m=>m.id===target&&!m.pending)&&manager!==target},
   reset:(principal,generation)=>{const result=keys.rotate(principal,generation);if(result)revokeAllSessions(principal);return result}
  });lastDb=db;
 }
 return service;
}
const secure=(process.env.PUBLIC_URL||'').startsWith('https://');
const tokenName=secure?'__Host-os_family_recovery':'os_family_recovery';
const browserName=secure?'__Host-os_family_browser':'os_family_browser';
function cookie(req:IncomingMessage,name:string){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)}
function setCookie(res:ServerResponse,name:string,value:string,seconds:number){res.appendHeader('Set-Cookie',name+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(secure?'; Secure':''))}
function ip(req:IncomingMessage){const forwarded=String(req.headers['x-forwarded-for']||'').split(',').at(-1)?.trim()||'';return process.env.TRUST_SINGLE_PROXY==='1'&&isIP(forwarded)?forwarded:req.socket.remoteAddress||'unknown'}
type Context={principal:Identity|null;guest:boolean;demo:boolean;enabled:boolean};
export async function handleFamilyRecoveryRoutes(req:IncomingMessage,res:ServerResponse,url:URL,context:Context):Promise<boolean>{
 if(!url.pathname.startsWith('/api/family-recovery/'))return false;
 if(!context.enabled||context.guest||context.demo){json(res,404,{error:'Not found'});return true}
 const action=url.pathname.slice('/api/family-recovery/'.length),principal=context.principal;
 const token=cookie(req,tokenName);
 if(action==='status'&&req.method==='GET'){json(res,200,{status:recovery().status(token)});return true}
 if(action==='settings'&&req.method==='GET'){
  if(!principal||principal.profileScope){json(res,403,{error:'Unrestricted session required'});return true}
  const authorized=isAuthorizedPrincipal(principal.id);
  const canEnable=authorized&&!!createAccessKeyRepository(database()).find(principal.id);
  const canApprove=authorized&&familyView(principal.id).family?.role==='admin';
  json(res,200,{enabled:canEnable&&recovery().enabled(principal.id),canEnable,canApprove});return true;
 }
 if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
 if(!req.headers.origin||!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return true}
 if(!authRequestAllowed(req,url.pathname)){json(res,429,{error:'Too many authentication requests'});return true}
 let input:Record<string,unknown>;try{input=await body(req,4096)}catch{json(res,400,{error:'Invalid request'});return true}
 const r=recovery();
 if(action==='request'){
  const clientIp=ip(req),existing=cookie(req,browserName);
  const browser=existing&&/^[A-Za-z0-9_-]{43}$/.test(existing)?existing:randomBytes(32).toString('base64url');
  if(!requests.allow('ip:'+clientIp,10,900000)||!requests.allow('browser:'+browser,3,900000)){json(res,429,{error:'Too many authentication requests'});return true}
  const pending=r.request(input.username,token);
  setCookie(res,browserName,browser,900);setCookie(res,tokenName,pending.token,900);
  json(res,201,{code:pending.code,expires:pending.expires});return true;
 }
 if(action==='cancel'){r.cancel(token);setCookie(res,tokenName,'',0);json(res,200,{ok:true});return true}
 if(action==='redeem'){
  const result=r.redeem(token);
  if(!result){json(res,403,{error:'Recovery not approved or expired'});return true}
  setCookie(res,tokenName,'',0);json(res,200,{username:result.account.username,key:result.key});return true;
 }
 if(!['settings','approve'].includes(action)){json(res,404,{error:'Not found'});return true}
 if(!principal||principal.profileScope||!consumeSensitiveAction(principal.id,principal.sessionId)){json(res,403,{error:'Fresh authentication required'});return true}
 if(action==='settings'){
  if(typeof input.enabled!=='boolean'||!isAuthorizedPrincipal(principal.id)){json(res,400,{error:'Invalid request'});return true}
  if(input.enabled&&!createAccessKeyRepository(database()).find(principal.id)){json(res,403,{error:'Access key required for family recovery'});return true}
  r.setEnabled(principal.id,input.enabled);json(res,200,{enabled:input.enabled});return true;
 }
 const approval=r.approveDetailed(principal.id,input.username,input.code);
 if(approval!=='approved'){
  // Fixed diagnostic enum only: never log credentials, identifiers, codes or tokens.
  console.warn('[family-recovery] approval rejected:',approval);
  json(res,403,{error:'Invalid or expired recovery code'});return true
 }
 json(res,200,{ok:true});return true;
}
