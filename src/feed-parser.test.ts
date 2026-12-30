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
