import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeProfileUrl,profileFeedLinks} from './shared/profile-links.js';
test('native profile resource links are consistent across profile and feed URL forms',()=>{
 const base='https://native.example/social/u/'+'a'.repeat(40)+'/';
 for(const url of [base,base.slice(0,-1),base+'index.html',base+'rss.xml?profile=ignored',base+'atom.xml',base+'feed.json']){
  assert.equal(nativeProfileUrl(url),base);
  assert.deepEqual(profileFeedLinks(url),[{label:'RSS',href:base+'rss.xml'},{label:'Atom',href:base+'atom.xml'},{label:'JSON Feed',href:base+'feed.json'}]);
 }
 for(const url of ['invalid','javascript:alert(1)','https://example.com/feed.xml',base+'post/x',base.replace('https://','https://user:pass@')]){
  assert.equal(nativeProfileUrl(url),null);assert.deepEqual(profileFeedLinks(url),[]);
 }
});
