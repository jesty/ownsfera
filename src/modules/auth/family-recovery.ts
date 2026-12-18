import {createHash,createHmac,randomBytes,randomInt} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {AccessKeyAccount} from './access-key-repository.js';
const REQUEST_TTL=15*60_000,APPROVED_TTL=5*60_000,MAX_PENDING=4096,MAX_ATTEMPTS=5;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const validToken=(token:unknown):token is string=>typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token)&&Buffer.from(token,'base64url').toString('base64url')===token;
type RequestRow={token:string;target:string;generation:number;expires:number;approved_by:string|null;approved_until:number|null};
export type FamilyRecoveryApproval='approved'|'invalid_code_format'|'account_not_found_or_ineligible'|'recovery_not_enabled'|'self_approval_forbidden'|'manager_not_authorized'|'attempt_limit_reached'|'no_matching_request'|'request_expired'|'already_approved'|'credential_changed'|'request_unavailable';
export type FamilyRecoveryPolicy={
 lookup(username:unknown):AccessKeyAccount|null;
 canManage(manager:string,target:string):boolean;
 reset(principalId:string,generation:number):{key:string;account:AccessKeyAccount}|null;
};
/** No notification or pending-inbox interface exists. The only approval path
 * requires a code communicated out of band and current manager authorization. */
