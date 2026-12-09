import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {videoPlan} from './shared/video-quality.js';
import {prepareVideo} from './modules/publications/video-preparation.js';
const execute=promisify(execFile);
test('video plan requires trim consent only for stories and budgets bitrate',()=>{
 assert.deepEqual(videoPlan(45,true,false),{confirmationRequired:true,duration:45});
 const story=videoPlan(45,true,true);assert.equal(story.duration,30);
 assert.equal(videoPlan(45,false,false).duration,45);
 assert.equal(videoPlan(7.8,true,false).confirmationRequired,false);
 for(const d of [NaN,0,-1])assert.throws(()=>videoPlan(d,true,false),/Unable to read/);
 assert.throws(()=>videoPlan(301,false,false),/duration/);
});
test('FFmpeg physically trims a video and produces H.264 MP4 with sound',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ownsfera-video-test-'));
 try{
  const path=join(dir,'source.mp4');
  await execute('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=64x96:r=10','-f','lavfi','-i','sine=frequency=440','-t','31','-c:v','libx264','-threads','1','-c:a','aac','-y',path]);
  const raw=await readFile(path);const pending=await prepareVideo(raw,true,false);assert.equal(pending.confirmationRequired,true);
  const result=await prepareVideo(raw,true,true);assert.equal(result.confirmationRequired,false);
  if(!('bytes' in result))throw Error('Missing output');
  assert.ok(result.duration<=30);assert.ok(result.bytes.length<15_000_000);
  const output=join(dir,'output.mp4');await writeFile(output,result.bytes);
  const {stdout}=await execute('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height:format=duration','-of','json',output]);const meta=JSON.parse(stdout);assert.equal(meta.streams[0].codec_name,'h264');assert.equal(meta.streams[0].width,64);assert.equal(meta.streams[0].height,96);assert.equal(meta.streams[1].codec_name,'aac');assert.ok(Number(meta.format.duration)<=30.1);
  await assert.rejects(prepareVideo(Buffer.from('invalid'),true,false),/could not be processed/);
  await assert.rejects(prepareVideo(Buffer.alloc(0),true,false),/exceeds/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
