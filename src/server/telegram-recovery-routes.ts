import type {IncomingMessage,ServerResponse} from 'node:http';
import type {DatabaseSync} from 'node:sqlite';
import {createHash,timingSafeEqual} from 'node:crypto';
import {correctOrigin,type Identity} from '../auth.js';
import {consumeSensitiveAction,revokeAllSessions,initializeSessionStorage} from '../device-sessions.js';
import {isAuthorizedPrincipal} from '../family-store.js';
import {createAccessKeyRepository} from '../modules/auth/access-key-repository.js';
import {createTelegramRecovery} from '../modules/auth/telegram-recovery.js';
import {database} from '../sqlite-store.js';
import {authRequestAllowed,RateLimiter} from './security.js';
import {body,json} from './http.js';
const webhookLimits=new RateLimiter();
export function telegramConfigured(){
 return process.env.ACCESS_KEY_AUTH==='1'&&/^\d+:[A-Za-z0-9_-]{20,}$/.test(process.env.TELEGRAM_BOT_TOKEN||'')&&/^[A-Za-z0-9_]{5,32}$/.test(process.env.TELEGRAM_BOT_USERNAME||'')&&/^[A-Za-z0-9_-]{32,256}$/.test(process.env.TELEGRAM_WEBHOOK_SECRET||'')&&(process.env.PUBLIC_URL||'').startsWith('https://');
}
let lastDb:DatabaseSync|undefined,service:ReturnType<typeof createTelegramRecovery>|undefined;
function recovery(){
 const db=database();
 if(lastDb!==db||!service){
  const keys=createAccessKeyRepository(db);initializeSessionStorage();
  service=createTelegramRecovery(db,process.env.SESSION_SECRET||'',{
   account:id=>isAuthorizedPrincipal(id)?keys.find(id):null,
   lookup:name=>{const account=keys.findUsername(name);return account&&isAuthorizedPrincipal(account.principalId)?account:null},
   reset:(principal,generation)=>{const result=keys.rotate(principal,generation);if(result)revokeAllSessions(principal);return result}
  });lastDb=db;
 }
 return service;
}
const hash=(v:string)=>createHash('sha256').update(v).digest();
export function validTelegramWebhook(value:unknown,expected:string){
 return typeof value==='string'&&expected.length>=32&&value.length<=256&&timingSafeEqual(hash(value),hash(expected));
}
type Context={principal:Identity|null;guest:boolean;demo:boolean;enabled:boolean};
export async function handleTelegramRecoveryRoutes(req:IncomingMessage,res:ServerResponse,url:URL,context:Context):Promise<boolean>{
 if(!url.pathname.startsWith('/api/telegram-recovery/'))return false;
 if(!context.enabled||context.guest||context.demo){json(res,404,{error:'Not found'});return true}
 const action=url.pathname.slice('/api/telegram-recovery/'.length),principal=context.principal;
 if(action==='webhook'){
  if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
  if(!validTelegramWebhook(req.headers['x-telegram-bot-api-secret-token'],process.env.TELEGRAM_WEBHOOK_SECRET||'')){json(res,403,{error:'Forbidden'});return true}
  if(!webhookLimits.allow('webhook',300,60_000)){json(res,429,{error:'Too many requests'});return true}
  let input:any;try{input=await body(req,32768)}catch{json(res,400,{error:'Invalid request'});return true}
  const msg=input.message;
  if(msg?.chat?.type!=='private'||msg.from?.is_bot!==false||msg.from?.id!==msg.chat?.id||!Number.isSafeInteger(input.update_id)||!Number.isSafeInteger(msg.chat?.id)||typeof msg.text!=='string'||msg.text.length>256){json(res,200,{});return true}
  const reply=recovery().message(input.update_id,msg.chat.id,msg.text);
  // Telegram supports invoking a Bot API method directly in the webhook reply.
  // Never send an access key or log message content.
  json(res,200,reply?{method:'sendMessage',chat_id:msg.chat.id,text:reply}:{});return true;
 }
 if(action==='status'&&req.method==='GET'){
  if(!principal||principal.profileScope){json(res,403,{error:'Unrestricted session required'});return true}
  json(res,200,{linked:recovery().linked(principal.id),bot:process.env.TELEGRAM_BOT_USERNAME});return true;
 }
 if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
 if(!req.headers.origin||!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return true}
 if(!authRequestAllowed(req,url.pathname)){json(res,429,{error:'Too many authentication requests'});return true}
 let input:Record<string,unknown>;try{input=await body(req,4096)}catch{json(res,400,{error:'Invalid request'});return true}
 const r=recovery();
 if(action==='redeem'){
  const result=r.redeem(input.username,input.code);if(!result){json(res,403,{error:'Invalid or expired recovery code'});return true}
  json(res,200,{username:result.account.username,key:result.key});return true;
 }
 if(!['start','confirm','unlink'].includes(action)){json(res,404,{error:'Not found'});return true}
 if(!principal||principal.profileScope||!isAuthorizedPrincipal(principal.id)||!consumeSensitiveAction(principal.id,principal.sessionId)){json(res,403,{error:'Fresh authentication required'});return true}
 if(action==='start'){
  const token=r.start(principal.id);if(!token){json(res,409,{error:'Link unavailable'});return true}
  json(res,201,{url:'https://t.me/'+process.env.TELEGRAM_BOT_USERNAME+'?start='+token});return true;
 }
 if(action==='confirm'){
  if(!r.confirm(principal.id,input.code)){json(res,403,{error:'Invalid or expired recovery code'});return true}
  json(res,200,{linked:true});return true;
 }
 r.unlink(principal.id);json(res,200,{linked:false});return true;
}