export function createFamilyRecovery(db:DatabaseSync,secret:string,policy:FamilyRecoveryPolicy){
 if(secret.length<32)throw Error('Recovery secret required');
 db.exec(`CREATE TABLE IF NOT EXISTS family_recovery_optin(principal TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS family_recovery_optout(principal TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS family_recovery_requests(token TEXT PRIMARY KEY,target TEXT NOT NULL,generation INTEGER NOT NULL,code TEXT NOT NULL,expires INTEGER NOT NULL,approved_by TEXT,approved_until INTEGER,UNIQUE(target,code));
 CREATE INDEX IF NOT EXISTS family_recovery_expiry ON family_recovery_requests(expires);
 CREATE TABLE IF NOT EXISTS family_recovery_attempts(manager TEXT NOT NULL,target TEXT NOT NULL,until INTEGER NOT NULL,attempts INTEGER NOT NULL,PRIMARY KEY(manager,target));
 CREATE TABLE IF NOT EXISTS family_recovery_audit(id INTEGER PRIMARY KEY,target TEXT NOT NULL,manager TEXT NOT NULL,at INTEGER NOT NULL);`);
 const codeDigest=(target:string,code:string)=>createHmac('sha256',secret).update('family-recovery\0'+target+'\0'+code).digest('hex');
 // The legacy opt-in table cannot distinguish an explicit disable from no
 // prior choice. Default to enabled, and persist explicit disables separately.
 const isEnabled=(id:string)=>!db.prepare('SELECT 1 FROM family_recovery_optout WHERE principal=?').get(id);
 const clean=(now:number)=>{db.prepare('DELETE FROM family_recovery_requests WHERE expires<=? OR (approved_until IS NOT NULL AND approved_until<=?)').run(now,now);db.prepare('DELETE FROM family_recovery_attempts WHERE until<=?').run(now)};
 const atomic=<T>(fn:()=>T):T=>{if(db.isTransaction)return fn();db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
 const row=(token:string)=>db.prepare('SELECT token,target,generation,expires,approved_by,approved_until FROM family_recovery_requests WHERE token=?').get(digest(token)) as RequestRow|undefined;
 function approveDetailed(manager:string,username:unknown,code:unknown,now=Date.now()):FamilyRecoveryApproval{
  if(typeof code!=='string'||!/^\d{8}$/.test(code))return 'invalid_code_format';
  return atomic(()=>{
   const account=policy.lookup(username);
   // Inspect only an eligible account's matching request before cleanup, so
   // an expired row can be distinguished from an absent/previously purged row.
   const rejection=!account?'account_not_found_or_ineligible':!isEnabled(account.principalId)?'recovery_not_enabled':manager===account.principalId?'self_approval_forbidden':!policy.canManage(manager,account.principalId)?'manager_not_authorized':null;
   const pending=account&&!rejection?db.prepare('SELECT generation,expires,approved_by,approved_until FROM family_recovery_requests WHERE target=? AND code=?').get(account.principalId,codeDigest(account.principalId,code)) as Pick<RequestRow,'generation'|'expires'|'approved_by'|'approved_until'>|undefined:undefined;
   clean(now);
   if(rejection||!account)return rejection??'account_not_found_or_ineligible';
   const target=account.principalId;
   const attempt=db.prepare('SELECT attempts FROM family_recovery_attempts WHERE manager=? AND target=?').get(manager,target);
   if(Number(attempt?.attempts??0)>=MAX_ATTEMPTS)return 'attempt_limit_reached';
   db.prepare('INSERT INTO family_recovery_attempts VALUES(?,?,?,1) ON CONFLICT(manager,target) DO UPDATE SET attempts=attempts+1').run(manager,target,now+REQUEST_TTL);
   if(!pending)return 'no_matching_request';
   if(pending.expires<=now||(pending.approved_until!==null&&pending.approved_until<=now))return 'request_expired';
   if(pending.approved_by!==null)return 'already_approved';
   if(pending.generation!==account.generation)return 'credential_changed';
   const updated=db.prepare('UPDATE family_recovery_requests SET approved_by=?,approved_until=min(expires,?) WHERE target=? AND code=? AND generation=? AND approved_by IS NULL AND expires>?').run(manager,now+APPROVED_TTL,target,codeDigest(target,code),account.generation,now);
   return updated.changes===1?'approved':'request_unavailable';
  });
 }
 return {
  enabled:isEnabled,
  // Caller requires a fresh proof from the member, never from their manager.
  setEnabled(principal:string,enabled:boolean){atomic(()=>{
   if(enabled){
    db.prepare('DELETE FROM family_recovery_optout WHERE principal=?').run(principal);
    // Retain explicit opt-ins for safe downgrade to the old opt-in policy.
    db.prepare('INSERT OR IGNORE INTO family_recovery_optin VALUES(?)').run(principal);
   }else{
    db.prepare('INSERT OR IGNORE INTO family_recovery_optout VALUES(?)').run(principal);
    db.prepare('DELETE FROM family_recovery_optin WHERE principal=?').run(principal);
    db.prepare('DELETE FROM family_recovery_requests WHERE target=?').run(principal);
   }
  })},
  request(username:unknown,previousToken?:unknown,now=Date.now()){
   const token=randomBytes(32).toString('base64url'),code=String(randomInt(100_000_000)).padStart(8,'0');
   atomic(()=>{
    clean(now);
    if(validToken(previousToken))db.prepare('DELETE FROM family_recovery_requests WHERE token=?').run(digest(previousToken));
    const account=policy.lookup(username);
    if(!account||!isEnabled(account.principalId))return;
    if(Number(db.prepare('SELECT count(*) AS n FROM family_recovery_requests').get()?.n)>=MAX_PENDING)return;
    // Collisions are vanishingly rare; a decoy-looking response is always
    // returned, including if capacity is reached or the username is unknown.
    db.prepare('INSERT OR IGNORE INTO family_recovery_requests VALUES(?,?,?,?,?,NULL,NULL)').run(digest(token),account.principalId,account.generation,codeDigest(account.principalId,code),now+REQUEST_TTL);
   });
   return {token,code,expires:now+REQUEST_TTL};
  },
  approveDetailed,
  approve(manager:string,username:unknown,code:unknown,now=Date.now()){return approveDetailed(manager,username,code,now)==='approved'},
  status(token:unknown,now=Date.now()){
   if(!validToken(token))return 'waiting';
   const request=row(token);
   return request?.approved_by&&request.approved_until!>now&&request.expires>now&&isEnabled(request.target)&&policy.canManage(request.approved_by,request.target)?'approved':'waiting';
  },
  cancel(token:unknown){if(validToken(token))db.prepare('DELETE FROM family_recovery_requests WHERE token=?').run(digest(token))},
  redeem(token:unknown,now=Date.now()){
   if(!validToken(token))return null;
   return atomic(()=>{
    clean(now);
    const request=row(token);
    if(!request?.approved_by||!request.approved_until||request.approved_until<=now||request.expires<=now||!isEnabled(request.target)||!policy.canManage(request.approved_by,request.target))return null;
    const result=policy.reset(request.target,request.generation);
    if(result)db.prepare('INSERT INTO family_recovery_audit(target,manager,at) VALUES(?,?,?)').run(request.target,request.approved_by,now);
    db.prepare('DELETE FROM family_recovery_requests WHERE target=?').run(request.target);
    return result;
   });
  }
 };
}
