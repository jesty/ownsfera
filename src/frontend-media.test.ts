import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePhoto} from '../social/features/media/prepare-photo.js';
import {uploadError} from '../social/features/media/upload-error.js';

function imageFixture(options:{width?:number;height?:number;legacy?:boolean;noContext?:boolean;noBlob?:boolean}={}){
 const calls:{decode:unknown[];draw:unknown[][];encode:unknown[][];closed:number}={decode:[],draw:[],encode:[],closed:0};
 const bitmap={width:options.width??4000,height:options.height??2000,close:()=>{calls.closed++}};
 const canvas={width:0,height:0,getContext:()=>options.noContext?null:{drawImage:(...args:unknown[])=>{calls.draw.push(args)}},toBlob:(callback:(blob:Blob|null)=>void,...args:unknown[])=>{calls.encode.push(args);callback(options.noBlob?null:new Blob(['jpeg'],{type:'image/jpeg'}))}};
 const restore: (()=>void)[]=[];
 for(const [key,value] of Object.entries({createImageBitmap:async(_file:File,settings?:unknown)=>{calls.decode.push(settings);if(options.legacy&&settings)throw Error('Unsupported resize');return bitmap},document:{createElement:(tag:string)=>{assert.equal(tag,'canvas');return canvas}}})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  restore.push(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key)});
 }
 return {calls,canvas,bitmap,restore:()=>restore.reverse().forEach(fn=>fn())};
}
const image=(name='camera.png')=>new File(['original'],name,{type:'image/png'});
test('photo preparation preserves non-image uploads',async()=>{
 const file=new File(['video'],'clip.mp4',{type:'video/mp4'});
 assert.equal(await preparePhoto(file),file);
});
test('photo preparation scales camera image and encodes JPEG',async()=>{
 const f=imageFixture();
 try{
  const result=await preparePhoto(image());
  assert.equal(result.name,'camera.jpg');assert.equal(result.type,'image/jpeg');
  assert.equal(await result.text(),'jpeg');
  assert.deepEqual(f.calls.decode,[{resizeWidth:2048,resizeQuality:'high'}]);
  assert.equal(f.canvas.width,2048);assert.equal(f.canvas.height,1024);
  assert.deepEqual(f.calls.draw,[[f.bitmap,0,0,2048,1024]]);
  assert.deepEqual(f.calls.encode,[['image/jpeg',0.92]]);
  assert.equal(f.calls.closed,1);
 }finally{f.restore()}
});
test('photo preparation falls back for older decoders and does not upscale',async()=>{
 const f=imageFixture({width:400,height:800,legacy:true});
 try{
  const result=await preparePhoto(image('.png'));
  assert.equal(result.name,'photo.jpg');assert.equal(f.canvas.width,400);assert.equal(f.canvas.height,800);
  assert.equal(f.calls.decode.length,2);assert.equal(f.calls.decode[1],undefined);assert.equal(f.calls.closed,1);
 }finally{f.restore()}
});
test('photo preparation releases decoded image on validation and encoding errors',async()=>{
 for(const [options,error] of [[{width:0},/Invalid image dimensions/],[{noContext:true},/Canvas is unavailable/],[{noBlob:true},/Image encoding failed/]] as const){
  const f=imageFixture(options);
  try{await assert.rejects(preparePhoto(image()),error);assert.equal(f.calls.closed,1)}
  finally{f.restore()}
 }
});
test('upload errors translate known failures and preserve unknown messages',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 try{
  assert.equal(uploadError('Invalid image dimensions'),'This photo has an unusually high resolution. Please try taking it again or choosing a smaller image.');
  assert.equal(uploadError('exceeds 15 MB'),'Photo or video exceeds 15 MB. Choose a smaller file.');
  assert.equal(uploadError('unsupported media type'),'This photo or video format is not supported.');
  assert.equal(uploadError('Canvas is unavailable'),'The photo could not be processed. Please choose another one.');
  assert.equal(uploadError('Network unavailable'),'Network unavailable');
 }finally{if(old)Object.defineProperty(globalThis,'window',old);else Reflect.deleteProperty(globalThis,'window')}
});
