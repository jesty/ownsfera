import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'sw-single-owner-'));process.env.WATCH_DATA_DIR=dir;
const store=await import('./family-store.js');
const a='u_'+'a'.repeat(40),b='u_'+'b'.repeat(40);
test('sole existing principal becomes persistent instance administrator without token, family remains opt-in',()=>{
 store.initializeFamilies([a,a,a]);assert.equal(store.familyView(a).instanceAdmin,true);assert.equal(store.familyView(a).family,null);assert.equal(store.signupAllowed(),false);
 const persisted=JSON.parse(readFileSync(join(dir,'shared','families.json'),'utf8'));assert.equal(persisted.instanceAdmin,a);
 const work=store.addOwnProfile(a,'Work','2010-01-01');store.initializeFamilies([a,work,b]);assert.equal(store.familyView(a).instanceAdmin,true);assert.equal(store.familyView(b).instanceAdmin,false);assert.equal(store.familyView(a).profiles.length,2);
 store.makeFamily(a,'Family');assert.equal(store.familyView(a).family?.role,'admin');
});
test.after(()=>rmSync(dir,{recursive:true,force:true}));
