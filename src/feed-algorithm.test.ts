import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultAlgorithm,normalizeAlgorithm,rankFeed} from './feed-algorithm.js';
const items=['a1','a2','a3','b1','c1'].map((id,i)=>({feed:{slug:id[0]},item:{id,publishedAt:new Date(10000-i*1000).toISOString()}}));
const ids=(x:typeof items)=>x.map(v=>v.item.id);
test('default is chronological without dropping entries',()=>{assert.deepEqual(ids(rankFeed([...items].reverse(),defaultAlgorithm(),[])),ids(items))});
test('priority applies to all source kinds, with stable chronology within each tier',()=>{assert.deepEqual(ids(rankFeed(items,{...defaultAlgorithm(),order:'priority',priorities:{b:'high',a:'low'}},[])),['b1','c1','a1','a2','a3'])});
test('balance diversifies without dropping items',()=>{const out=ids(rankFeed(items,{...defaultAlgorithm(),balance:true},[]));assert.equal(out[1],'b1');assert.deepEqual([...out].sort(),ids(items).sort())});
test('read modes support hide and last independently',()=>{assert.deepEqual(ids(rankFeed(items,{...defaultAlgorithm(),read:'hide'},['a:a1'])),['a2','a3','b1','c1']);assert.equal(ids(rankFeed(items,{...defaultAlgorithm(),order:'unread'},['a:a1'])).at(-1),'a1')});
test('normalizes invalid values and unsafe priority keys',()=>{assert.deepEqual(normalizeAlgorithm(JSON.parse('{"order":"bad","diversity":99,"balance":"true","priorities":{"__proto__":"high","a":"high","b":"bad"}}')),{...defaultAlgorithm(),priorities:{a:'high'}})});

const now=Date.parse('2026-12-16T12:00:00Z'),hour=3_600_000;
const entry=(slug:string,id:string,hoursAgo:number)=>({feed:{slug},item:{id,publishedAt:new Date(now-hoursAgo*hour).toISOString()}});
const frequent=Array.from({length:16},(_,i)=>entry('news','news'+i,i/4));
const rare=entry('friend','friend1',5);
const sample=[...frequent,rare];
const boosted={...defaultAlgorithm(),frequencyBoost:100 as const};
test('frequency boost is opt-in, bounded, and favors occasional publishers without losing entries',()=>{
 assert.equal(ids(rankFeed(sample,defaultAlgorithm(),[],now))[0],'news0');
 const out=rankFeed(sample,boosted,[],now);
 assert.equal(out[0],rare);
 assert.deepEqual(ids(out).sort(),ids(sample).sort());
 assert.equal(ids(rankFeed(sample,{...boosted,frequencyBoost:25},[],now))[0],'news0');
 const old=entry('older','older1',13);
 assert.equal(ids(rankFeed([...sample,old],boosted,[],now))[0],'friend1');
 assert.ok(rankFeed([frequent[0],old],boosted,[],now)[0]===frequent[0]);
 assert.deepEqual(ids(rankFeed([...sample].reverse(),boosted,[],now)),ids(out));
});
test('frequency counts include read entries and respect existing read and priority groups',()=>{
 const read=frequent.slice(1).map(x=>'news:'+x.item.id);
 assert.deepEqual(ids(rankFeed(sample,{...boosted,read:'hide'},read,now)),['friend1','news0']);
 assert.equal(ids(rankFeed(sample,{...boosted,order:'priority',priorities:{news:'high'}},[],now))[0],'news0');
 assert.equal(ids(rankFeed(sample,{...boosted,order:'unread'},['friend:friend1'],now)).at(-1),'friend1');
 assert.equal(ids(rankFeed(sample,{...boosted,read:'last'},['friend:friend1'],now)).at(-1),'friend1');
 assert.equal(ids(rankFeed(sample,{...boosted,balance:true},[],now))[0],'friend1');
});
test('frequency window includes its cutoff, ignores older and future entries and handles invalid dates',()=>{
 const a=entry('a','a',2),b=entry('b','b',3);
 const history=Array.from({length:15},(_,i)=>entry('a','old'+i,169));
 const invalid={feed:{slug:'a'},item:{id:'invalid',publishedAt:'invalid'}};
 const future=entry('a','future',-1);
 assert.deepEqual(ids(rankFeed([a,b,...history,invalid,future],boosted,[],now)).slice(0,3),['a','b','future']);
 const boundary=history.map((x,i)=>entry('a',x.item.id,168));
 const ranked=rankFeed([a,b,...boundary,invalid,future],boosted,[],now);
 assert.deepEqual(ids(ranked).slice(0,3),['b','future','a']);
 assert.equal(ids(ranked).at(-1),'invalid');
 const inactive=entry('inactive','inactive',170);
 assert.equal(ids(rankFeed([inactive,history[0]],boosted,[],now))[0],history[0].item.id);
});
test('frequency preference normalizes allowed levels and defaults for legacy or invalid values',()=>{
 for(const frequencyBoost of [0,25,50,75,100])assert.equal(normalizeAlgorithm({frequencyBoost}).frequencyBoost,frequencyBoost);
 for(const frequencyBoost of [null,12,-1,101,'50',true])assert.equal(normalizeAlgorithm({frequencyBoost}).frequencyBoost,0);
 assert.equal(normalizeAlgorithm({}).frequencyBoost,0);
});
