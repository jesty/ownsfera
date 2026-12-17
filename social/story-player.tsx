import React,{useEffect,useRef,useState} from 'react';
type Embed={kind:'youtube'|'peertube';url:string;source:string};
export default function StoryPlayer({embed,paused,muted,audioCommand,onEnded,onPlaybackDelta,onUnavailable,t}:{embed:Embed;paused:boolean;muted:boolean;audioCommand:React.MutableRefObject<((muted:boolean)=>void)|null>;onEnded:()=>void;onPlaybackDelta:(seconds:number)=>void;onUnavailable:()=>void;t:(s:string)=>string}){
 const frame=useRef<HTMLIFrameElement>(null),callbacks=useRef({onEnded,onPlaybackDelta,onUnavailable,paused,muted});
 callbacks.current={onEnded,onPlaybackDelta,onUnavailable,paused,muted};
 const [failed,setFailed]=useState(false);
 const lastTime=useRef<number|null>(null);
 const playing=useRef(false);
 const reportTime=(time:unknown)=>{if(typeof time!=='number'||!Number.isFinite(time))return;const previous=lastTime.current;lastTime.current=time;if(previous!==null&&playing.current&&!callbacks.current.paused&&time>previous)callbacks.current.onPlaybackDelta(Math.min(time-previous,1))};
 const origin=new URL(embed.url).origin;
 const url=new URL(embed.url);
 if(embed.kind==='youtube'){url.searchParams.set('enablejsapi','1');url.searchParams.set('origin',location.origin);url.searchParams.set('playsinline','1');url.searchParams.set('autoplay','1');url.searchParams.set('mute','1');url.searchParams.set('controls','0')}
 else{url.searchParams.set('api','1');url.searchParams.set('autoplay','1');url.searchParams.set('muted','1');url.searchParams.set('controls','0')}
 const command=(name:string,args:unknown[]=[])=>{
  const target=frame.current?.contentWindow;if(!target)return;
  if(embed.kind==='youtube')target.postMessage(JSON.stringify({event:'command',func:name,args}),origin);
  else target.postMessage(JSON.stringify({context:'player.js',version:'0.0.11',method:name,value:args[0],listener:args[1]}),origin);
 };
 useEffect(()=>{const toggle=(value:boolean)=>{if(embed.kind==='youtube')command(value?'mute':'unMute');else command(value?'mute':'unmute')};audioCommand.current=toggle;return()=>{if(audioCommand.current===toggle)audioCommand.current=null}},[embed.url,embed.kind]);
 useEffect(()=>{
  if(failed)return;
  const target=frame.current?.contentWindow;if(!target)return;
  const listen=(e:MessageEvent)=>{
   if(e.origin!==origin||e.source!==target)return;
   let m=e.data;if(typeof m==='string'){try{m=JSON.parse(m)}catch{return}}
   if(!m||typeof m!=='object')return;
   if(embed.kind==='peertube'){
    if(m.context!=='player.js')return;
    if(m.event==='ready'){for(const event of ['play','pause','ended','timeupdate','error'])command('addEventListener',[event,'story-'+event]);command(callbacks.current.paused?'pause':'play');command(callbacks.current.muted?'mute':'unmute')}
    if(m.event==='play'){playing.current=true;lastTime.current=null}
    if(m.event==='pause'){playing.current=false;lastTime.current=null}
    if(m.event==='timeupdate'){reportTime(m.value?.seconds)}
    if(m.event==='ended'&&!callbacks.current.paused)callbacks.current.onEnded();
    if(m.event==='error')setFailed(true);
    return;
   }
   const state=m.event==='onStateChange'?m.info:m.info?.playerState;
   if(typeof state==='number'){if(state!==1||!playing.current)lastTime.current=null;playing.current=state===1}
   if(m.event==='infoDelivery')reportTime(m.info?.currentTime);
   if(m.event==='onReady'||m.event==='infoDelivery'||m.event==='onStateChange'){if(callbacks.current.paused)command('pauseVideo');if(m.event==='onReady'||m.event==='infoDelivery'&&typeof m.info?.muted==='boolean'&&m.info.muted!==callbacks.current.muted)command(callbacks.current.muted?'mute':'unMute')}
   if(m.event==='onError'){setFailed(true);return}
   if((m.event==='onStateChange'?m.info:m.info?.playerState)===0&&!callbacks.current.paused)callbacks.current.onEnded();
  };
  window.addEventListener('message',listen);
  const handshake=embed.kind==='youtube'?setInterval(()=>{target.postMessage(JSON.stringify({event:'listening',id:'story'}),origin);command('addEventListener',['onReady']);command('addEventListener',['onStateChange']);command('addEventListener',['onError'])},500):undefined;
  return ()=>{window.removeEventListener('message',listen);clearInterval(handshake)};
 },[embed.url,embed.kind,failed]);
 useEffect(()=>{lastTime.current=null;command(embed.kind==='youtube'?(paused?'pauseVideo':'playVideo'):(paused?'pause':'play'))},[paused,embed.kind]);
 useEffect(()=>{command(muted?'mute':embed.kind==='youtube'?'unMute':'unmute')},[muted,embed.kind]);
 useEffect(()=>{if(failed)callbacks.current.onUnavailable()},[failed]);
 return <div className="sw-story-embed">
  {failed?<p className="sw-story-video-error">{t('Preview unavailable; the link will still work.')}</p>:<iframe ref={frame} src={url.href} title={t('Embedded video')} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen onError={()=>setFailed(true)}/>}
 </div>;
}
