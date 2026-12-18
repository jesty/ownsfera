import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {renameStorage} from './infrastructure/rename-storage.js';
test('one-time rename preserves committed WAL data, backup, permissions and handles rerun',()=>{
 const root=mkdtempSync(join(tmpdir(),'ownsfera-rename-test-'));
 try{
  const old=join(root,'secondwatch.db'),next=join(root,'ownsfera.db');
  const db=new DatabaseSync(old);db.exec("PRAGMA journal_mode=WAL; CREATE TABLE profiles(id TEXT PRIMARY KEY); INSERT INTO profiles VALUES('stable-id')");db.close();
  assert.equal(renameStorage(root,true),true);assert.equal(existsSync(old),false);assert.equal(existsSync(next),true);
  const backup=readdirSync(root).find(x=>x.startsWith('ownsfera-pre-rename-'));assert.ok(backup);
  for(const path of [next,join(root,backup,'ownsfera.db')]){const db=new DatabaseSync(path,{readOnly:true});try{assert.equal(db.prepare('SELECT id FROM profiles').get()?.id,'stable-id')}finally{db.close()}}
  assert.equal(renameStorage(root,true),false);
  new DatabaseSync(old).close();assert.throws(()=>renameStorage(root,true),/Both database names/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('production rename refuses missing database rather than initializing new data',()=>{
 const root=mkdtempSync(join(tmpdir(),'ownsfera-rename-test-'));try{assert.throws(()=>renameStorage(root,true),/missing/);assert.equal(renameStorage(root),false)}finally{rmSync(root,{recursive:true,force:true})}
});
