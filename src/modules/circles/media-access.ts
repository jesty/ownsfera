import {storyExpired} from '../../shared/publication-placement.js';
import {database,storageReady} from '../../sqlite-store.js';
import {baseUrl,publicBase} from '../feed/public-urls.js';
import {canReadCircle,canReadPost,restrictedVersion} from './repository.js';
import {ageAllowed} from '../../age-rating.js';
import {profileAge,urlBlocked} from '../../family-store.js';
import {maskedImages} from '../publications/masked-variants.js';
import type {Post} from '../feed/types.js';

export const privateMediaPattern=/^\/social\/private-media\/([a-f0-9]{40})\/([a-f0-9]{64})\.(webp|mp4|webm|pdf|txt|zip|docx|xlsx)$/;
export function isPrivateMediaUrl(value:string,owner:string,origin=publicBase().origin){
 try{const u=new URL(value);return u.origin===origin&&!u.username&&!u.password&&!u.search&&!u.hash&&privateMediaPattern.exec(u.pathname)?.[1]===owner.slice(2)}catch{return false}
}
export function privateMediaReferenced(path:string,viewer?:string){
 const match=privateMediaPattern.exec(path);if(!match||!storageReady())return false;
 const owner='u_'+match[1],url=new URL(path,publicBase()).href;
 const actor=viewer&&new URL(viewer).origin===publicBase().origin?'u_'+new URL(viewer).pathname.split('/')[3]:undefined;
 for(const row of database().prepare('SELECT data FROM publications WHERE owner=?').iterate(owner)){
  const saved=JSON.parse(String(row.data)) as Post;
  if(storyExpired(saved))continue;
  const variants=maskedImages(saved);
  if(variants.length){
   // A grant for photo A must never authorize the unmasked bytes of photo B.
   if(variants.some(v=>v.image===url&&(!viewer||canReadCircle(owner,v.circleId,viewer)))&&(!actor||ageAllowed(profileAge(actor),saved)&&!urlBlocked(actor,url,saved.link)))return true;
   continue;
  }
  const post=restrictedVersion(saved);
  if(!post||!(post.image===url||post.images?.includes(url)))continue;
  if(!viewer||canReadPost(owner,post,viewer)&&(!actor||ageAllowed(profileAge(actor),post)&&!urlBlocked(actor,url,post.link)))return true;
 }
 return false;
}
export function canReadPrivateMedia(path:string,viewer:string){
 const match=privateMediaPattern.exec(path);
 if(!match)return false;
 return viewer===baseUrl('u_'+match[1])||privateMediaReferenced(path,viewer);
}

/** Browser requests for delegated profiles carry the explicitly authorized profile. */
export function displayPrivateMedia<T extends {image:string|null;images?:string[]}>(item:T,viewer:string):T{
 const media=(url:string)=>{const u=new URL(url);if(u.origin!==publicBase().origin||!privateMediaPattern.test(u.pathname))return url;u.searchParams.set('profile',viewer);return u.href};
 return {...item,image:item.image?media(item.image):null,images:item.images?.map(media)};
}
