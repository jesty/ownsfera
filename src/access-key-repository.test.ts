import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAccessKeyRepository,normalizeAccessUsername} from './modules/auth/access-key-repository.js';

const alice='u_'+'a'.repeat(40);
const bob='u_'+'b'.repeat(40);

test('usernames are normalized without accepting confusable or oversized names',()=>{
 assert.equal(normalizeAccessUsername(' Alice_1 '),'alice_1');
 for(const name of [null,123,'ab','a b','a/b','Ａlice','Karl','.'.repeat(3),'x'.repeat(33),'x'.repeat(129)])assert.equal(normalizeAccessUsername(name),null);
});

test('enrollment preserves principal IDs, checks both uniqueness constraints and stores only a digest',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const keys=createAccessKeyRepository(db);
  assert.equal(keys.find(alice),null);
  assert.equal(keys.enroll('invalid','alice'),null);
  assert.equal(keys.enroll(alice,'a'),null);
  const a=keys.enroll(alice,'Alice');
  assert.ok(a);
  assert.match(a.key,/^os_[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(a.key.slice(3),'base64url').length,32);
  assert.deepEqual(a.account,{principalId:alice,username:'alice',generation:1});
  assert.equal(keys.enroll(bob,'ALICE'),null);
  assert.equal(keys.enroll(alice,'another'),null);
  const b=keys.enroll(bob,'bob');assert.ok(b);
  assert.notEqual(a.key,b.key);
  assert.deepEqual(keys.find(alice),a.account);
  assert.deepEqual(keys.authenticate(' ALICE ',a.key),a.account);
  assert.equal(keys.authenticate('alice',b.key),null);
  assert.equal(keys.authenticate('unknown',a.key),null);
  assert.equal(keys.authenticate(null,a.key),null);
  for(const key of [null,123,'',a.key+'=',a.key+'\n','os_'+'a'.repeat(43)])assert.equal(keys.authenticate('alice',key),null);
  const rows=db.prepare('SELECT * FROM access_key_credentials').all();
  assert.equal(rows.length,2);
  assert.equal((rows[0].digest as Uint8Array).byteLength,32);
  assert.ok(!JSON.stringify(rows).includes(a.key));
 }finally{db.close()}
});

test('rotation is generation-bound and persists across database reopen; rollback restores original key',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ownsfera-access-keys-'));
 const path=join(dir,'test.db');
 let db=new DatabaseSync(path);
 try{
  let keys=createAccessKeyRepository(db);
  const a=keys.enroll(alice,'alice');assert.ok(a);
  for(const generation of [0,-1,1.5,Infinity,Number.MAX_SAFE_INTEGER])assert.equal(keys.rotate(alice,generation),null);
  assert.equal(keys.rotate(bob,1),null);
  db.exec('BEGIN IMMEDIATE');
  const aborted=keys.rotate(alice,1);assert.ok(aborted);
  db.exec('ROLLBACK');
  assert.deepEqual(keys.authenticate('alice',a.key),a.account);
  assert.equal(keys.authenticate('alice',aborted.key),null);
  const rotated=keys.rotate(alice,1);assert.ok(rotated);
  assert.equal(keys.rotate(alice,1),null);
  assert.equal(keys.authenticate('alice',a.key),null);
  db.close();
  db=new DatabaseSync(path);
  keys=createAccessKeyRepository(db);
  assert.deepEqual(keys.authenticate('alice',rotated.key),{principalId:alice,username:'alice',generation:2});
  assert.equal(keys.authenticate('alice',a.key),null);
 }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
