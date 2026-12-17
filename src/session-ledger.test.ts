import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import {createSqliteSessionLedger,type SessionRecord} from './modules/auth/session-ledger.js';

const a='u_'+'a'.repeat(40),b='u_'+'b'.repeat(40);
const now=Date.now();
function row(id:string,userId=a,extra:Partial<SessionRecord>={}):SessionRecord{
 return {id,userId,provider:'passkey',name:'Device',client:'Browser',createdAt:new Date(now).toISOString(),lastSeenAt:new Date(now).toISOString(),expiresAt:now+60000,...extra};
}
test('migration imports active and revoked rows once and never resurrects old records',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const first=createSqliteSessionLedger(db,()=>({sessions:[row('a'),row('b',b,{legacyHash:'legacy',revokedAt:new Date(now).toISOString()})],legacyBlocks:[b]}));
  assert.equal(first.count(),2);
  assert.equal(first.get('a')?.userId,a);
  assert.ok(first.legacy('legacy')?.revokedAt);
  assert.equal(first.legacy('missing'),undefined);
  assert.ok(first.legacyBlocked(b));
  assert.equal(first.legacyBlocked(a),false);
  first.remove('a');
  const second=createSqliteSessionLedger(db,()=>{throw Error('Do not re-import')});
  assert.equal(second.count(),1);
  assert.equal(second.get('a'),undefined);
  assert.equal(second.list(a).length,0);
  assert.equal(second.expired(now).length,0);
  second.put(row('c',a,{expiresAt:now-1}));
  assert.deepEqual(second.expired(now).map(r=>r.id),['c']);
  assert.throws(()=>second.put(row('c',b)),/ownership/);
 }finally{db.close()}
});
test('session mutations can join a credential transaction, roll back and persist across connections',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ownsfera-ledger-'));
 const path=join(dir,'sessions.db');
 const db=new DatabaseSync(path),other=new DatabaseSync(path);
 try{
  const l=createSqliteSessionLedger(db,()=>({sessions:[row('a')]}));
  const observer=createSqliteSessionLedger(other,()=>({sessions:[]}));
  assert.throws(()=>l.atomic(()=>{l.blockLegacy(a);l.remove('a');throw Error('rollback')}),/rollback/);
  assert.equal(observer.legacyBlocked(a),false);
  assert.ok(observer.get('a'));
  db.exec('BEGIN IMMEDIATE');
  l.atomic(()=>{l.blockLegacy(a);l.put(row('a',a,{revokedAt:'revoked'}))});
  db.exec('COMMIT');
  assert.equal(observer.get('a')?.revokedAt,'revoked');
  assert.ok(observer.legacyBlocked(a));
 }finally{other.close();db.close();rmSync(dir,{recursive:true,force:true})}
});
test('actual device APIs use SQLite, enforce ownership and globally revoke unseen legacy cookies',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ownsfera-session-integration-'));
 process.env.WATCH_DATA_DIR=dir;
 const storage=await import('./sqlite-store.js');
 const sessions=await import('./device-sessions.js');
 const req={headers:{'user-agent':'Android Chrome'}} as unknown as IncomingMessage;
 mkdirSync(join(dir,'shared'),{recursive:true});
 const legacy=row('z'.repeat(32),a);
 writeFileSync(join(dir,'shared','device-sessions.json'),JSON.stringify({sessions:[legacy]}));
 await storage.openStorage(dir);
 try{
  assert.ok(sessions.activeSession(a,legacy.id));
  const one=sessions.newSession(a,'passkey',req,now+60000,'first');
  const two=sessions.newSession(a,'passkey',req,now+60000,'second');
  const other=sessions.newSession(b,'passkey',req,now+60000);
  assert.equal(sessions.activeSession(b,one.id),null);
  assert.equal(sessions.activeSession(a,'invalid'),null);
  assert.equal(sessions.renameSession(a,one.id,' Laptop ').name,'Laptop');
  assert.throws(()=>sessions.renameSession(b,one.id,'other'),/not found/i);
  assert.throws(()=>sessions.renameSession(a,one.id,''),/name/i);
  assert.throws(()=>sessions.revokeSession(a,one.id,one.id),/cannot revoke/i);
  assert.throws(()=>sessions.revokeSession(b,one.id),/not found/i);
  sessions.confirmSensitiveAction(a,one.id);
  assert.equal(sessions.consumeSensitiveAction(a,one.id),true);
  assert.equal(sessions.consumeSensitiveAction(a,one.id),false);
  sessions.revokeCredentialSessions(a,'second');
  assert.equal(sessions.activeSession(a,two.id),null);
  const old=sessions.legacySession(a,'old','passkey',req,now+60000);
  assert.ok(old);
  assert.equal(sessions.legacySession(a,'old','passkey',req,now+60000)?.id,old.id);
  assert.equal(sessions.legacySession(b,'old','passkey',req,now+60000),null);
  assert.equal(sessions.revokeOtherSessions(a,one.id),2);
  assert.equal(sessions.legacySession(a,'unseen','passkey',req,now+60000),null);
  assert.ok(sessions.pushSessionValid(a,one.id));
  assert.equal(sessions.revokeAllSessions(a),1);
  assert.equal(sessions.pushSessionValid(a,one.id),false);
  assert.ok(sessions.activeSession(b,other.id));
  assert.equal(sessions.listSessions(a).length,0);
  sessions.revokeCurrentSession(b,other.id);
  assert.equal(sessions.activeSession(b,other.id),null);
  sessions.deleteDemoSessions(b);
 }finally{storage.closeStorage();rmSync(dir,{recursive:true,force:true})}
});
