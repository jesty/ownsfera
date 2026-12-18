import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createFamilyRecovery} from './modules/auth/family-recovery.js';
import {createAccessKeyRepository} from './modules/auth/access-key-repository.js';
const member='u_'+'a'.repeat(40),manager='u_'+'b'.repeat(40),stranger='u_'+'c'.repeat(40);
const secret='test-only-family-recovery-secret-1234567';
test('family recovery requires opt-in, current manager, communicated code and original browser token; reset is one-use',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const keys=createAccessKeyRepository(db),original=keys.enroll(member,'alice');assert.ok(original);
  let allowed=true,resets=0;
  const recovery=createFamilyRecovery(db,secret,{lookup:u=>u==='alice'?keys.find(member):null,canManage:(m,id)=>allowed&&m===manager&&id===member,reset:(id,generation)=>{resets++;return keys.rotate(id,generation)}});
  assert.equal(recovery.enabled(member),false);
  const decoy=recovery.request('missing',undefined,1000);assert.match(decoy.code,/^\d{8}$/);
  const disabled=recovery.request('alice',undefined,1000);
  assert.equal(recovery.approve(manager,'alice',disabled.code,1001),false);
  recovery.setEnabled(member,true);
  const a=recovery.request('alice',undefined,2000),b=recovery.request('alice',undefined,2001);
  assert.equal(recovery.approve(stranger,'alice',a.code,2002),false);
  assert.equal(recovery.approve(member,'alice',a.code,2002),false);
  assert.equal(recovery.approve(manager,'alice','invalid',2002),false);
  assert.equal(recovery.approve(manager,'alice',a.code,2002),true);
  assert.equal(recovery.approve(manager,'alice',a.code,2003),false);
  assert.equal(recovery.status(a.token,2004),'approved');
  assert.equal(recovery.status(b.token,2004),'waiting');
  assert.equal(recovery.redeem('bad',2004),null);
  assert.equal(recovery.redeem(b.token,2004),null);
  allowed=false;assert.equal(recovery.status(a.token,2004),'waiting');assert.equal(recovery.redeem(a.token,2004),null);
  allowed=true;
  const changed=recovery.redeem(a.token,2005);assert.ok(changed);
  assert.equal(keys.authenticate('alice',original.key),null);
  assert.ok(keys.authenticate('alice',changed.key));
  assert.equal(resets,1);assert.equal(db.prepare('SELECT manager FROM family_recovery_audit').get()?.manager,manager);assert.equal(recovery.redeem(a.token,2006),null);
  assert.equal(recovery.redeem(b.token,2006),null);
  const pending=recovery.request('alice',undefined,3000);
  recovery.setEnabled(member,false);
  assert.equal(recovery.approve(manager,'alice',pending.code,3001),false);
 }finally{db.close()}
});
test('requests expire or cancel, a new browser cannot invalidate another browser, repeated manager guesses are limited',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const keys=createAccessKeyRepository(db);keys.enroll(member,'alice');
  const recovery=createFamilyRecovery(db,secret,{lookup:u=>u==='alice'?keys.find(member):null,canManage:m=>m===manager,reset:(id,generation)=>keys.rotate(id,generation)});
  recovery.setEnabled(member,true);
  const first=recovery.request('alice',undefined,1000);
  const second=recovery.request('alice',first.token,1001);
  assert.equal(recovery.approve(manager,'alice',first.code,1002),false);
  recovery.cancel(second.token);
  assert.equal(recovery.approve(manager,'alice',second.code,1002),false);
  const third=recovery.request('alice',undefined,1003);
  assert.equal(recovery.approve(manager,'alice',third.code,1004),true);
  assert.equal(recovery.redeem(third.token,1004+300000),null);
  const fourth=recovery.request('alice',undefined,1005);
  for(let n=0;n<3;n++)recovery.approve(manager,'alice',String((Number(fourth.code)+n+1)%100000000).padStart(8,'0'),1006);
  assert.equal(recovery.approve(manager,'alice',fourth.code,1007),false);
  assert.equal(recovery.approve(manager,'alice',fourth.code,1005+900000),false);
  assert.equal(recovery.status(null),'waiting');
 }finally{db.close()}
});

test('approval diagnostics distinguish eligibility, expiry, replay, rotation and attempt limits without changing approval behavior',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const keys=createAccessKeyRepository(db);keys.enroll(member,'alice');
  const recovery=createFamilyRecovery(db,secret,{lookup:u=>keys.findUsername(u),canManage:(m,id)=>m===manager&&id===member,reset:(id,generation)=>keys.rotate(id,generation)});
  const approve=(code:string,now=1000,user='alice',actor=manager)=>recovery.approveDetailed(actor,user,code,now);
  assert.equal(approve('bad'),'invalid_code_format');
  assert.equal(approve('12345678',1000,'unknown'),'account_not_found_or_ineligible');
  assert.equal(approve('12345678'),'recovery_not_enabled');
  recovery.setEnabled(member,true);
  const a=recovery.request('alice',undefined,1000);
  assert.equal(approve(a.code,1001,'alice',member),'self_approval_forbidden');
  assert.equal(approve(a.code,1001,'alice',stranger),'manager_not_authorized');
  const bad=String((Number(a.code)+1)%100_000_000).padStart(8,'0');
  assert.equal(approve(bad,1001),'no_matching_request');
  assert.equal(approve(a.code,1002),'approved');
  assert.equal(approve(a.code,1003),'already_approved');
  const b=recovery.request('alice',undefined,1004);
  assert.ok(keys.rotate(member,1));
  assert.equal(approve(b.code,1005),'credential_changed');
  const c=recovery.request('alice',undefined,1006);
  assert.equal(approve(c.code,1007),'approved');
  assert.equal(approve(c.code,1008),'attempt_limit_reached');
  const d=recovery.request('alice',undefined,2_000_000);
  assert.equal(approve(d.code,2_900_000),'request_expired');
  assert.equal(approve(d.code,2_900_001),'no_matching_request');
 }finally{db.close()}
});
