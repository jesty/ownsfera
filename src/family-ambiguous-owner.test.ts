import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'sw-ambiguous-owner-'));process.env.WATCH_DATA_DIR=dir;
const store=await import('./family-store.js');
const a='u_'+'a'.repeat(40),b='u_'+'b'.repeat(40);
test('ambiguous legacy inventory never grants arbitrary administrator privileges',()=>{
 store.initializeFamilies([a,b]);assert.equal(store.signupAllowed(),false);
 for(const id of [a,b]){assert.equal(store.familyView(id).instanceAdmin,false);assert.equal(store.profileAllowed(id,id),true);assert.throws(()=>store.claimFirstAccount(id));}
 store.makeFamily(a,'Family');assert.throws(()=>store.inviteMember(a,'New member','adult','1990-01-01'));
});
test.after(()=>rmSync(dir,{recursive:true,force:true}));
