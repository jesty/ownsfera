import {defaultImageQuality,type ImageQuality} from '../../../src/shared/image-quality.js';
export function photoQuality():ImageQuality{return (typeof window==='undefined'?undefined:(window as Window & {__VW_IMAGE_QUALITY__?:ImageQuality}).__VW_IMAGE_QUALITY__)||defaultImageQuality}
/** Resize full-resolution camera photos before uploading them. The 15 MB limit is applied after compression. */
export async function preparePhoto(file:File):Promise<File>{
 if(!file.type.startsWith('image/'))return file;
 const settings=photoQuality();
 let bitmap:ImageBitmap;
 // Decode close to upload resolution on Chrome/Android to avoid huge camera bitmaps.
 // Older browsers may not support resize options; the canvas still scales down safely.
 try{bitmap=await createImageBitmap(file,{resizeWidth:settings.publicationSize,resizeQuality:'high'})}
 catch{bitmap=await createImageBitmap(file)}
 try{
  if(!bitmap.width||!bitmap.height)throw Error('Invalid image dimensions');
  const ratio=Math.min(1,settings.publicationSize/Math.max(bitmap.width,bitmap.height));
  const targetW=Math.max(1,Math.round(bitmap.width*ratio));
  const targetH=Math.max(1,Math.round(bitmap.height*ratio));
  const canvas=document.createElement('canvas');
  canvas.width=targetW;canvas.height=targetH;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw Error('Canvas is unavailable');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,0,targetW,targetH);
  const data=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image encoding failed')),'image/jpeg',settings.clientQuality/100));
  return new File([data],(file.name.replace(/\.[^.]*$/,'')||'photo')+'.jpg',{type:'image/jpeg',lastModified:Date.now()});
 }finally{bitmap.close()}
}
