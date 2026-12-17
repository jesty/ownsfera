import type {IncomingMessage,ServerResponse} from 'node:http';
import type {DatabaseSync} from 'node:sqlite';
import {accessKeySignIn,correctOrigin,logout,type Identity} from '../auth.js';
import {confirmSensitiveAction,consumeSensitiveAction,revokeAllSessions,initializeSessionStorage} from '../device-sessions.js';
import {createAccessKeyRepository,normalizeAccessUsername} from '../modules/auth/access-key-repository.js';
import {database,transaction} from '../sqlite-store.js';
import {createBootstrapDrafts} from '../modules/auth/access-key-signup.js';
import {isAuthorizedPrincipal,claimFirstAccount,signupAllowed} from '../family-store.js';
import {authRequestAllowed,RateLimiter,setupTokenValid} from './security.js';
import {body,json} from './http.js';

let lastDb:DatabaseSync|undefined;
let repo:ReturnType<typeof createAccessKeyRepository>|undefined;
function credentials(){
 const db=database();
 if(lastDb!==db||!repo){repo=createAccessKeyRepository(db);lastDb=db}
 return repo;
}
const attempts=new RateLimiter();
const drafts=createBootstrapDrafts();
type Context={principal:Identity|null;guest:boolean;demo:boolean;enabled:boolean;bootstrapAvailable?:()=>boolean};
export async function handleAccessKeyRoutes(req:IncomingMessage,res:ServerResponse,url:URL,context:Context):Promise<boolean>{
 if(!url.pathname.startsWith('/api/access-key/'))return false;
 const {principal,guest,demo,enabled}=context;
 if(guest||demo||!enabled){json(res,404,{error:'Not found'});return true}
 const action=url.pathname.slice('/api/access-key/'.length);
 if(action==='status'&&req.method==='GET'){
  if(!principal||principal.profileScope){json(res,403,{error:'Unrestricted session required'});return true}
  const account=credentials().find(principal.id);
  json(res,200,{username:account?.username??null,method:principal.provider});return true;
 }
 if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
 if(!req.headers.origin||!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return true}
 if(!authRequestAllowed(req,url.pathname)){json(res,429,{error:'Too many authentication requests'});return true}
 if(!['login','enroll','confirm','rotate','logout-all','signup/prepare','signup/finish'].includes(action)){json(res,404,{error:'Not found'});return true}
 if(action!=='login'&&!action.startsWith('signup/')&&(!principal||principal.profileScope||!principal.sessionId)){json(res,403,{error:'Unrestricted session required'});return true}
 let input:Record<string,unknown>;
 try{input=await body(req,4096)}catch{json(res,400,{error:'Invalid request'});return true}
 const keys=credentials();
 if(action.startsWith('signup/')){
  // The existing setup token and shared passkey signup lock remain authoritative.
  if(principal||!signupAllowed()||!context.bootstrapAvailable?.()||!setupTokenValid(input.setupToken)){
   json(res,403,{error:'Registration requires administrator approval'});return true;
  }
  if(action==='signup/prepare'){
   const prepared=drafts.prepare(input.username);
   if(!prepared){json(res,400,{error:'Invalid username or too many registration attempts'});return true}
   json(res,201,prepared);return true;
  }
  // Recover an interrupted bootstrap only with both the saved key and setup
  // token, while the instance still has no owner. No unclaimed key can log in.
  const interrupted=keys.authenticate(input.username,input.key);
  const draft=interrupted?null:drafts.consume(input.token,input.key,input.username);
  const account=interrupted??(draft?keys.enrollDigest(draft.principalId,draft.username,draft.digest):null);
  if(!account){json(res,400,{error:'Invalid or expired registration'});return true}
  claimFirstAccount(account.principalId);
  accessKeySignIn(res,account.principalId,account.username,req);
  json(res,201,{ok:true});return true;
 }
 if(action==='login'||action==='confirm'){
  const username=normalizeAccessUsername(input.username);
  if(!attempts.allow('key:'+String(username),30,60000)){json(res,429,{error:'Too many authentication requests'});return true}
  const account=keys.authenticate(username,input.key);
  if(!account||!isAuthorizedPrincipal(account.principalId)||(action==='confirm'&&account.principalId!==principal!.id)){json(res,401,{error:'Invalid credentials'});return true}
  if(action==='login')accessKeySignIn(res,account.principalId,account.username,req);
  else confirmSensitiveAction(principal!.id,principal!.sessionId!);
  json(res,200,{ok:true});return true;
 }
 if(!consumeSensitiveAction(principal!.id,principal!.sessionId)){json(res,403,{error:'Fresh authentication required'});return true}
 if(action==='enroll'){
  const issued=keys.enroll(principal!.id,input.username);
  if(!issued){json(res,409,{error:'Username unavailable or credential already enrolled'});return true}
  json(res,201,{username:issued.account.username,key:issued.key});return true;
 }
 initializeSessionStorage();
 if(action==='logout-all'){
  revokeAllSessions(principal!.id);logout(res,req);json(res,200,{ok:true});return true;
 }
 const current=keys.find(principal!.id);
 if(!current){json(res,404,{error:'Credential not found'});return true}
 // Both operations use the existing SQLite transaction; failed revocation
 // rolls back the replacement as well.
 const issued=transaction(()=>{
  const next=keys.rotate(principal!.id,current.generation);
  if(!next)return null;
  revokeAllSessions(principal!.id);return next;
 });
 if(!issued){json(res,409,{error:'Credential changed; try again'});return true}
 logout(res,req);json(res,200,{username:issued.account.username,key:issued.key});return true;
}
