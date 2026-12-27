export const MAX_POST_IMAGES=10, MAX_STORY_SECONDS=30;
/** Video progress follows media time, not wall-clock time; only ended advances the story. */
export function storyVideoProgress(currentTime:number,duration:number):number{return Number.isFinite(currentTime)&&Number.isFinite(duration)&&duration>0?Math.max(0,Math.min(1,currentTime/duration)):0;}
export type StoryLayer={id:string;text:string;x:number;y:number;size:number;color:string};
export type StoryImageTransform={x:number;y:number;scale:number;rotation:number};
export type FaceSticker={id:string;x:number;y:number;size:number};
export type FaceMask={circleId:string;stickers:FaceSticker[]};
// A solid, opaque tile, shared by the editor and server rasterizer. No transparent holes.
export const FACE_STICKER_SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#57351e"/><circle cx="18" cy="46" r="13" fill="#bf8150"/><circle cx="82" cy="46" r="13" fill="#bf8150"/><ellipse cx="50" cy="51" rx="34" ry="39" fill="#996034"/><ellipse cx="50" cy="58" rx="27" ry="29" fill="#f3c58f"/><ellipse cx="50" cy="70" rx="10" ry="5" fill="#693b26"/><rect x="22" y="35" width="27" height="29" rx="11" fill="#edb576" stroke="#57351e" stroke-width="2"/><rect x="51" y="35" width="27" height="29" rx="11" fill="#edb576" stroke="#57351e" stroke-width="2"/><path d="M29 40v13m8-13v13m26-13v13m8-13v13" stroke="#a56a40" stroke-width="3" stroke-linecap="round"/></svg>';
export const FACE_STICKER_SRC='data:image/svg+xml,'+encodeURIComponent(FACE_STICKER_SVG);
export type StoryDesign={background:string;layers:StoryLayer[];duration?:number;imageTransform?:StoryImageTransform;linkTransform?:StoryImageTransform;faceMask?:FaceMask};
export const defaultImageTransform=():StoryImageTransform=>({x:50,y:50,scale:1,rotation:0});
export function validateImageTransform(value:unknown):StoryImageTransform{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid story image transform');
 const v=value as StoryImageTransform;
 if(!bounded(v.x,-50,150)||!bounded(v.y,-50,150)||!bounded(v.scale,.1,5)||!bounded(v.rotation,-180,180))throw Error('Invalid story image transform');
 return {x:v.x,y:v.y,scale:v.scale,rotation:v.rotation};
}
const color=(v:unknown)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v);
const bounded=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export const defaultStoryDesign=():StoryDesign=>({background:'#7446d9',layers:[]});
export function validateStoryDesign(value:unknown):StoryDesign{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid story design');
 const v=value as StoryDesign;
 if(!color(v.background)||!Array.isArray(v.layers)||v.layers.length>12)throw Error('Invalid story design');
 const ids=new Set<string>();
 const layers=v.layers.map(l=>{
  if(!l||typeof l.id!=='string'||!/^[-a-z0-9]{1,60}$/i.test(l.id)||ids.has(l.id)||typeof l.text!=='string'||!l.text.trim()||l.text.length>200||!bounded(l.x,5,95)||!bounded(l.y,5,95)||!bounded(l.size,3,18)||!color(l.color))throw Error('Invalid story layer');
  ids.add(l.id);return {id:l.id,text:l.text,x:l.x,y:l.y,size:l.size,color:l.color};
 });
 let faceMask:FaceMask|undefined;
 if(v.faceMask!==undefined){
  const m=v.faceMask;
  if(!m||typeof m.circleId!=='string'||!/^[-a-f0-9]{36}$/.test(m.circleId)||!Array.isArray(m.stickers)||!m.stickers.length||m.stickers.length+layers.length>12)throw Error('Invalid face mask');
  faceMask={circleId:m.circleId,stickers:m.stickers.map(a=>{
   if(!a||typeof a.id!=='string'||!/^[-a-z0-9]{1,60}$/i.test(a.id)||ids.has(a.id)||!bounded(a.x,5,95)||!bounded(a.y,5,95)||!bounded(a.size,5,100))throw Error('Invalid face sticker');
   ids.add(a.id);return {id:a.id,x:a.x,y:a.y,size:a.size};
  })};
 }
 if(v.duration!==undefined&&!bounded(v.duration,0.1,MAX_STORY_SECONDS))throw Error('Story video must be 30 seconds or shorter');
 return {background:v.background,layers,...(faceMask?{faceMask}:{}),...(v.duration===undefined?{}:{duration:v.duration}),...(v.imageTransform===undefined?{}:{imageTransform:validateImageTransform(v.imageTransform)}),...(v.linkTransform===undefined?{}:{linkTransform:validateImageTransform(v.linkTransform)})};
}
export type GesturePoint={x:number;y:number};
export function transformStoryImage(base:StoryImageTransform,start:GesturePoint[],end:GesturePoint[],width:number,height:number):StoryImageTransform{
 if(!start.length||start.length!==end.length||width<=0||height<=0)return base;
 const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
 const center=(p:GesturePoint[])=>({x:p.reduce((n,v)=>n+v.x,0)/p.length,y:p.reduce((n,v)=>n+v.y,0)/p.length});
 const a=center(start),b=center(end);let scale=base.scale,rotation=base.rotation;
 let dx=b.x-a.x,dy=b.y-a.y;
 if(start.length===2){
  const vector=(p:GesturePoint[])=>({x:p[1].x-p[0].x,y:p[1].y-p[0].y});const u=vector(start),v=vector(end),len=Math.hypot(u.x,u.y);
  if(len>2){const angle=Math.atan2(v.y,v.x)-Math.atan2(u.y,u.x);scale=clamp(base.scale*Math.hypot(v.x,v.y)/len,.1,5);const factor=scale/base.scale;
   const ox=base.x*width/100-a.x,oy=base.y*height/100-a.y;dx=b.x+(ox*Math.cos(angle)-oy*Math.sin(angle))*factor-base.x*width/100;dy=b.y+(ox*Math.sin(angle)+oy*Math.cos(angle))*factor-base.y*height/100;
   rotation=((base.rotation+angle*180/Math.PI+540)%360)-180;
  }
 }
 return {x:clamp(base.x+dx/width*100,-50,150),y:clamp(base.y+dy/height*100,-50,150),scale,rotation};
}
export function validateGallery(value:unknown,owner:string,origin:string,restricted=false):string[]{
 if(!Array.isArray(value)||!value.length||value.length>MAX_POST_IMAGES)throw Error('Invalid photo gallery');
 const prefix=(restricted?'/social/private-media/':'/social/media/')+owner.slice(2)+'/';
 return value.map(v=>{
  if(typeof v!=='string')throw Error('Invalid gallery image');
  let u:URL;try{u=new URL(v)}catch{throw Error('Invalid gallery image')}
  if(u.origin!==origin||u.username||u.password||u.search||u.hash||!u.pathname.startsWith(prefix)||!(/^[a-f0-9]{64}\.webp$/.test(u.pathname.slice(prefix.length))))throw Error('Invalid gallery image');
  return u.href;
 });
}
