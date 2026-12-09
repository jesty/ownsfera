import {clean,decodeHtmlEntities,validMedia} from './parser.js';
import type {Item} from './types.js';

export {bandcampArtistUrl} from '../../shared/bandcamp.js';
/** Experimental integration: enable only with permission to retrieve Bandcamp pages. */
export function bandcampEnabled():boolean{return process.env.BANDCAMP_AUTHORIZED_ACCESS==='1'}
type Release={title?:unknown;page_url?:unknown;art_id?:unknown;release_date?:unknown;image?:unknown};

function attribute(tag:string,name:string):string{
 const match=new RegExp('\\b'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i').exec(tag);
 return decodeHtmlEntities(match?.[1]??match?.[2]??'');
}
function plain(html:string):string{return clean(decodeHtmlEntities(html.replace(/<[^>]*>/g,' ')).replace(/\s+/g,' '),300)}
function gridReleases(html:string):Release[]{
 const releases:Release[]=[];
 for(const match of html.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gi)){
  const block=match[0],opening=block.slice(0,block.indexOf('>')+1);
  if(!attribute(opening,'class').split(/\s+/).includes('music-grid-item'))continue;
  const anchor=/<a\b[^>]*>/i.exec(block)?.[0]||'';
  const title=/<(?:p|span|div)\b[^>]*class\s*=\s*["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|span|div)>/i.exec(block)?.[1]||'';
  const img=/<img\b[^>]*>/i.exec(block)?.[0]||'';
  releases.push({page_url:attribute(anchor,'href'),title:plain(title)||attribute(img,'alt'),image:attribute(img,'data-original')||attribute(img,'src'),release_date:attribute(opening,'data-release-date')});
 }
 return releases;
}
function structuredReleases(html:string):Release[]{
 const releases:Release[]=[];
 for(const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  let data:unknown;try{data=JSON.parse(match[1])}catch{continue}
  const visit=(node:unknown,depth=0)=>{
   if(depth>5||!node||typeof node!=='object')return;
   if(Array.isArray(node)){for(const value of node.slice(0,100))visit(value,depth+1);return}
   const value=node as Record<string,unknown>;
   if(['MusicAlbum','MusicRecording'].includes(String(value['@type']))){
    releases.push({title:value.name,page_url:value.url??value['@id'],image:typeof value.image==='string'?value.image:undefined,release_date:value.datePublished});
   }
   for(const key of ['@graph','mainEntity','itemListElement','item'])visit(value[key],depth+1);
  };
  visit(data);
 }
 return releases;
}

export function parseBandcampMusic(html:string,url:string):Item[]{
 const match=/<[^>]+\bdata-client-items=(?:"([^"]*)"|'([^']*)')[^>]*>/i.exec(html);
 let data:unknown[]=[];
 if(match){try{const parsed:unknown=JSON.parse(decodeHtmlEntities(match[1]??match[2]));if(Array.isArray(parsed))data=parsed}catch{/* use the HTML catalogue fallback */}}
 const fallback=[...gridReleases(html),...structuredReleases(html)];
 if(!data.length&&!fallback.length){if(match&&decodeHtmlEntities(match[1]??match[2]).trim()==='[]')return [];throw Error('Bandcamp music catalogue metadata unavailable')}
 data=[...fallback,...data];
 const origin=new URL(url).origin;
 const entries=new Map<string,Item>();
 for(const raw of data.slice(0,100)){
  if(!raw||typeof raw!=='object')continue;
  const entry=raw as Release;
  const title=clean(entry.title,300);
  if(!title||typeof entry.page_url!=='string')continue;
  let link:URL;
  try{link=new URL(entry.page_url,origin)}catch{continue}
  if(link.origin!==origin||!/^\/(?:album|track)\/[^/]+\/?$/.test(link.pathname)||link.username||link.password)continue;
  link.search='';link.hash='';
  const art=String(entry.art_id??'');
  const date=Date.parse(typeof entry.release_date==='string'?entry.release_date:'');
  entries.set(link.href,{id:link.href,title,description:'',link:link.href,image:/^\d+$/.test(art)?validMedia('https://f4.bcbits.com/img/a'+art.padStart(10,'0')+'_10.jpg'):validMedia(entry.image),publishedAt:Number.isFinite(date)?new Date(date).toISOString():new Date(0).toISOString()});
 }
 if(data.length&&!entries.size)throw Error('Bandcamp catalogue format not recognized');
 return [...entries.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,40);
}
