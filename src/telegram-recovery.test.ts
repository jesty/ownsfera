import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createTelegramRecovery} from './modules/auth/telegram-recovery.js';
import {createAccessKeyRepository} from './modules/auth/access-key-repository.js';
const uid='u_'+'a'.repeat(40),other='u_'+'b'.repeat(40),secret='test-only-telegram-recovery-secret-1234567';
const pin=(message:string|null)=>{assert.ok(message);const value=message.match(/\b\d{8}\b/)?.[0];assert.ok(value);return value};
test('Telegram links require account confirmation, are unique, recover once, expire and unlink',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const keys=createAccessKeyRepository(db),original=keys.enroll(uid,'alice');assert.ok(original);keys.enroll(other,'bob');
  const policy={account:(id:string)=>keys.find(id),lookup:(name:unknown)=>keys.findUsername(name),reset:(id:string,generation:number)=>keys.rotate(id,generation)};
  let r=createTelegramRecovery(db,secret,policy);
  assert.equal(r.start('missing'),null);
  const token=r.start(uid,1000);assert.ok(token);
  assert.equal(r.message(1,111,'/recover',1000),'No linked account. Link Telegram in ownsfera first.');
  assert.equal(r.message(2,111,'/help',1000)?.startsWith('ownsfera'),true);
  const pair=pin(r.message(3,111,'/start '+token,1001));
  assert.equal(r.message(3,111,'/start '+token,1001),null);
  assert.equal(r.confirm(other,pair,1002),false);assert.equal(r.confirm(uid,'x',1002),false);
  assert.equal(r.confirm(uid,String((Number(pair)+1)%100000000).padStart(8,'0'),1002),false);
  // New service instance simulates process restart with persisted tables.
  r=createTelegramRecovery(db,secret,policy);
  assert.equal(r.confirm(uid,pair,1003),true);assert.equal(r.linked(uid),true);assert.equal(r.start(uid,1004),null);
  assert.equal(r.confirm(uid,pair,1004),false);
  const otherToken=r.start(other,1004);assert.ok(otherToken);
  assert.match(r.message(4,111,'/start '+otherToken,1005)||'',/unavailable/);
  const recovery=pin(r.message(5,111,'/recover',1006));
  assert.equal(r.redeem('bob',recovery,1007),null);
  const changed=r.redeem('alice',recovery,1008);assert.ok(changed);
  assert.equal(keys.authenticate('alice',original.key),null);assert.ok(keys.authenticate('alice',changed.key));
  assert.equal(r.redeem('alice',recovery,1009),null);
  const expired=pin(r.message(6,111,'/recover',1010));assert.equal(r.redeem('alice',expired,301010),null);
  const locked=pin(r.message(7,111,'/recover',301011));for(let i=1;i<=5;i++)assert.equal(r.redeem('alice',String((Number(locked)+i)%100000000).padStart(8,'0'),301012),null);
  assert.equal(r.redeem('alice',locked,301013),null);
  const cancelled=pin(r.message(8,111,'/recover',301014));assert.match(r.message(9,111,'/cancel',301015)||'',/cancelled/);
  assert.equal(r.redeem('alice',cancelled,301016),null);
  const last=pin(r.message(10,111,'/recover',301017));
  r.unlink(uid,301018);assert.equal(r.linked(uid),false);assert.equal(r.redeem('alice',last,301019),null);
  assert.equal(db.prepare('SELECT count(*) n FROM telegram_recovery_audit').get()?.n,3);
  assert.equal(r.message(-1,111,'/recover',301019),null);
 }finally{db.close()}
});
