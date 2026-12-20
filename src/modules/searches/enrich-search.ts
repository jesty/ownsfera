import type {Item} from './model.js';
type Publication={publishedAt:string;publicationPrecision:'exact'|'approximate'};
type Dependencies<R>={
 pace:(url:string)=>Promise<void>;finished:(url:string)=>void;shouldYield:()=>boolean;now:()=>number;
 fileExists:(path:string)=>Promise<boolean>;listingImagePath:(url:string)=>string;
 publicationTime:(request:R,url:string)=>Promise<Publication|null>;
 cacheImage:(url:string,request:R)=>Promise<string|undefined>;
 screenshot:(request:R,id:string)=>Promise<Buffer|undefined>;
 cacheScreenshot:(id:string,buffer:Buffer)=>Promise<string|undefined>;
};

/** Best-effort serial enrichment. Yield between requests to a newly queued search. */
export async function enrichSearch<R>(items:Item[],fresh:Set<string>,request:R,deps:Dependencies<R>){
 if(deps.shouldYield())return;
 for(const item of items){
  if(item.imagePath&&!await deps.fileExists(item.imagePath))item.imagePath=undefined;
 }
 for(const item of items.filter(i=>!i.publishedAt).sort((a,b)=>(a.publicationCheckedAt||'').localeCompare(b.publicationCheckedAt||'')).slice(0,6)){
  if(deps.shouldYield())return;
  await deps.pace(item.url);
  if(deps.shouldYield())return;
  item.publicationCheckedAt=new Date(deps.now()).toISOString();
  const publication=await deps.publicationTime(request,item.url).finally(()=>deps.finished(item.url));
  if(publication){item.publishedAt=publication.publishedAt;item.publicationPrecision=publication.publicationPrecision}
 }
 for(const item of items.filter(i=>!i.imagePath||i.imageUrl&&i.imagePath!==deps.listingImagePath(i.imageUrl)).slice(0,12)){
  if(deps.shouldYield())return;
  if(item.imageUrl){
   await deps.pace(item.imageUrl);
   if(deps.shouldYield())return;
   item.imagePath=await deps.cacheImage(item.imageUrl,request).finally(()=>deps.finished(item.imageUrl!))||item.imagePath;
  }
  if(deps.shouldYield())return;
  if(!item.imagePath&&fresh.has(item.id)){
   const pic=await deps.screenshot(request,item.id);
   if(pic)item.imagePath=await deps.cacheScreenshot(item.id,pic);
  }
 }
}
