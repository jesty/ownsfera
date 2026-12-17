import {createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {AccessKeyAccount} from './access-key-repository.js';
const LINK_TTL=600_000,CODE_TTL=300_000;
const code=()=>String(randomInt(100_000_000)).padStart(8,'0');
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const validToken=(token:unknown):token is string=>typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token);
const validCode=(value:unknown):value is string=>typeof value==='string'&&/^\d{8}$/.test(value);
type Link={principal:string;chat:string|null;code:string|null;until:number;code_until:number|null;attempts:number};
type Grant={generation:number;code:string;until:number;attempts:number};
type Policy={account(principal:string):AccessKeyAccount|null;lookup(username:unknown):AccessKeyAccount|null;reset(principal:string,generation:number):{key:string;account:AccessKeyAccount}|null};
export function createTelegramRecovery(db:DatabaseSync,secret:string,policy:Policy){
 if(secret.length<32)throw Error('Recovery secret required');
 db.exec(`CREATE TABLE IF NOT EXISTS telegram_recovery_links(token TEXT PRIMARY KEY,principal TEXT NOT NULL UNIQUE,chat TEXT,code TEXT,until INTEGER NOT NULL,code_until INTEGER,attempts INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS telegram_recovery_accounts(principal TEXT PRIMARY KEY,chat TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS telegram_recovery_grants(principal TEXT PRIMARY KEY,generation INTEGER NOT NULL,code TEXT NOT NULL,until INTEGER NOT NULL,attempts INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS telegram_recovery_updates(id INTEGER PRIMARY KEY,until INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS telegram_recovery_limits(chat TEXT PRIMARY KEY,until INTEGER NOT NULL,attempts INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS telegram_recovery_audit(id INTEGER PRIMARY KEY,principal TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL);`);
 const hmac=(kind:string,value:string)=>createHmac('sha256',secret).update('telegram-recovery\0'+kind+'\0'+value).digest('hex');
 const matches=(a:string,b:string)=>timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
 const atomic=<T>(fn:()=>T):T=>{if(db.isTransaction)return fn();db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
 const clean=(now:number)=>{for(const t of ['links','grants','updates','limits'])db.prepare('DELETE FROM telegram_recovery_'+t+' WHERE until<=?').run(now)};
 const audit=(principal:string,action:string,now:number)=>db.prepare('INSERT INTO telegram_recovery_audit(principal,action,at) VALUES(?,?,?)').run(principal,action,now);
 const linked=(principal:string)=>!!db.prepare('SELECT 1 FROM telegram_recovery_accounts WHERE principal=?').get(principal);
 return {
  linked,
  start(principal:string,now=Date.now()){
   return atomic(()=>{clean(now);if(!policy.account(principal)||linked(principal))return null;
    const token=randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM telegram_recovery_links WHERE principal=?').run(principal);
    db.prepare('INSERT INTO telegram_recovery_links VALUES(?,?,NULL,NULL,?,NULL,0)').run(digest(token),principal,now+LINK_TTL);
    return token;
   });
  },
  confirm(principal:string,value:unknown,now=Date.now()){
   if(!validCode(value))return false;
   return atomic(()=>{clean(now);const row=db.prepare('SELECT * FROM telegram_recovery_links WHERE principal=?').get(principal) as Link|undefined;
    if(!row?.chat||!row.code||!row.code_until||row.code_until<=now||row.attempts>=5||!policy.account(principal))return false;
    db.prepare('UPDATE telegram_recovery_links SET attempts=attempts+1 WHERE principal=?').run(principal);
    if(!matches(row.code,hmac('pair',principal+'\0'+value)))return false;
    if(db.prepare('INSERT OR IGNORE INTO telegram_recovery_accounts VALUES(?,?)').run(principal,row.chat).changes!==1)return false;
    db.prepare('DELETE FROM telegram_recovery_links WHERE principal=?').run(principal);audit(principal,'linked',now);return true;
   });
  },
  unlink(principal:string,now=Date.now()){atomic(()=>{db.prepare('DELETE FROM telegram_recovery_accounts WHERE principal=?').run(principal);db.prepare('DELETE FROM telegram_recovery_links WHERE principal=?').run(principal);db.prepare('DELETE FROM telegram_recovery_grants WHERE principal=?').run(principal);audit(principal,'unlinked',now)})},
  // The returned text is only sent to a verified private Telegram chat.
  message(update:number,chatId:number,text:string,now=Date.now()):string|null{
   return atomic(()=>{clean(now);
    if(!Number.isSafeInteger(update)||update<0||!Number.isSafeInteger(chatId)||chatId<=0)return null;
    if(Number(db.prepare('SELECT count(*) n FROM telegram_recovery_updates').get()?.n)>=50000)return null;
    if(db.prepare('INSERT OR IGNORE INTO telegram_recovery_updates VALUES(?,?)').run(update,now+172_800_000).changes!==1)return null;
    const chat=hmac('chat',String(chatId)),limit=db.prepare('SELECT attempts FROM telegram_recovery_limits WHERE chat=?').get(chat);
    if(Number(limit?.attempts??0)>=10)return null;
    db.prepare('INSERT INTO telegram_recovery_limits VALUES(?,?,1) ON CONFLICT(chat) DO UPDATE SET attempts=attempts+1').run(chat,now+LINK_TTL);
    const mapping=db.prepare('SELECT principal FROM telegram_recovery_accounts WHERE chat=?').get(chat),principal=String(mapping?.principal??'');
    const [command,token]=text.trim().split(/\s+/,2);
    if(command==='/start'&&validToken(token)){
     const link=db.prepare('SELECT * FROM telegram_recovery_links WHERE token=?').get(digest(token)) as Link|undefined;
     if(!link||link.chat||mapping||!policy.account(link.principal))return 'Link unavailable. Start again from ownsfera.';
     const pin=code();db.prepare('UPDATE telegram_recovery_links SET chat=?,code=?,code_until=min(until,?) WHERE token=? AND chat IS NULL').run(chat,hmac('pair',link.principal+'\0'+pin),now+CODE_TTL,digest(token));
     return 'Link code: '+pin+' (valid for 5 minutes or until the link expires). Enter it in ownsfera. Never share this code.';
    }
    if(command==='/recover'){
     const account=principal?policy.account(principal):null;
     if(!account)return 'No linked account. Link Telegram in ownsfera first.';
     const pin=code();db.prepare('INSERT OR REPLACE INTO telegram_recovery_grants VALUES(?,?,?,?,0)').run(principal,account.generation,hmac('recover',principal+'\0'+pin),now+CODE_TTL);
     return 'Recovery code: '+pin+' (valid for 5 minutes). Enter it in ownsfera. Never share this code.';
    }
    if(command==='/cancel'){db.prepare('DELETE FROM telegram_recovery_links WHERE chat=?').run(chat);if(principal)db.prepare('DELETE FROM telegram_recovery_grants WHERE principal=?').run(principal);return 'Pending codes cancelled.'}
    return 'ownsfera recovery bot. Use /recover to obtain a recovery code, /cancel to cancel pending codes, or start linking from your ownsfera account.';
   });
  },
  redeem(username:unknown,value:unknown,now=Date.now()){
   if(!validCode(value))return null;
   return atomic(()=>{clean(now);const account=policy.lookup(username);if(!account||!linked(account.principalId))return null;
    const principal=account.principalId,row=db.prepare('SELECT generation,code,until,attempts FROM telegram_recovery_grants WHERE principal=?').get(principal) as Grant|undefined;
    if(!row||row.attempts>=5||row.generation!==account.generation)return null;
    db.prepare('UPDATE telegram_recovery_grants SET attempts=attempts+1 WHERE principal=?').run(principal);
    if(!matches(row.code,hmac('recover',principal+'\0'+value)))return null;
    const result=policy.reset(principal,row.generation);db.prepare('DELETE FROM telegram_recovery_grants WHERE principal=?').run(principal);
    if(result)audit(principal,'recovered',now);return result;
   });
  }
 };
}
