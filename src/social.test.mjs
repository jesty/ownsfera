import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {XMLParser} from 'fast-xml-parser';

const tmp=await mkdtemp(join(tmpdir(),'ownsfera-social-'));
process.env.WATCH_DATA_DIR=tmp;
process.env.PUBLIC_URL='https://ownsfera.example';
const {generatePublicFiles,publicFile,parseFeed,sourceFromUrl,spotifyMatches,verifiedSpotifyAppleShow,youtubeChannelIdFromHtml}=await import('./social.ts');
const id='u_'+'a'.repeat(40);
const postId='b'.repeat(8)+'-'+('b'.repeat(4)+'-').repeat(3)+'b'.repeat(12);
const user={version:1,profile:{nick:'Alice & Bob',bio:'RSS <rocks> & useful',link:'',displayName:'Alice'},sources:[],seen:[],posts:[
 {id:postId,type:'post',title:'A new <post> & more',text:'Hi <script>alert(1)</script> & hello',image:null,link:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},
 {id:'c'.repeat(36),type:'story',title:'A little story',text:'Today is fun',image:null,link:null,createdAt:new Date(Date.now()-3600000).toISOString(),updatedAt:new Date(Date.now()-3600000).toISOString()}
]};

test('public personal RSS, Atom and JSON feeds are static and parseable',async()=>{
 await generatePublicFiles(id,user);
 const parser=new XMLParser({ignoreAttributes:false});
 const publicRoot='social/u/'+'a'.repeat(40)+'/';
 const rss=await publicFile('/'+publicRoot+'rss.xml');
 assert.equal(rss.type,'application/rss+xml');
 const rssBody=rss.content.toString('utf8');
 const parsed=parser.parse(rssBody);
 assert.equal(parsed.rss.channel.title,'Alice & Bob · ownsfera');
 assert.equal(parsed.rss.channel.item.length,2);
 assert.equal(parsed.rss.channel.item[0].title,'A new <post> & more');
 assert.equal(parsed.rss.channel.item[0].category,'post');
 assert.match(rssBody,/guid isPermaLink="false"/);
 assert.match(rssBody,/https:\/\/ownsfera.example\/social\/u\//);
 const atom=await publicFile('/'+publicRoot+'atom.xml');
 assert.equal(atom.type,'application/atom+xml');
 assert.equal(parser.parse(atom.content.toString()).feed.entry.length,2);
 const json=JSON.parse((await publicFile('/'+publicRoot+'feed.json')).content.toString());
 assert.equal(json.items.length,2);
 assert.match(json.feed_url,/\/feed.json$/);
 const html=(await publicFile('/'+publicRoot)).content.toString();
 assert.ok(html.includes('rel="alternate"'));
 assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
 assert.ok(!html.includes('<script>alert(1)</script>'));
 const single=await publicFile('/'+publicRoot+'post/'+postId);
 assert.equal(single.type,'text/html');
 assert.match(single.content.toString(),/A new &lt;post&gt;/);
 const rss2=(await readFile(join(tmp,'social','public','a'.repeat(40),'rss.xml'))).toString();
 assert.equal(rssBody,rss2);
});
test('unknown user profiles are not created on public RSS requests',async()=>{
 assert.equal(await publicFile('/social/u/'+'f'.repeat(40)+'/rss.xml'),null);
});
test('RSS/Atom reader picks image enclosures, Media RSS and embedded HTML photos',()=>{
 const base='https://publisher.example/rss.xml';
 const xml=`<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
 <item><title>Lead photo</title><link>https://publisher.example/story/1</link><description><![CDATA[<p>Text</p><img src="/images/photo.jpg" alt="Lead">]]></description></item>
 <item><title>Media group</title><link>https://publisher.example/story/2</link><media:group><media:thumbnail url="https://cdn.example/thumbnail.jpg"/></media:group></item>
 <item><title>Enclosed</title><link>https://publisher.example/story/3</link><enclosure url="https://cdn.example/cover.png" type="image/png"/></item>
 <item><title>Content image</title><link>https://publisher.example/story/4</link><content:encoded><![CDATA[<figure><img src="https://cdn.example/hero.webp"></figure>]]></content:encoded></item>
 </channel></rss>`;
 const items=parseFeed(xml,base);
 assert.equal(items.length,4);
 const photos=new Map(items.map(item=>[item.title,item.image]));
 assert.equal(photos.get('Lead photo'),'https://publisher.example/images/photo.jpg');
 assert.equal(photos.get('Media group'),'https://cdn.example/thumbnail.jpg');
 assert.equal(photos.get('Enclosed'),'https://cdn.example/cover.png');
 assert.equal(photos.get('Content image'),'https://cdn.example/hero.webp');
});
test('RSS titles and descriptions decode decimal, hex and nested HTML entities',()=>{
 const xml='<rss><channel><item>'+
  '<title>Nei paesi dell&amp;#8217;euro &#x2014; ora</title>'+
  '<link>https://ilpost.it/story</link>'+
  '<description>Pagamenti &#8217; digitali &amp;amp; servizi &quot;online&quot;</description>'+
  '</item></channel></rss>';
 const item=parseFeed(xml,'https://ilpost.it/feed')[0];
 assert.equal(item.title,'Nei paesi dell’euro — ora');
 assert.equal(item.description,'Pagamenti ’ digitali & servizi "online"');
});
test('RSS image extraction ignores untrusted protocols',()=>{
 const xml=`<rss><channel><item><title>Unsafe image</title><link>https://example.org/article</link><description><![CDATA[<img src="javascript:alert(1)">]]></description></item></channel></rss>`;
 assert.equal(parseFeed(xml,'https://example.org/rss')[0].image,null);
});
test('universal follow accepts Substack, Bluesky and Mastodon profile URLs',()=>{
 assert.equal(sourceFromUrl('https://writer.substack.com/').url,'https://writer.substack.com/feed');
 assert.equal(sourceFromUrl('https://bsky.app/profile/example.bsky.social').type,'bluesky');
 assert.equal(sourceFromUrl('https://bsky.app/profile/example.bsky.social').url,'https://bsky.app/profile/example.bsky.social');
 assert.equal(sourceFromUrl('https://mastodon.social/@example').url,'https://mastodon.social/@example.rss');
 assert.equal(sourceFromUrl('https://mastodon.social/@example.rss').url,'https://mastodon.social/@example.rss');
 assert.equal(sourceFromUrl('https://blog.example.org/').url,'https://blog.example.org/');
 assert.equal(sourceFromUrl('https://podcasts.apple.com/us/podcast/example/id12345678').url,'https://podcasts.apple.com/podcast/id12345678');
 assert.equal(sourceFromUrl('https://ownsfera.example/social/u/'+'a'.repeat(40)+'/').type,'user');
 assert.equal(sourceFromUrl('https://ownsfera.example/social/u/'+'a'.repeat(40)+'/rss.xml').type,'user');
});
test('universal follow rejects unsafe or malformed profile URLs',()=>{
 assert.throws(()=>sourceFromUrl('javascript:alert(1)'),/public HTTPS/);
 assert.throws(()=>sourceFromUrl('https://bsky.app/profile/'),/Bluesky/);
 assert.throws(()=>sourceFromUrl('https://podcasts.apple.com/us/podcast/example'),/Apple Podcasts/);
});
test('shared posts and referral links follow the publication or author, not individual posts',()=>{
 assert.equal(sourceFromUrl('https://writer.substack.com/p/hello-world?utm_source=share').url,'https://writer.substack.com/feed');
 assert.equal(sourceFromUrl('https://writer.substack.com/feed?utm_campaign=email').url,'https://writer.substack.com/feed');
 assert.equal(sourceFromUrl('https://bsky.app/profile/example.bsky.social/post/3kabcde?ref=share').url,'https://bsky.app/profile/example.bsky.social');
 assert.equal(sourceFromUrl('https://mastodon.social/@example/112345678901234567?utm_source=share').url,'https://mastodon.social/@example.rss');
 assert.equal(sourceFromUrl('https://podcasts.apple.com/it/podcast/hello/id12345678?i=9999').url,'https://podcasts.apple.com/podcast/id12345678');
 assert.equal(sourceFromUrl('https://podcasts.apple.com/us/podcast/hello/id12345678?i=8888').url,'https://podcasts.apple.com/podcast/id12345678');
});
test('YouTube shared handles and channels resolve as a source, never @handle.rss',()=>{
 const handle=sourceFromUrl('https://youtube.com/@antirez?si=eJSPRcfKqxh');
 assert.equal(handle.type,'rss');
 assert.equal(handle.url,'https://www.youtube.com/@antirez');
 assert.notEqual(handle.url,'https://youtube.com/@antirez.rss');
 const id='UC'+'a'.repeat(22);
 assert.equal(sourceFromUrl('https://www.youtube.com/channel/'+id).url,'https://www.youtube.com/feeds/videos.xml?channel_id='+id);
 assert.equal(sourceFromUrl('https://www.youtube.com/feeds/videos.xml?channel_id='+id).url,'https://www.youtube.com/feeds/videos.xml?channel_id='+id);
 assert.equal(youtubeChannelIdFromHtml('<meta itemprop="channelId" content="'+id+'">'),id);
 assert.equal(youtubeChannelIdFromHtml('<link rel="alternate" href="https://www.youtube.com/feeds/videos.xml?channel_id='+id+'">'),id);
 assert.throws(()=>sourceFromUrl('https://youtube.com/watch?v=abc'),/YouTube channel/);
});
test('Spotify share links normalize to a podcast show, not an unsupported RSS link',()=>{
 const spotify='https://open.spotify.com/show/1oj2T9kgCk8uHTcrE8bV1B';
 const source=sourceFromUrl(spotify+'?si=share&utm_source=native-share-menu');
 assert.equal(source.url,spotify);
 assert.equal(source.slug,'spotify-1oj2T9kgCk8uHTcrE8bV1B');
 assert.throws(()=>sourceFromUrl('https://open.spotify.com/episode/123'),/Spotify podcast show/);
 assert.throws(()=>sourceFromUrl('https://music.amazon.com/podcasts/show-id'),/original podcast RSS/);
});
test('verified Spotify podcast cross-reference uses the known Apple show ID',()=>{
 assert.equal(verifiedSpotifyAppleShow('1oj2T9kgCk8uHTcrE8bV1B'),'1648645980');
 assert.equal(verifiedSpotifyAppleShow('unknown'),null);
});
test('Spotify directory matching requires exact show titles and public podcast RSS',()=>{
 const entries=[
  {kind:'podcast',collectionName:'Altri Orienti',artistName:'Chora Media',feedUrl:'https://feeds.megaphone.fm/BCS4111321912'},
  {kind:'podcast',collectionName:'Altri Orienti - playlist',feedUrl:'https://example.net/wrong.rss'},
  {kind:'song',collectionName:'Altri Orienti',feedUrl:'https://example.net/not-a-podcast.rss'}
 ];
 assert.deepEqual(spotifyMatches('Altri Orienti',entries),[{url:'https://feeds.megaphone.fm/BCS4111321912',name:'Altri Orienti · Chora Media'}]);
 assert.deepEqual(spotifyMatches('Altri Orienti',entries.slice(1)),[]);
});
test('public author page includes an uploaded profile photo when one is saved',async()=>{
 const avatar='https://ownsfera.example/social/media/'+'a'.repeat(40)+'/'+'d'.repeat(64)+'.webp';
 await generatePublicFiles(id,{...user,posts:user.posts.filter(p=>p.type!=='story'),profile:{...user.profile,avatar}});
 const html=(await publicFile('/social/u/'+'a'.repeat(40)+'/')).content.toString();
 assert.ok(html.includes('class="profile-avatar"'));
 assert.ok(html.includes(avatar));
 assert.ok(!html.includes('id="public-stories-root"'));
 const header=html.match(/<header[^>]*>[\s\S]*?<\/header>/)[0];
 assert.ok(header.indexOf('class="sw-feed-profile-avatar"')<header.indexOf('class="sw-feed-profile-identity"'));
 const menu=header.match(/<details class="sw-profile-link-menu">[\s\S]*?<\/details>/)[0];
 assert.match(menu,/data-icon="chevron-down"/);
 assert.deepEqual([...menu.matchAll(/<a [^>]+>([^<]+)<\/a>/g)].map(m=>m[1]),['Follow','RSS','Atom','JSON Feed','ownsfera Feed','Back to ownsfera']);
 assert.equal([...header.matchAll(/<a /g)].length,[...menu.matchAll(/<a /g)].length);
 assert.match(menu,/href="\/social\/follow\?add=/);
 assert.match(header,/aria-label="Profile statistics"/);
 assert.doesNotMatch(header,/Follow on ownsfera/);
});
test('public profile replaces avatar with safe story thumbnail inside the header',async()=>{
 const avatar='https://ownsfera.example/social/media/'+'a'.repeat(40)+'/'+'d'.repeat(64)+'.webp';
 const thumb='https://ownsfera.example/social/media/'+'a'.repeat(40)+'/'+'e'.repeat(64)+'.webp';
 const story={...user.posts[1],image:thumb,mediaKind:'image'};
 await generatePublicFiles(id,{...user,profile:{...user.profile,avatar},posts:[user.posts[0],story]});
 const html=(await publicFile('/social/u/'+'a'.repeat(40)+'/')).content.toString();
 const header=html.match(/<header[^>]*>[\s\S]*?<\/header>/)[0];
 assert.match(header,/id="public-stories-root"/);assert.ok(header.indexOf('id="public-stories-root"')<header.indexOf('class="sw-feed-profile-identity"'));
 assert.ok(header.includes(thumb));assert.ok(!header.includes('class="profile-avatar"'));
 assert.equal((html.match(/id="public-stories-root"/g)||[]).length,1);
 await generatePublicFiles(id,{...user,profile:{...user.profile,avatar},posts:[user.posts[0],{...story,ageRating:18}]});
 const restricted=(await publicFile('/social/u/'+'a'.repeat(40)+'/')).content.toString();
 assert.ok(!restricted.match(/<a class="sw-profile-story-preview"[\s\S]*?<\/a>/)[0].includes(thumb));
});
test('a public profile QR encodes a readable, exact follower URL',async()=>{
 const [{default:QRCode},{default:decodeQR},{default:sharp}]=await Promise.all([import('qrcode'),import('jsqr'),import('sharp')]);
 const url='https://ownsfera.example/social/u/'+'a'.repeat(40)+'/';
 const png=await QRCode.toBuffer(url,{width:320,margin:3,errorCorrectionLevel:'M'});
 const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const decoded=decodeQR(new Uint8ClampedArray(data),info.width,info.height);
 assert.equal(decoded?.data,url);
});
test.after(async()=>{await rm(tmp,{recursive:true,force:true})});

const {articleImage}=await import('./rss-article-images.ts');
test('article image fallback prefers Open Graph, resolves relative URLs and rejects private URLs',()=>{
 assert.equal(articleImage('<meta name="twitter:image" content="/twitter.jpg"><meta content="/og.jpg?a=1&amp;b=2" property="og:image">','https://news.example/story'),'https://news.example/og.jpg?a=1&b=2');
 assert.equal(articleImage('<meta property="og:image" content="http://127.0.0.1/x"><meta name="twitter:image" content="/ok.jpg">','https://news.example/story'),'https://news.example/ok.jpg');
 assert.equal(articleImage('<meta property="og:image" content="javascript:alert(1)">','https://news.example/story'),null);
});
test('article image fallback reads NewsArticle JSON-LD',()=>{
 assert.equal(articleImage('<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","image":[{"url":"/hero.jpg"}]}]}</script>','https://news.example/story'),'https://news.example/hero.jpg');
});

const {peerTubeChannelFeed,peerTubeEmbed}=await import('./peertube.ts');
test('PeerTube channel feed and safe embedded video metadata',()=>{
 const feed=peerTubeChannelFeed('https://video.example/video-channels/creator/videos');
 assert.equal(feed,'https://video.example/feeds/videos.xml?videoChannelName=creator');
 const id='52a10666-3a18-4e73-93da-e8d3c12c305a';
 const link='https://video.example/w/'+id;
 const embed='https://video.example/videos/embed/'+id;
 assert.equal(peerTubeEmbed('/videos/embed/'+id,link),embed);
 assert.equal(peerTubeEmbed('https://other.example/videos/embed/'+id,link),null);
 assert.equal(peerTubeEmbed('https://video.example/login',link),null);
 const item=parseFeed('<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Video</title><link>'+link+'</link><media:thumbnail url="/thumb.jpg"/><media:embed url="/videos/embed/'+id+'"/><media:rating>adult</media:rating></item></channel></rss>',feed)[0];
 assert.equal(item.image,'https://video.example/thumb.jpg');assert.equal(item.embedUrl,embed);assert.equal(item.ageRating,18);
});

test('static post and story permalinks use app detail layout without fallback titles; feeds keep metadata',async()=>{
 const owner='u_'+'e'.repeat(40),createdAt=new Date().toISOString();
 const photo='https://ownsfera.example/social/media/'+'e'.repeat(40)+'/photo.webp';
 const post={id:'11111111-1111-4111-8111-111111111111',type:'post',title:'',text:'',image:photo,link:null,mediaKind:'image',createdAt,updatedAt:createdAt};
 const story={...post,id:'22222222-2222-4222-8222-222222222222',type:'story',storyDesign:{background:'#7446d9',layers:[]}};
 const titled={...post,id:'33333333-3333-4333-8333-333333333333',title:'Update'};
 const profile={nick:'New author',avatar:'https://ownsfera.example/avatar.webp',bio:'',link:'',displayName:'Author'};
 const data={...user,profile,posts:[post,story,titled]};
 await generatePublicFiles(owner,data);
 const prefix='/social/u/'+owner.slice(2)+'/';
 const {changeComments}=await import('./comment-federation.ts');
 await changeComments('https://ownsfera.example'+prefix+'post/'+post.id,'https://ownsfera.example'+prefix,'add','A <test> $& comment','',null);
 for(const p of [post,story,titled]){
  const html=(await publicFile(prefix+'post/'+p.id)).content.toString();
  assert.match(html,/class="sw-card sw-post-detail"/);assert.match(html,/href="\/social.css"/);assert.match(html,/class="sw-feed-avatar-image"/);
  assert.match(html,/Open in ownsfera<\/a>/);assert.match(html,/Open in ownsfera to comment/);
  if(p===titled)assert.match(html,/<h1>Update<\/h1>/);else assert.doesNotMatch(html,/<h1>|Update/);
  if(p===story)assert.match(html,/class="sw-story-art"/);else assert.match(html,/class="sw-image wide"/);
  if(p===post)assert.match(html,/A &lt;test&gt; \$&amp; comment/);
 }
 const rss=(await publicFile(prefix+'rss.xml')).content.toString();assert.match(rss,/<title>Update<\/title>/);
});
