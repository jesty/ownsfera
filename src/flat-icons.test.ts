import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {flatIconMarkup,flatIcons,restrictedIcon} from './shared/flat-icons.js';
import {FACE_STICKER_SVG} from './shared/publication-design.js';
import {renderMaskedStory} from './modules/publications/masked-story.js';

test('flat icons use the same static SVG geometry and visibility semantics',()=>{
 assert.deepEqual(restrictedIcon('circles'),{name:'circles',label:'Trusted circles'});
 assert.deepEqual(restrictedIcon('private'),{name:'private',label:'Only me'});
 assert.deepEqual(restrictedIcon(),{name:'lock',label:'Restricted publication'});
 for(const name of ['circles','private','lock','delete','public','emoji','close','mask','chevron-down'] as const){
  const html=flatIconMarkup(name);
  assert.match(html,new RegExp('data-icon="'+name+'"'));
  assert.match(html,/stroke="currentColor"/);
  for(const shape of flatIcons[name]){if('d' in shape&&typeof shape.d==='string')assert.ok(html.includes(shape.d));else if('r' in shape)assert.ok(html.includes('r="'+shape.r+'"'))}
 }
});
test('peeking-face mask has transparent corners but no transparent gaps inside face',async()=>{
 const {data,info}=await sharp(Buffer.from(FACE_STICKER_SVG)).resize(100,100).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const alpha=(x:number,y:number)=>data[(y*info.width+x)*4+3];
 // The pupil is visible only in the narrow gap between two opaque fingers.
 const rgb=(x:number,y:number)=>[...data.subarray((y*info.width+x)*4,(y*info.width+x)*4+3)];
 assert.deepEqual(rgb(66,41),[255,206,83]);
 assert.deepEqual(rgb(82,41),[255,206,83]);
 assert.ok(rgb(74,41).every(channel=>channel<100));

 for(const [x,y] of [[0,0],[99,0],[0,99],[99,99]])assert.equal(alpha(x,y),0);
 for(let y=20;y<=80;y++)for(let x=20;x<=80;x++)assert.equal(alpha(x,y),255,'opaque face '+x+','+y);
 const design={background:'#000000',layers:[],faceMask:{circleId:'circle',stickers:[{id:'one',x:50,y:50,size:50}]}};
 const source=async(background:string)=>sharp({create:{width:720,height:1280,channels:3,background}}).png().toBuffer();
 const a=await renderMaskedStory(await source('#ff0000'),design),b=await renderMaskedStory(await source('#00ff00'),design);
 const pixel=async(buffer:Buffer,x:number,y:number)=>[...await sharp(buffer).extract({left:x,top:y,width:1,height:1}).removeAlpha().raw().toBuffer()];
 assert.deepEqual(await pixel(a.masked,360,640),await pixel(b.masked,360,640));
 assert.notDeepEqual(await pixel(a.masked,190,470),await pixel(b.masked,190,470));
 assert.notDeepEqual(await pixel(a.unmasked,360,640),await pixel(b.unmasked,360,640));
});
