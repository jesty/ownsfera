import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareVideo} from '../social/features/media/prepare-video.ts';
test('video preparation asks before trimming and retries only with consent',async()=>{
 const original=globalThis.fetch,win=Object.getOwnPropertyDescriptor(globalThis,'window');
 const calls=[];Object.defineProperty(globalThis,'window',{configurable:true,value:{__VW_ACCOUNT_ID__:'profile'}});
 globalThis.fetch=async(url,options)=>{calls.push(options);return options.headers['X-Ownsfera-Video-Trim']==='1'?new Response(JSON.stringify({kind:'video',url:'/processed.mp4',duration:30}),{status:201}):new Response(JSON.stringify({duration:45}),{status:409})};
 try{
  const file=new File(['video'],'clip.mp4',{type:'video/mp4'}),signal=new AbortController().signal;
  assert.equal(await prepareVideo(file,true,signal,()=>false),null);assert.equal(calls.length,1);
  const result=await prepareVideo(file,true,signal,d=>{assert.equal(d,45);return true});
  assert.equal(result.duration,30);assert.equal(calls.length,3);assert.equal(calls[2].headers['X-Ownsfera-Video-Trim'],'1');
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Invalid video'}),{status:400});await assert.rejects(prepareVideo(file,false,signal),/Invalid video/);
  globalThis.fetch=async()=>new Response(JSON.stringify({kind:'file'}),{status:201});await assert.rejects(prepareVideo(file,false,signal),/Invalid video response/);
 }finally{globalThis.fetch=original;if(win)Object.defineProperty(globalThis,'window',win);else Reflect.deleteProperty(globalThis,'window')}
});
