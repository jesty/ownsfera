import {MAX_STORY_SECONDS} from '../../../src/shared/publication-design.js';
import {MAX_VIDEO_INPUT} from '../../../src/shared/video-quality.js';
import {t} from '../../shared/i18n';
export type PreparedVideo={url:string;duration:number;kind:'video'};
export async function prepareVideo(file:File,story:boolean,signal:AbortSignal,confirmTrim:(duration:number)=>boolean=duration=>window.confirm(t('This video is longer than the maximum story duration. Only the first 30 seconds will be kept. Continue?')+' ('+Math.ceil(duration)+' s)'),restricted=false):Promise<PreparedVideo|null>{
 if(file.size>MAX_VIDEO_INPUT)throw Error('Video exceeds 60 MB');
 const send=async(trim:boolean)=>{
  const response=await fetch(restricted?'/api/social/private-media':'/api/social/media',{method:'POST',headers:{'Content-Type':file.type,'X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||'','X-Ownsfera-Video-Story':story?'1':'0','X-Ownsfera-Video-Trim':trim?'1':'0'},body:file,signal});
  const data=await response.json();
  if(response.status===409&&story&&Number(data.duration)>MAX_STORY_SECONDS&&!trim)return {needsTrim:true as const,duration:Number(data.duration)};
  if(!response.ok)throw Error(data.error||'Video could not be processed. Please choose another one.');
  if(data.kind!=='video'||typeof data.url!=='string'||!Number.isFinite(data.duration)||data.duration<=0)throw Error('Invalid video response');
  return {needsTrim:false as const,video:{url:data.url,duration:data.duration,kind:'video' as const}};
 };
 const first=await send(false);
 if(!first.needsTrim)return first.video;
 if(signal.aborted||!confirmTrim(first.duration))return null;
 const second=await send(true);
 if(second.needsTrim)throw Error('Video could not be processed. Please choose another one.');
 return second.video;
}
