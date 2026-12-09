import {bandcampArtistUrl,bandcampEnabled,parseBandcampMusic} from './bandcamp.js';
import {createHash} from 'node:crypto';
import {assertPublicUrl} from '../../safe-http.js';
import {peerTubeChannelFeed} from '../../shared/peertube.js';
import {clean,arr,parseFeed} from './parser.js';
import {publicBase,baseUrl} from './public-urls.js';
import {readHttp} from './http-client.js';
import type {Source} from './types.js';

export /** Resolve Apple Podcasts links through Apple's public catalogue, without credentials. */
async function applePodcastFeed(input:string):Promise<{url:string;name:string}>{
 const u=new URL(input);
 if(u.hostname!=='podcasts.apple.com')throw Error('Not an Apple Podcasts URL');
 const match=/\/id(\d+)(?:\/|$)/.exec(u.pathname);
 if(!match)throw Error('Paste a link to an Apple Podcasts show, not an episode');
 const endpoint='https://itunes.apple.com/lookup?id='+encodeURIComponent(match[1])+'&entity=podcast';
 const data=JSON.parse(await readHttp(endpoint));
 const podcast=arr(data?.results).find((entry:any)=>entry?.kind==='podcast'&&typeof entry?.feedUrl==='string');
 if(!podcast)throw Error('This Apple Podcasts show does not expose a public RSS feed');
 const feedUrl=String(podcast.feedUrl);
 await assertPublicUrl(feedUrl);
 const feed=parseFeed(await readHttp(feedUrl),feedUrl);
 return {url:feedUrl,name:clean(podcast.collectionName,100)||new URL(feedUrl).hostname};
}
/** Resolve a Spotify show through official public oEmbed metadata and Apple's podcast directory.
 * Match full normalized titles only: a mistaken match would silently follow another podcast. */
