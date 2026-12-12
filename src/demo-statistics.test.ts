import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStorage,closeStorage,database,putRecord,transaction} from './sqlite-store.js';
import {recordDemoRegistration} from './demo-statistics.js';

test('demo statistics persist aggregate counts and peak after account cleanup and restart',async()=>{
 const root=await mkdtemp(join(tmpdir(),'ownsfera-demo-stats-'));
 const now=Date.parse('2026-12-12T12:00:00Z');
 const rows=()=>database().prepare('SELECT * FROM demo_registration_daily ORDER BY day').all().map(row=>({...row}));
 const create=(id:string,kind:'anonymous'|'passkey',time:number)=>transaction(()=>{
  putRecord('demo-account',id,{expires:time+3600000});
  recordDemoRegistration(kind,time);
 });
 try{
  await openStorage(root);
  create('a','anonymous',now);
  create('b','passkey',now+1);
  create('c','anonymous',now+3600002);
  assert.deepEqual(rows(),[{day:'2026-12-12',anonymous:2,passkey:1,peak_active:2}]);
  assert.throws(()=>transaction(()=>{putRecord('demo-account','failed',{expires:now+3600000});recordDemoRegistration('passkey',now);throw Error('rollback')}),/rollback/);
  assert.equal(rows()[0].passkey,1);
  database().prepare("DELETE FROM records WHERE kind='demo-account'").run();
  create('d','passkey',now+86400000);
  closeStorage();await openStorage(root);
  assert.deepEqual(rows(),[{day:'2026-12-12',anonymous:2,passkey:1,peak_active:2},{day:'2026-12-13',anonymous:0,passkey:1,peak_active:1}]);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
