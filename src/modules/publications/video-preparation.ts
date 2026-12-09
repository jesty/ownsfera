import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WorkGate} from '../../performance.js';
import {videoPlan,MAX_VIDEO_INPUT,MAX_VIDEO_OUTPUT,VIDEO_AUDIO_BITRATE} from '../../shared/video-quality.js';
const execute=promisify(execFile);
const gate=new WorkGate(1,1);
type Probe={format?:{duration?:string};streams?:{codec_type?:string;codec_name?:string;width?:number;height?:number;pix_fmt?:string;avg_frame_rate?:string}[]};
async function probe(path:string):Promise<Probe>{
 const {stdout}=await execute('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate','-of','json',path],{timeout:10000,maxBuffer:65536});
 return JSON.parse(stdout);
}
export function videoArguments(input:string,output:string,duration:number,bitrate:number):string[]{
 return ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-threads','1','-i',input,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-t',String(duration),'-vf',"scale=w='min(1080,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30",'-filter_threads','1','-c:v','libx264','-threads','1','-preset','veryfast','-pix_fmt','yuv420p','-b:v',String(bitrate),'-maxrate',String(bitrate),'-bufsize',String(bitrate),'-c:a','aac','-b:a',String(VIDEO_AUDIO_BITRATE),'-movflags','+faststart','-fs',String(MAX_VIDEO_OUTPUT),'-y',output];
}
export async function prepareVideo(raw:Buffer,story:boolean,confirmed:boolean){
 if(!raw.length||raw.length>MAX_VIDEO_INPUT)throw Error('Video exceeds 60 MB');
 return gate.run(async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ownsfera-video-'));
  try{
   const input=join(dir,'input'),output=join(dir,'video.mp4');await writeFile(input,raw,{mode:0o600});
   const info=await probe(input),video=info.streams?.find(s=>s.codec_type==='video');
   if(!video||!video.width||!video.height||video.width*video.height>40_000_000)throw Error('Invalid video dimensions');
   const plan=videoPlan(Number(info.format?.duration),story,confirmed);
   if(plan.confirmationRequired)return plan;
   await execute('ffmpeg',videoArguments(input,output,plan.duration,plan.bitrate),{timeout:120000,maxBuffer:65536});
   const size=(await stat(output)).size,final=await probe(output),duration=Number(final.format?.duration);
   if(!size||size>MAX_VIDEO_OUTPUT||!Number.isFinite(duration)||duration<=0||Math.abs(duration-plan.duration)>.25)throw Error('Video could not be processed within the size limit');
   return {confirmationRequired:false as const,bytes:await readFile(output),duration:Math.min(duration,plan.duration)};
  }catch(e){if(e instanceof Error&&/^(Invalid video|Video exceeds|Unable to read|Video could not)/.test(e.message))throw e;throw Error('Video could not be processed. Please choose another one.')}
  finally{await rm(dir,{recursive:true,force:true})}
 });
}