export function spotifyMatches(showTitle:string,results:any[]):{url:string;name:string}[]{
 const normalize=(text:string)=>text.normalize('NFKC').toLocaleLowerCase().replace(/\s*(?:\|\s*podcast on spotify|[-–—]\s*spotify podcast)$/i,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const wanted=normalize(showTitle);
 if(!wanted)return [];
 const matches=new Map<string,{url:string;name:string}>();
 for(const result of results){
  if(result?.kind!=='podcast'||typeof result.feedUrl!=='string'||typeof result.collectionName!=='string')continue;
  if(normalize(result.collectionName)!==wanted)continue;
  const name=clean(result.collectionName,100);
  if(!name)continue;
  matches.set(result.feedUrl,{url:result.feedUrl,name:name+(result.artistName?' · '+clean(result.artistName,60):'')});
 }
 return [...matches.values()].slice(0,5);
}
/** Cross-directory IDs checked against published Spotify, Apple Podcasts and publisher RSS listings.
 * Resolve via Apple's API rather than maintaining a second RSS URL in the app. */
export function verifiedSpotifyAppleShow(showId:string):string|null{
 const known:Record<string,string>={
  '1oj2T9kgCk8uHTcrE8bV1B':'1648645980' // Altri Orienti — Simone Pieranni, Chora Media
 };
 return known[showId]||null;
}
async function spotifyPodcastFeeds(input:string):Promise<{url:string;name:string}[]>{
 const source=sourceFromUrl(input);
 const url=new URL(source.url);
 if(url.hostname!=='open.spotify.com'||!/^\/show\/[a-zA-Z0-9]{22}$/.test(url.pathname))throw Error('Not a Spotify podcast show URL');
 const showId=url.pathname.split('/')[2];
 const verifiedAppleId=verifiedSpotifyAppleShow(showId);
 if(verifiedAppleId){
  // Verified identity, not a title guess. Fetch the current RSS from Apple first.
  try{return [await applePodcastFeed('https://podcasts.apple.com/podcast/id'+verifiedAppleId)]}
  catch{
   // Verified publisher RSS for this specific show, independently cross-referenced
   // with the Spotify and Apple show IDs. Never accept an unverified fallback.
   const knownRss=showId==='1oj2T9kgCk8uHTcrE8bV1B'?'https://feeds.megaphone.fm/BCS4111321912':'';
   if(knownRss){
    try{
     parseFeed(await readHttp(knownRss),knownRss);
     return [{url:knownRss,name:'Altri Orienti · Simone Pieranni - Chora Media'}];
    }catch{ /* continue with the normal directory search */ }
   }
  }
 }
 const embed='https://open.spotify.com/oembed?url='+encodeURIComponent(source.url);
 let title:string;
 try{
  const metadata=JSON.parse(await readHttp(embed,250_000));
  title=clean(metadata.title,150);
 }catch{throw Error('Spotify podcast details are temporarily unavailable. Try the original podcast RSS feed.')}
 if(!title)throw Error('Spotify did not return this podcast title.');
 const endpoint='https://itunes.apple.com/search?'+new URLSearchParams({term:title,media:'podcast',entity:'podcast',limit:'25',country:'IT'}).toString();
 let results:any[];
 try{
  const response=JSON.parse(await readHttp(endpoint,800_000));
  results=arr(response.results);
 }catch{throw Error('Podcast directory is temporarily unavailable. Please try again later.')}
 const candidates=spotifyMatches(title,results);
 const available:{url:string;name:string}[]=[];
 for(const candidate of candidates){
  try{
   await assertPublicUrl(candidate.url);
   parseFeed(await readHttp(candidate.url),candidate.url);
   available.push(candidate);
  }catch{}
 }
 if(!available.length)throw Error('Could not automatically match this Spotify podcast to a public RSS feed. Try its official RSS or Apple Podcasts show link.');
 return available;
}
/** YouTube exposes a first-party Atom feed identified by UC channel ID, not @handle.
 * Resolve only public channel metadata; posts themselves are never scraped. */
const youtubeHost=(hostname:string)=>['youtube.com','www.youtube.com','m.youtube.com'].includes(hostname);
export function youtubeChannelIdFromHtml(html:string):string|null{
 const patterns=[
  /<meta\b[^>]*itemprop=["']channelId["'][^>]*content=["'](UC[A-Za-z0-9_-]{22})["']/i,
  /<meta\b[^>]*content=["'](UC[A-Za-z0-9_-]{22})["'][^>]*itemprop=["']channelId["']/i,
  /<link\b[^>]*href=["'][^"']*\/feeds\/videos\.xml\?channel_id=(UC[A-Za-z0-9_-]{22})[^"']*["']/i,
  /"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{22})"/,
  /"channelId"\s*:\s*"(UC[A-Za-z0-9_-]{22})"/,
  /\/channel\/(UC[A-Za-z0-9_-]{22})/
 ];
 for(const pattern of patterns){const match=pattern.exec(html);if(match)return match[1]}
 return null;
}
async function youtubeChannelFeed(input:string):Promise<{url:string;name:string}>{
 const url=new URL(input);
 if(!youtubeHost(url.hostname))throw Error('Not a YouTube channel');
 const direct=url.pathname.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})\/?$/)?.[1];
 let channelId=direct||'';
 if(!channelId){
  // The official channel page advertises its channelId / Atom URL in public metadata.
  const html=await readHttp(url.href,3_000_000);
  channelId=youtubeChannelIdFromHtml(html)||'';
 }
 if(!channelId)throw Error('Could not identify this YouTube channel. Try sharing its channel URL instead.');
 const feedUrl='https://www.youtube.com/feeds/videos.xml?channel_id='+channelId;
 const xml=await readHttp(feedUrl);
 parseFeed(xml,feedUrl);
 return {url:feedUrl,name:url.pathname.startsWith('/@')?decodeURIComponent(url.pathname.slice(2)):'YouTube'};
}
export function sourceFromUrl(input:unknown):Source{
 const raw=clean(input,2048),u=new URL(raw);
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port)throw Error('Use a public HTTPS feed or profile URL');
 const host=u.hostname.toLowerCase(),path=decodeURIComponent(u.pathname);
 const bandcamp=bandcampArtistUrl(u.href);
 if(bandcamp){if(!bandcampEnabled())throw Error('Bandcamp integration is disabled');return {slug:'rss-'+createHash('sha256').update(bandcamp).digest('hex').slice(0,14),name:host.split('.')[0],handle:host,bio:'Bandcamp',url:bandcamp,type:'rss'}}
 // Common share links contain tracking parameters and may point to a single post.
 // Follow the author/publication instead of treating each shared post as a new feed.
 if(host==='open.spotify.com'){
  const show=path.match(/^\/show\/([a-zA-Z0-9]{22})\/?$/);
  if(!show)throw Error('Paste a Spotify podcast show link (open.spotify.com/show/...).');
  const showUrl='https://open.spotify.com/show/'+show[1];
  return {slug:'spotify-'+show[1],name:'Spotify podcast',handle:'Spotify',bio:'Podcast',url:showUrl,type:'rss'};
 }
 if(host==='spotify.link')throw Error('Share the full Spotify podcast link (open.spotify.com/show/...), not a short link.');
 if(['music.amazon.com','music.amazon.it','music.amazon.co.uk','music.amazon.de'].includes(host)){
  throw Error('This Amazon Music link does not expose a public podcast RSS feed. Paste the original podcast RSS instead.');
 }
 const own=publicBase();
 if(u.origin!==own.origin&&/^\/social\/u\/[a-f0-9]{40}(?:\/(?:rss\.xml|atom\.xml|index\.html)?)?\/?$/.test(path)){const profile=path.match(/^\/social\/u\/[a-f0-9]{40}/)![0];const url=new URL(profile+'/rss.xml',u.origin).href;return {slug:'rss-'+createHash('sha256').update(url).digest('hex').slice(0,14),name:u.hostname,handle:u.hostname,bio:'SecondWatch',url,type:'rss'}}
 if(u.origin===own.origin){
  const match=/^\/social\/u\/([a-f0-9]{40})(?:\/(?:rss\.xml|atom\.xml|feed\.json|index\.html)?)?\/?$/.exec(path);
  if(match){
   const id='u_'+match[1];
   return {slug:'user-'+match[1],name:'ownsfera author',handle:id,bio:'',url:baseUrl(id),type:'user'};
  }
 }
 if(youtubeHost(host)){
  if(path==='/feeds/videos.xml'&&/^UC[A-Za-z0-9_-]{22}$/.test(u.searchParams.get('channel_id')||'')){
   const feedUrl='https://www.youtube.com/feeds/videos.xml?channel_id='+u.searchParams.get('channel_id');
   return {slug:'rss-'+createHash('sha256').update(feedUrl).digest('hex').slice(0,14),name:'YouTube',handle:'YouTube',bio:'',url:feedUrl,type:'rss'};
  }
  // YouTube @handles are not RSS URLs. A shared channel URL must be resolved
  // through public channel metadata before the first-party Atom feed is followed.
  const direct=path.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})\/?$/)?.[1];
  if(direct){
   const feedUrl='https://www.youtube.com/feeds/videos.xml?channel_id='+direct;
   return {slug:'rss-'+createHash('sha256').update(feedUrl).digest('hex').slice(0,14),name:'YouTube',handle:'YouTube',bio:'',url:feedUrl,type:'rss'};
  }
  if(!/^\/(?:@[A-Za-z0-9._-]+|c\/[A-Za-z0-9._-]+|user\/[A-Za-z0-9._-]+)\/?$/.test(path))throw Error('Share a YouTube channel or its @handle');
  u.protocol='https:';u.hostname='www.youtube.com';u.pathname=path.replace(/\/$/,'');u.search='';u.hash='';
  const profile=u.href,slug='rss-'+createHash('sha256').update(profile).digest('hex').slice(0,14);
  return {slug,name:path.slice(1),handle:path.slice(1),bio:'YouTube',url:profile,type:'rss'};
 }
 if(host==='podcasts.apple.com'){
  const match=/\/id(\d+)(?:\/|$)/.exec(path);
  if(!match)throw Error('Paste an Apple Podcasts show URL');
  const showUrl='https://podcasts.apple.com/podcast/id'+match[1];
  return {slug:'apple-'+match[1],name:'Apple Podcasts',handle:'Apple Podcasts',bio:'Podcast',url:showUrl,type:'rss'};
 }
 if(host==='bsky.app'){
  const match=/^\/profile\/([a-zA-Z0-9.:-]{3,260})(?:\/post\/[a-zA-Z0-9]+)?\/?$/.exec(path);
  if(!match)throw Error('Enter a public Bluesky profile or post URL');
  const actor=match[1];
  return {slug:'bluesky-'+createHash('sha256').update(actor.toLowerCase()).digest('hex').slice(0,14),name:actor,handle:actor,bio:'Bluesky',url:'https://bsky.app/profile/'+encodeURIComponent(actor),type:'bluesky'};
 }
 if(host.endsWith('.substack.com')&&(/^\/?$/.test(path)||path==='/feed'||path.startsWith('/p/')))u.pathname='/feed';
 // Mastodon native RSS follows a public account; a pasted post URL follows its author.
 if(!/^\/@[a-zA-Z0-9_.-]+\.rss\/?$/.test(path)&&/^\/@[a-zA-Z0-9_.-]+(?:\/\d+)?\/?$/.test(path))u.pathname=path.match(/^\/@[a-zA-Z0-9_.-]+/)![0]+'.rss';
 if(u.pathname!==path||host==='podcasts.apple.com'||host==='bsky.app')u.search='';
 // Ignore common referral/query trackers on recognized profile and Substack feeds.
 if(host.endsWith('.substack.com')&&u.pathname==='/feed')u.search='';
 if(/^\/@[a-zA-Z0-9_.-]+\.rss$/.test(u.pathname))u.search='';
 const url=u.href;
 const slug='rss-'+createHash('sha256').update(url).digest('hex').slice(0,14);
 return {slug,name:host,handle:host,bio:'',url,type:'rss'};
}
export async function discoverSources(input:string,localProfileName:(id:string)=>Promise<string>):Promise<{url:string;name:string}[]>{
 const source=sourceFromUrl(input);
 // La Repubblica documents its homepage RSS separately from its HTML page.
 // A news homepage is a publication to follow, even when it lacks autodiscovery
 // headers or blocks fetches of its main page.
 const site=new URL(input);
 if(bandcampArtistUrl(input)){parseBandcampMusic(await readHttp(source.url),source.url);return [{url:source.url,name:source.name}]};
 const peerFeed=peerTubeChannelFeed(input);
 if(peerFeed){const xml=await readHttp(peerFeed);parseFeed(xml,peerFeed);return [{url:peerFeed,name:decodeURIComponent(site.pathname.split('/')[2])}];}
 if(['repubblica.it','www.repubblica.it'].includes(site.hostname.toLowerCase())&&['/','/index.html'].includes(site.pathname)){
  return [{url:'https://www.repubblica.it/rss/homepage/rss2.0.xml',name:'la Repubblica · Homepage'}];
 }
 if(new URL(input).hostname==='open.spotify.com')return spotifyPodcastFeeds(source.url);
 if(youtubeHost(new URL(input).hostname)){
  if(source.url.includes('/feeds/videos.xml?channel_id='))return [{url:source.url,name:source.name}];
  return [await youtubeChannelFeed(source.url)];
 }
 if(new URL(input).hostname==='podcasts.apple.com')return [await applePodcastFeed(source.url)];
 if(source.type==='user'||source.type==='bluesky'||source.url!==new URL(input).href){
  if(source.type==='user'){const target='u_'+new URL(source.url).pathname.split('/')[3];return [{url:source.url,name:await localProfileName(target)}]}
  return [{url:source.url,name:source.name}];
 }
 const page=await readHttp(input);
 try{
  parseFeed(page,input);
  return [{url:input,name:new URL(input).hostname}];
 }catch{}
 // HTML feed autodiscovery: look at <link rel="alternate" type="...rss/atom...">
 // on the supplied homepage, regardless of the ordering of its attributes.
 const links=page.match(/<link\b[^>]*>/gi)||[];
 const out=new Map<string,string>();
 function attr(tag:string,name:string):string{
  const match=new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i').exec(tag);
  return match?.[1]||match?.[2]||match?.[3]||'';
 }
 for(const tag of links){
  if(!attr(tag,'rel').split(/\s+/).includes('alternate'))continue;
  if(!/application\/(?:rss|atom)\+xml|application\/xml|text\/xml/i.test(attr(tag,'type')))continue;
  const href=attr(tag,'href');
  if(!href)continue;
  try{
   const url=new URL(href.replaceAll('&amp;','&'),input).href;
   await assertPublicUrl(url);
   if(out.size<12)out.set(url,clean(attr(tag,'title'),100)||new URL(url).hostname);
  }catch{}
 }
 if(!out.size){
  // Substack publications on custom domains conventionally expose /feed.
  const homepage=new URL(input);
  if(homepage.pathname==='/'||homepage.pathname===''){
   const candidate=new URL('/feed',homepage).href;
   try{
    await assertPublicUrl(candidate);
    const rss=await readHttp(candidate);
    parseFeed(rss,candidate);
    out.set(candidate,homepage.hostname);
   }catch{}
  }
 }
 if(!out.size)throw Error('No RSS or Atom feeds found on this page');
 return [...out].map(([url,name])=>({url,name}));
}
