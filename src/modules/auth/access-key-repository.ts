import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

export type AccessKeyAccount={principalId:string;username:string;generation:number};
type StoredAccount={principal_id:string;username:string;generation:number;digest:Uint8Array};
const DUMMY_DIGEST=Buffer.alloc(32);
const principalPattern=/^u_[a-f0-9]{40}$/;

export function normalizeAccessUsername(value:unknown):string|null{
 if(typeof value!=='string'||value.length>128)return null;
 const name=value.trim();
 return /^[A-Za-z0-9][A-Za-z0-9_.-]{2,31}$/.test(name)?name.toLowerCase():null;
}
function digest(value:string){return createHash('sha256').update(value,'utf8').digest()}
function validKey(value:unknown):value is string{
 if(typeof value!=='string'||!/^os_[A-Za-z0-9_-]{43}$/.test(value))return false;
 const bytes=Buffer.from(value.slice(3),'base64url');
 return bytes.length===32&&bytes.toString('base64url')===value.slice(3);
}
export function generateAccessKey(){
 const key='os_'+randomBytes(32).toString('base64url');
 return {key,digest:digest(key)};
}
function account(row:StoredAccount):AccessKeyAccount{
 return {principalId:row.principal_id,username:row.username,generation:row.generation};
}

/**
 * Credential persistence for the existing SQLite database, with no HTTP or
 * session side effects. Callers must authorize enrollment and rotation using
 * the unrestricted principal, rate limit verification, and coordinate session
 * revocation in the same transaction before exposing these operations.
 */
export function createAccessKeyRepository(db:DatabaseSync){
 db.exec(`CREATE TABLE IF NOT EXISTS access_key_credentials(
  principal_id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE,
  digest BLOB NOT NULL CHECK(length(digest)=32),
  generation INTEGER NOT NULL CHECK(generation>=1)
 )`);
 const byUsername=db.prepare('SELECT principal_id,username,digest,generation FROM access_key_credentials WHERE username=?');
 const byPrincipal=db.prepare('SELECT principal_id,username,digest,generation FROM access_key_credentials WHERE principal_id=?');
 const insert=db.prepare('INSERT OR IGNORE INTO access_key_credentials(principal_id,username,digest,generation) VALUES(?,?,?,1)');
 const update=db.prepare('UPDATE access_key_credentials SET digest=?,generation=generation+1 WHERE principal_id=? AND generation=?');

 return {
  findUsername(value:unknown):AccessKeyAccount|null{
   const username=normalizeAccessUsername(value);const row=username?byUsername.get(username) as StoredAccount|undefined:undefined;
   return row?account(row):null;
  },
  find(principalId:string):AccessKeyAccount|null{
   const row=byPrincipal.get(principalId) as StoredAccount|undefined;
   return row?account(row):null;
  },
  enroll(principalId:string,value:unknown):{account:AccessKeyAccount;key:string}|null{
   const username=normalizeAccessUsername(value);
   if(!principalPattern.test(principalId)||!username)return null;
   const secret=generateAccessKey();
   if(insert.run(principalId,username,secret.digest).changes!==1)return null;
   return {account:{principalId,username,generation:1},key:secret.key};
  },
  // Used only by the two-step bootstrap flow after verifying a server-issued key.
  enrollDigest(principalId:string,value:unknown,hash:Buffer):AccessKeyAccount|null{
   const username=normalizeAccessUsername(value);
   if(!principalPattern.test(principalId)||!username||hash.length!==32)return null;
   if(insert.run(principalId,username,hash).changes!==1)return null;
   return {principalId,username,generation:1};
  },
  authenticate(value:unknown,key:unknown):AccessKeyAccount|null{
   const username=normalizeAccessUsername(value);
   const canonical=validKey(key);
   const row=username?byUsername.get(username) as StoredAccount|undefined:undefined;
   const matches=timingSafeEqual(canonical?digest(key):DUMMY_DIGEST,row?Buffer.from(row.digest):DUMMY_DIGEST);
   return row&&canonical&&matches?account(row):null;
  },
  // Compare-and-swap prevents a stale grant from replacing a newer credential.
  // Caller must include grant consumption and session revocation in its transaction.
  rotate(principalId:string,generation:number):{account:AccessKeyAccount;key:string}|null{
   if(!Number.isSafeInteger(generation)||generation<1||generation>=Number.MAX_SAFE_INTEGER)return null;
   const secret=generateAccessKey();
   if(update.run(secret.digest,principalId,generation).changes!==1)return null;
   const row=byPrincipal.get(principalId) as StoredAccount;
   return {account:account(row),key:secret.key};
  }
 };
}
