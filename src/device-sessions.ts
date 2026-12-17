/** Auditable, revocable browser sessions, distinct from WebAuthn credentials. */
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,mkdirSync,renameSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import type {IncomingMessage} from 'node:http';
import type {DatabaseSync} from 'node:sqlite';
import {ROOT} from './multi-store.js';
import {database,storageReady} from './sqlite-store.js';
import {createSqliteSessionLedger,type SessionLedger,type SessionRecord} from './modules/auth/session-ledger.js';
export type {SessionRecord} from './modules/auth/session-ledger.js';

const path=join(ROOT,'shared','device-sessions.json');
const LIMIT=1500;
const IDLE_MS=7*86400_000;
export const ACCESS_SESSION_MS=400*86400_000;
const ROTATION_MS=86400_000;
const ACCESS_SESSION_LIMIT=8;
function usable(x:SessionRecord,now=Date.now()){return !x.revokedAt&&x.expiresAt>now&&now-Date.parse(x.lastSeenAt)<(x.provider==='access-key'?ACCESS_SESSION_MS:IDLE_MS)}
type LegacyData={sessions:SessionRecord[];legacyBlocks?:string[]};
function readLegacy():LegacyData{
 try{
  const parsed=JSON.parse(readFileSync(path,'utf8'));
  if(!Array.isArray(parsed?.sessions))throw Error('Invalid device session storage');
  return parsed;
 }catch(e){
  if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;
  return {sessions:[]};
 }
}
// Compatibility for callers without initialized storage (isolated tests and
// legacy entry points). Production always opens SQLite before serving requests.
let saved:LegacyData|undefined;
function legacyLedger():SessionLedger{
 const state=()=>saved??=readLegacy();
 const clone=(r:SessionRecord|undefined)=>r?structuredClone(r):undefined;
 return {
  get:id=>clone(state().sessions.find(r=>r.id===id)),
  legacy:hash=>clone(state().sessions.find(r=>r.legacyHash===hash)),
  token:hash=>clone(state().sessions.find(r=>r.tokenHash===hash)),
  list:userId=>structuredClone(state().sessions.filter(r=>r.userId===userId)),
  put:record=>{const rows=state().sessions;const index=rows.findIndex(r=>r.id===record.id);if(index<0)rows.push(record);else rows[index]=record},
  remove:id=>{state().sessions=state().sessions.filter(r=>r.id!==id)},
  count:()=>state().sessions.length,
  expired:before=>structuredClone(state().sessions.filter(r=>r.expiresAt<before)),
  blockLegacy:userId=>{const data=state();data.legacyBlocks=[...new Set([...(data.legacyBlocks??[]),userId])]},
  legacyBlocked:userId=>state().legacyBlocks?.includes(userId)??false,
  atomic:fn=>{
   const before=structuredClone(state());
   try{
    const result=fn();
    mkdirSync(dirname(path),{recursive:true,mode:0o700});
    const temp=path+'.'+process.pid+'.'+randomBytes(6).toString('hex')+'.tmp';
    writeFileSync(temp,JSON.stringify({version:1,...state()},null,2),{mode:0o600,flag:'wx'});
    renameSync(temp,path);
    return result;
   }catch(e){saved=before;throw e}
  }
 };
}
let lastDb:DatabaseSync|undefined;
let sqlite:SessionLedger|undefined;
function ledger():SessionLedger{
 if(!storageReady())return legacyLedger();
 const db=database();
 if(lastDb!==db||!sqlite){
  // The marker and import are committed together; the source file is kept as
  // a backup and never read again once SQLite has become authoritative.
  sqlite=createSqliteSessionLedger(db,readLegacy);
  lastDb=db;
 }
 return sqlite;
}
export function initializeSessionStorage(){if(storageReady())ledger()}
export function clientSummary(agent:string|undefined){
 const ua=String(agent||'').slice(0,600);
 const os=/Android/i.test(ua)?'Android':/iPhone/i.test(ua)?'iPhone':/iPad/i.test(ua)?'iPad':/Mac OS X/i.test(ua)?'Mac':/Windows/i.test(ua)?'Windows':/Linux/i.test(ua)?'Linux':'Device';
 const browser=/Edg\//i.test(ua)?'Edge':/Firefox\//i.test(ua)?'Firefox':/Chrome\//i.test(ua)?'Chrome':/Safari\//i.test(ua)?'Safari':'Browser';
 return os+' · '+browser;
}
const tokenDigest=(token:string)=>createHash('sha256').update(token).digest('hex');
const generateToken=()=> 'os_s_'+randomBytes(32).toString('base64url');
function validAccessToken(token:string){
 if(!/^os_s_[A-Za-z0-9_-]{43}$/.test(token))return false;
 return Buffer.from(token.slice(5),'base64url').toString('base64url')===token.slice(5);
}
function makeSession(l:SessionLedger,userId:string,provider:string,req:IncomingMessage,expiresAt:number,credentialId?:string,legacyHash?:string):SessionRecord{
 const now=new Date().toISOString(),client=clientSummary(req.headers['user-agent']);
 const record:SessionRecord={id:randomBytes(24).toString('base64url'),userId,provider,credentialId,name:client,client,createdAt:now,lastSeenAt:now,expiresAt,...(legacyHash?{legacyHash}:{})};
 if(l.count()>=LIMIT){
  for(const old of l.expired(Date.now()-30*86400_000)){l.remove(old.id);if(l.count()<LIMIT)break}
  if(l.count()>=LIMIT)throw Error('Device session limit reached. Revoke an old session before signing in.');
 }
 l.put(record);
 return record;
}
export function newSession(userId:string,provider:string,req:IncomingMessage,expiresAt:number,credentialId?:string,legacyHash?:string):SessionRecord{
 const l=ledger();return l.atomic(()=>makeSession(l,userId,provider,req,expiresAt,credentialId,legacyHash));
}
/** Call only with an already verified unrestricted principal. */
export function newAccessSession(userId:string,username:string,req:IncomingMessage){
 if(!storageReady())throw Error('Persistent session storage required');
 const l=ledger();
 return l.atomic(()=>{
  const now=Date.now();
  const active=l.list(userId).filter(r=>usable(r,now)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
  for(const old of active.slice(0,Math.max(0,active.length-ACCESS_SESSION_LIMIT+1))){old.revokedAt=new Date(now).toISOString();l.put(old)}
  const record=makeSession(l,userId,'access-key',req,now+ACCESS_SESSION_MS);
  const token=generateToken();
  record.tokenHash=tokenDigest(token);record.tokenIssuedAt=now;record.accountName=username;
  l.put(record);return {record,token};
 });
}
/** A stale token never authenticates or clears a successor cookie. */
export function resolveAccessSession(token:string,rotate:boolean,now=Date.now()):{record:SessionRecord;replacement?:string}|null{
 if(!storageReady()||!validAccessToken(token))return null;
 const l=ledger(),hash=tokenDigest(token);
 const record=l.token(hash);
 if(!record||record.provider!=='access-key'||!usable(record,now)||!record.accountName||record.tokenIssuedAt===undefined)return null;
 const due=rotate&&now-record.tokenIssuedAt>=ROTATION_MS;
 if(!due&&now-Date.parse(record.lastSeenAt)<=30*60_000)return {record};
 return l.atomic(()=>{
  const current=l.token(hash);
  if(!current||!usable(current,now)||current.tokenIssuedAt===undefined)return null;
  current.lastSeenAt=new Date(now).toISOString();
  if(rotate&&now-current.tokenIssuedAt>=ROTATION_MS){
   const replacement=generateToken();
   current.tokenHash=tokenDigest(replacement);current.tokenIssuedAt=now;current.expiresAt=now+ACCESS_SESSION_MS;
   l.put(current);return {record:current,replacement};
  }
  l.put(current);return {record:current};
 });
}
export function legacySession(userId:string,token:string,provider:string,req:IncomingMessage,expiresAt:number,credentialId?:string):SessionRecord|null{
 const l=ledger(),hash=createHash('sha256').update(token).digest('hex');
 // Older cookies without a session ID cannot create a new record after a
 // global revocation, even if they had never previously been seen.
 if(l.legacyBlocked(userId))return null;
 const old=l.legacy(hash);
 if(old)return old.userId!==userId?null:activeSession(userId,old.id);
 return l.atomic(()=>{
  if(l.legacyBlocked(userId))return null;
  const existing=l.legacy(hash);
  if(existing)return existing.userId===userId&&usable(existing)?existing:null;
  return makeSession(l,userId,provider,req,expiresAt,credentialId,hash);
 });
}
export function activeSession(userId:string,id:string):SessionRecord|null{
 if(!/^[a-zA-Z0-9_-]{32}$/.test(id))return null;
 const l=ledger(),record=l.get(id);
 if(!record||record.userId!==userId||!usable(record))return null;
 const now=Date.now();
 if(now-Date.parse(record.lastSeenAt)<=30*60_000)return record;
 return l.atomic(()=>{
  const current=l.get(id);
  if(!current||current.userId!==userId||!usable(current,now))return null;
  current.lastSeenAt=new Date(now).toISOString();l.put(current);return current;
 });
}
export function listSessions(userId:string,currentId?:string){
 return ledger().list(userId).filter(x=>usable(x))
  .sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))
  .map(x=>({id:x.id,name:x.name,client:x.client,provider:x.provider,createdAt:x.createdAt,lastSeenAt:x.lastSeenAt,current:x.id===currentId,usesPasskey:!!x.credentialId}));
}
export function renameSession(userId:string,id:string,name:string){
 const trimmed=name.trim();
 if(!trimmed||trimmed.length>60)throw Error('Choose a session name of at most 60 characters');
 const l=ledger();
 return l.atomic(()=>{
  const record=l.get(id);
  if(!record||record.userId!==userId||!usable(record))throw Error('Active session not found');
  record.name=trimmed;l.put(record);return {id:record.id,name:trimmed};
 });
}
export function revokeSession(userId:string,id:string,currentId?:string){
 if(id===currentId)throw Error('You cannot revoke the session you are using. Sign out instead.');
 const l=ledger();
 return l.atomic(()=>{
  const record=l.get(id);
  if(!record||record.userId!==userId||!usable(record))throw Error('Session not found');
  record.revokedAt=new Date().toISOString();l.put(record);return true;
 });
}
export function revokeCurrentSession(userId:string,id?:string){
 if(!id)return;
 const l=ledger();l.atomic(()=>{const r=l.get(id);if(r&&r.userId===userId&&!r.revokedAt){r.revokedAt=new Date().toISOString();l.put(r)}});
}
function revokeMatching(userId:string,match:(r:SessionRecord)=>boolean,blockLegacy:boolean){
 const l=ledger();return l.atomic(()=>{
  const now=new Date().toISOString();let count=0;
  if(blockLegacy)l.blockLegacy(userId);
  for(const r of l.list(userId))if(!r.revokedAt&&match(r)){r.revokedAt=now;l.put(r);count++}
  return count;
 });
}
export function revokeCredentialSessions(userId:string,credentialId:string){revokeMatching(userId,r=>r.credentialId===credentialId,false)}
export function revokeOtherSessions(userId:string,currentId:string){return revokeMatching(userId,r=>r.id!==currentId,true)}
/** Also blocks previously unseen signed cookies without a session ID. */
export function revokeAllSessions(userId:string){return revokeMatching(userId,()=>true,true)}

const confirmations=new Map<string,number>();
export function confirmSensitiveAction(userId:string,id:string){if(!activeSession(userId,id))throw Error('Session expired');const now=Date.now();for(const [key,until] of confirmations)if(until<=now)confirmations.delete(key);if(confirmations.size>=1500)throw Error('Too many confirmations');confirmations.set(id,now+120000)}
export function consumeSensitiveAction(userId:string,id?:string){if(!id||!activeSession(userId,id))return false;const until=confirmations.get(id)||0;confirmations.delete(id);return until>Date.now()}
export function pushSessionValid(userId:string,id:string){const record=ledger().get(id);return !!record&&record.userId===userId&&usable(record)}
export function deleteDemoSessions(id:string){const l=ledger();l.atomic(()=>{for(const r of l.list(id))l.remove(r.id)})}
