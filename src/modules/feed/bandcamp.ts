import {clean,decodeHtmlEntities,validMedia} from './parser.js';
import type {Item} from './types.js';

/** Experimental integration: enable only with permission to retrieve Bandcamp pages. */
export function bandcampArtistUrl(input:string):string|null{
 const u=new URL(input);
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!/^([a-z0-9][a-z0-9-]*)\.bandcamp\.com$/.test(u.hostname)||['www.bandcamp.com','daily.bandcamp.com','get.bandcamp.com'].includes(u.hostname))return null;
 if(!/^\/(?:music\/?|album\/[^/]+\/?|track\/[^/]+\/?)?$/.test(u.pathname))return null;
 return 'https://'+u.hostname+'/music';
}
export function bandcampEnabled():boolean{return process.env.BANDCAMP_AUTHORIZED_ACCESS==='1'}
type Release={title?:unknown;page_url?:unknown;art_id?:unknown;release_date?:unknown};
export function parseBandcampMusic(html:string,url:string):Item[]{
 const match=/<[^>]+\bdata-client-items=(?:"([^"]*)"|'([^']*)')[^>]*>/i.exec(html);
 if(!match)throw Error('Bandcamp music catalogue metadata unavailable');
 const data:unknown=JSON.parse(decodeHtmlEntities(match[1]??match[2]));
 if(!Array.isArray(data))throw Error('Invalid Bandcamp catalogue');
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
  entries.set(link.href,{id:link.href,title,description:'',link:link.href,image:/^\d+$/.test(art)?validMedia('https://f4.bcbits.com/img/a'+art.padStart(10,'0')+'_10.jpg'):null,publishedAt:Number.isFinite(date)?new Date(date).toISOString():new Date(0).toISOString()});
 }
 if(data.length&&!entries.size)throw Error('Bandcamp catalogue format not recognized');
 return [...entries.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,40);
}
