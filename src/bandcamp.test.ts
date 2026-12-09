import test from 'node:test';
import assert from 'node:assert/strict';
import {bandcampArtistUrl,parseBandcampMusic,bandcampEnabled} from './modules/feed/bandcamp.js';
test('Bandcamp artist and release URLs normalize to one catalogue',()=>{
 const base='https://queenofsaba.bandcamp.com';
 for(const suffix of ['','/music','/album/example?x=1','/track/example','/merch','/community','/music?from=share','/anything/else#fragment'])assert.equal(bandcampArtistUrl(base+suffix),base+'/music');
 for(const url of ['https://bandcamp.com','https://queenofsaba.bandcamp.com.evil.example','https://www.bandcamp.com','https://daily.bandcamp.com/article','not a URL','https://user@queenofsaba.bandcamp.com'])assert.equal(bandcampArtistUrl(url),null);
});
test('catalogue parser deduplicates canonical links and rejects foreign links',()=>{
 const base='https://queenofsaba.bandcamp.com/music';
 const html=(items:unknown)=>'<ol data-client-items="'+JSON.stringify(items).replaceAll('&','&amp;').replaceAll('"','&quot;')+'"></ol>';
 const items=parseBandcampMusic(html([{title:'A',page_url:'/album/a',art_id:123,release_date:'2025-01-01'},{title:'A',page_url:'/album/a?x=1',art_id:123,release_date:'2025-01-01'},{title:'B',page_url:'/track/b'},{title:'Bad',page_url:'https://example.org/album/c'},null]),base);
 assert.equal(items.length,2);assert.equal(items[0].id,'https://queenofsaba.bandcamp.com/album/a');assert.match(items[0].image||'',/bcbits/);assert.equal(items[1].publishedAt,new Date(0).toISOString());
 assert.deepEqual(parseBandcampMusic(html([]),base),[]);
 assert.throws(()=>parseBandcampMusic('<html/>',base));assert.throws(()=>parseBandcampMusic(html({}),base));assert.throws(()=>parseBandcampMusic(html([{title:'Bad'}]),base));
});
test('Bandcamp is explicitly opt-in',()=>{const old=process.env.BANDCAMP_AUTHORIZED_ACCESS;try{delete process.env.BANDCAMP_AUTHORIZED_ACCESS;assert.equal(bandcampEnabled(),false);process.env.BANDCAMP_AUTHORIZED_ACCESS='1';assert.equal(bandcampEnabled(),true)}finally{if(old===undefined)delete process.env.BANDCAMP_AUTHORIZED_ACCESS;else process.env.BANDCAMP_AUTHORIZED_ACCESS=old}});

test('HTML catalogue fallback reads artist releases and ignores foreign or non-music entries',()=>{
 const base='https://queenofsaba.bandcamp.com/music';
 const html='<ol id="music-grid"><li class="music-grid-item"><a href="/album/test?from=share"><img data-original="https://f4.bcbits.com/img/a0000000123_10.jpg"><p class="title">A &amp; B</p></a></li><li class="music-grid-item"><a href="https://evil.example/album/other"><p class="title">Other</p></a></li><li><a href="/album/ignored">Ignored</a></li></ol>';
 const items=parseBandcampMusic(html,base);
 assert.equal(items.length,1);assert.equal(items[0].title,'A & B');assert.equal(items[0].link,'https://queenofsaba.bandcamp.com/album/test');assert.match(items[0].image||'',/bcbits/);
 assert.deepEqual(parseBandcampMusic('<div data-client-items="invalid"></div>'+html,base),items);
});
test('JSON-LD fallback accepts a public release with a canonical artist URL',()=>{
 const base='https://queenofsaba.bandcamp.com/music';
 const html='<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'MusicAlbum',name:'Single album',url:'/album/example',image:'https://f4.bcbits.com/img/cover.jpg',datePublished:'2025-02-01'}]})+'</script>';
 const items=parseBandcampMusic(html,base);
 assert.equal(items.length,1);assert.equal(items[0].title,'Single album');assert.equal(items[0].publishedAt,'2025-02-01T00:00:00.000Z');
 assert.throws(()=>parseBandcampMusic('<script type="application/ld+json">invalid</script>',base),/metadata unavailable/);
});
