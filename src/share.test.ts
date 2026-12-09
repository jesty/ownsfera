import test from 'node:test';
import assert from 'node:assert/strict';
import {getSharedVintedSearch,getSharedWebLink,isVintedLink,sharedPostText,obviousFeedLink,classifyFollowLink,isExplicitFeedLink} from './share.js';

test('Android shares a filtered catalog URL',()=>{
 const p=new URLSearchParams({title:'Kapital',text:'Check this out!',url:'https://www.vinted.it/catalog?brand_ids%5B%5D=576107&order=newest_first'});
 assert.equal(getSharedVintedSearch(p),'https://www.vinted.it/catalog?brand_ids%5B%5D=576107&order=newest_first');
});
test('shared text with brand link is supported',()=>{
 const p=new URLSearchParams({text:'Found this: https://www.vinted.fr/brand/15357386-graphzero'});
 assert.equal(getSharedVintedSearch(p),'https://www.vinted.fr/brand/15357386-graphzero');
});
test('reject item pages, unrelated hosts, insecure addresses, and empty shares',()=>{
 for(const url of ['https://www.vinted.it/items/123','https://vinted.it.evil.example/catalog','http://www.vinted.it/catalog','https://www.example.org/catalog','']){
  assert.equal(getSharedVintedSearch(new URLSearchParams({url})),null);
 }
});
test('reject extremely large payloads',()=>assert.equal(getSharedVintedSearch(new URLSearchParams({url:'x'.repeat(9000)})),null));

test('shared Bluesky or Substack URL is extracted from Android share text',()=>{
 const bluesky=new URLSearchParams({title:'Look',text:'New post https://bsky.app/profile/example.bsky.social/post/3a?utm_source=share'});
 assert.equal(getSharedWebLink(bluesky),'https://bsky.app/profile/example.bsky.social/post/3a?utm_source=share');
 assert.equal(getSharedVintedSearch(bluesky),null);
 assert.equal(getSharedWebLink(new URLSearchParams({url:'https://writer.substack.com/p/hello'})),'https://writer.substack.com/p/hello');
});
test('Vinted links are never routed to social, even unsupported item URLs',()=>{
 assert.equal(isVintedLink('https://www.vinted.it/catalog?search_text=coat'),true);
 assert.equal(isVintedLink('https://www.vinted.it/items/12345'),true);
 assert.equal(isVintedLink('https://vinted.it.evil.example/catalog'),false);
 assert.equal(isVintedLink('https://bsky.app/profile/example.bsky.social'),false);
});
test('unsafe shares are not used as social links',()=>{
 for(const value of ['javascript:alert(1)','file:///etc/passwd','https://user:pass@example.com/','not a link']){
  assert.equal(getSharedWebLink(new URLSearchParams({url:value})),null);
 }
});

test('share routing preserves a caption and distinguishes feed URLs from web pages',()=>{
 const share=new URLSearchParams({text:'A useful article https://example.org/articles/hello',title:'A useful article'});
 assert.equal(getSharedWebLink(share),'https://example.org/articles/hello');
 assert.equal(sharedPostText(share),'A useful article');
 assert.equal(obviousFeedLink('https://writer.substack.com/p/hello'),true);
 assert.equal(obviousFeedLink('https://www.youtube.com/@antirez'),true);
 assert.equal(obviousFeedLink('https://www.youtube.com/@antirez'),true);
 assert.equal(obviousFeedLink('https://example.org/articles/hello'),false);
});

test('manual paste, QR and Android share use the same classification',()=>{
 for(const [url,kind] of [
  ['https://www.vinted.it/catalog?search_text=coat','search'],
  ['https://www.vinted.fr/brand/15357386-graphzero','search'],
  ['https://www.vinted.it/items/123','unsupported-vinted'],
  ['https://example.org/feed.xml','web'],
  ['https://example.org/articles/hello','web']
 ]){
  assert.equal(classifyFollowLink(new URLSearchParams({url}))?.kind,kind);
  assert.deepEqual(classifyFollowLink(new URLSearchParams({url})),classifyFollowLink(new URLSearchParams({text:'Look '+url})));
 }
 assert.equal(classifyFollowLink(new URLSearchParams({url:'javascript:alert(1)'})),null);
 assert.equal(isExplicitFeedLink('https://www.youtube.com/@antirez'),true);
 assert.equal(isExplicitFeedLink('https://www.youtube.com/watch?v=abc'),false);
});

test('Bandcamp artist links are recognized without losing the original share URL',()=>{
 for(const path of ['/music','/album/example?from=share','/community','/merch','/track/example']){
  const url='https://queenofsaba.bandcamp.com'+path;
  assert.equal(obviousFeedLink(url),true);assert.equal(isExplicitFeedLink(url),true);assert.equal(classifyFollowLink(new URLSearchParams({url}))?.url,url);
 }
 for(const url of ['https://daily.bandcamp.com/article','https://queenofsaba.bandcamp.com.evil.example/community','https://www.bandcamp.com/']){assert.equal(obviousFeedLink(url),false);assert.equal(isExplicitFeedLink(url),false)}
});
