import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,decodeHtmlEntities,isOwnsferaFeedDocument,feedParser} from './modules/feed/parser.js';
test('feed parser rejects non-feed documents and accepts empty feeds',()=>{
 assert.throws(()=>parseFeed('<html/>'),/not an RSS or Atom feed/);
 assert.deepEqual(parseFeed('<rss><channel><title>Empty</title></channel></rss>'),[]);
});
test('feed parser retains bounded entity decoding and invalid code points',()=>{
 assert.equal(decodeHtmlEntities('&amp;#8217;'),'’');
 assert.equal(decodeHtmlEntities('&#xD800;'),'&#xD800;');
});
test('feed parser preserves ownsfera federation markers',()=>{
 const native='<rss xmlns:sw="https://ownsfera.com/ns/1"><channel><sw:profile version="1"><sw:id>u_'+'a'.repeat(40)+'</sw:id></sw:profile></channel></rss>';
 assert.equal(isOwnsferaFeedDocument(feedParser.parse(native)),true);
 assert.equal(isOwnsferaFeedDocument(feedParser.parse('<rss xmlns:sw="https://ownsfera.com/ns/1"><channel><title>Unverified</title></channel></rss>')),false);
});

test('native feed retains original publication date and optional edited marker',()=>{
 const owner='u_'+'a'.repeat(40);
 const link='https://instance.example/social/u/'+owner.slice(2)+'/post/11111111-1111-4111-8111-111111111111';
 const doc='<rss xmlns:ownsfera="https://ownsfera.com/ns/1"><channel><item><guid>post-1</guid><link>'+link+'</link><title>Title</title><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate><ownsfera:editedAt>2026-12-02T10:00:00.000Z</ownsfera:editedAt></item></channel></rss>';
 const entry=parseFeed(doc,'https://instance.example/social/u/'+owner.slice(2)+'/rss.xml')[0];
 assert.equal(entry.publishedAt,'2026-12-01T10:00:00.000Z');
 assert.equal(entry.editedAt,'2026-12-02T10:00:00.000Z');
 assert.equal(parseFeed(doc.replace('<ownsfera:editedAt>2026-12-02T10:00:00.000Z</ownsfera:editedAt>',''),'https://instance.example/social/u/'+owner.slice(2)+'/rss.xml')[0].editedAt,undefined);
});

test('native unmasked gallery imports only author-owned public WebP slots in order',()=>{
 const owner='a'.repeat(40),home='https://instance.example',url=home+'/social/u/'+owner+'/post/11111111-1111-4111-8111-111111111111';
 const a=home+'/social/media/'+owner+'/'+'b'.repeat(64)+'.webp',b=home+'/social/media/'+owner+'/'+'c'.repeat(64)+'.webp';
 const privateImage=a.replace('/media/','/private-media/');
 const foreign=a.replace(owner,'d'.repeat(40));
 const doc='<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>one</id><title>Gallery</title><link href="'+url+'"/>'+[a,privateImage,foreign,b].map(v=>'<link rel="enclosure" type="image/webp" href="'+v+'"/>').join('')+'<category term="post"/></entry></feed>';
 const item=parseFeed(doc,home+'/social/u/'+owner+'/atom.xml')[0];
 assert.equal(item.image,a);assert.deepEqual(item.images,[a,b]);assert.equal(item.maskedMedia,undefined);
 const single=parseFeed(doc.replace('<link rel="enclosure" type="image/webp" href="'+b+'"/>',''),home+'/social/u/'+owner+'/atom.xml')[0];
 assert.equal(single.image,a);assert.equal(single.images,undefined);
});
