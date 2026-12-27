import sharp from 'sharp';
import {FACE_STICKER_SVG,defaultImageTransform,type StoryDesign} from '../../shared/publication-design.js';
export const WIDTH=720,HEIGHT=1280;
/** Flatten the photo's exact 9:16 editor geometry before publishing. Both outputs are newly encoded pixels, never the source. */
export async function renderMaskedStory(source:Buffer,design:StoryDesign){
 if(!design.faceMask)throw Error('Invalid face mask');
 const t=design.imageTransform||defaultImageTransform();
 // Rasterize directly into the fixed viewport: even a 5x zoom cannot allocate a giant rotated canvas.
 const photo=await sharp(source,{limitInputPixels:40_000_000}).resize(WIDTH*2,HEIGHT*2,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
 const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+WIDTH+'" height="'+HEIGHT+'"><rect width="100%" height="100%" fill="'+design.background+'"/><g transform="translate('+(t.x*WIDTH/100)+' '+(t.y*HEIGHT/100)+') rotate('+t.rotation+') scale('+t.scale+')"><image xlink:href="data:image/png;base64,'+photo.toString('base64')+'" x="'+(-WIDTH/2)+'" y="'+(-HEIGHT/2)+'" width="'+WIDTH+'" height="'+HEIGHT+'" preserveAspectRatio="xMidYMid meet"/></g></svg>';
 const pixels=await sharp(Buffer.from(svg)).png().toBuffer();
 const mask='<svg xmlns="http://www.w3.org/2000/svg" width="'+WIDTH+'" height="'+HEIGHT+'">'+design.faceMask.stickers.map(s=>{
  const size=WIDTH*s.size/100;
  return FACE_STICKER_SVG.replace('viewBox="0 0 100 100"','viewBox="0 0 100 100" width="'+size+'" height="'+size+'" x="'+(s.x*WIDTH/100-size/2)+'" y="'+(s.y*HEIGHT/100-size/2)+'"');
 }).join('')+'</svg>';
 const unmasked=await sharp(pixels).webp({quality:90}).toBuffer();
 const masked=await sharp(pixels).composite([{input:Buffer.from(mask)}]).webp({lossless:true}).toBuffer();
 return {masked,unmasked};
}
