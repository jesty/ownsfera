import {MAX_STORY_SECONDS} from './publication-design.js';
export const MAX_VIDEO_INPUT=60_000_000, MAX_VIDEO_OUTPUT=15_000_000;
export const VIDEO_TARGET_BYTES=14_000_000, VIDEO_MAX_SECONDS=300;
export const VIDEO_AUDIO_BITRATE=128_000;
export function videoPlan(duration:number,story:boolean,confirmed:boolean){
 if(!Number.isFinite(duration)||duration<=0)throw Error('Unable to read video');
 const trim=story&&duration>MAX_STORY_SECONDS;
 if(trim&&!confirmed)return {confirmationRequired:true as const,duration};
 const seconds=story?Math.min(duration,MAX_STORY_SECONDS):duration;
 if(seconds>VIDEO_MAX_SECONDS)throw Error('Video exceeds the supported duration');
 const bitrate=Math.min(6_000_000,Math.floor(VIDEO_TARGET_BYTES*8/seconds*.94)-VIDEO_AUDIO_BITRATE);
 if(bitrate<200_000)throw Error('Video exceeds the supported duration');
 return {confirmationRequired:false as const,duration:seconds,bitrate,trim};
}
