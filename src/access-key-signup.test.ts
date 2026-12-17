import test from 'node:test';
import assert from 'node:assert/strict';
import {createBootstrapDrafts} from './modules/auth/access-key-signup.js';
test('bootstrap drafts are limited, digest-only, time-limited and single-use',()=>{
 const drafts=createBootstrapDrafts();
 assert.equal(drafts.prepare('x',0),null);
 const first=drafts.prepare('Owner',0);assert.ok(first);
 assert.equal(drafts.consume(first.token,first.key,'wrong',1),null);
 assert.equal(drafts.consume(null,first.key,'owner',1),null);
 const consumed=drafts.consume(first.token,first.key,'owner',1);assert.ok(consumed);
 assert.equal(consumed.digest.length,32);assert.ok(!JSON.stringify(consumed).includes(first.key));
 assert.equal(drafts.consume(first.token,first.key,'owner',2),null);
 const second=drafts.prepare('owner',0);assert.ok(second);
 assert.equal(drafts.consume(second.token,second.key,'owner',600001),null);
 for(let i=0;i<64;i++)assert.ok(drafts.prepare('owner',0));
 assert.equal(drafts.prepare('owner',0),null);
 assert.ok(drafts.prepare('owner',600001));
});
