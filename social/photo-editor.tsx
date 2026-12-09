import {photoQuality} from './features/media/prepare-photo';
import React,{useEffect,useRef,useState} from 'react';

/** A small, self-contained image editor: local canvas only, no extra dependency or server upload. */
export default function PhotoEditor({file,onApply,onCancel,avatar=false}:{
 file:File;onApply:(edited:File)=>void;onCancel:()=>void;avatar?:boolean;
}){
 const canvasRef=useRef<HTMLCanvasElement|null>(null);
 const imageRef=useRef<ImageBitmap|null>(null);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [rotation,setRotation]=useState(0),[zoom,setZoom]=useState(1);
 const [ratio,setRatio]=useState<'original'|'square'|'landscape'|'portrait'>(avatar?'square':'original');
 const [offset,setOffset]=useState({x:0,y:0});
 const dragging=useRef<{x:number;y:number;offsetX:number;offsetY:number}|null>(null);
 useEffect(()=>{
  let cancelled=false;
  setReady(false);setError('');setRotation(0);setZoom(1);setOffset({x:0,y:0});setRatio(avatar?'square':'original');
  void (async()=>{
   try{
    let bitmap:ImageBitmap;
    try{bitmap=await createImageBitmap(file,{resizeWidth:photoQuality().publicationSize,resizeQuality:'high'})}
    catch{bitmap=await createImageBitmap(file)}
    if(cancelled){bitmap.close();return}
    imageRef.current=bitmap;setReady(true);
   }catch{if(!cancelled)setError('Unable to open this photo.')}
  })();
  return ()=>{cancelled=true;imageRef.current?.close();imageRef.current=null};
 },[file,avatar]);
 const bitmap=imageRef.current;
 const baseRatio=bitmap?(rotation%180===0?bitmap.width/bitmap.height:bitmap.height/bitmap.width):1;
 const aspect=ratio==='square'?1:ratio==='landscape'?4/3:ratio==='portrait'?3/4:baseRatio;
 const draw=(canvas:HTMLCanvasElement,w:number,h:number)=>{
  const image=imageRef.current;if(!image)return;
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Canvas unavailable');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  const turned=rotation%180!==0;
  const iw=turned?image.height:image.width,ih=turned?image.width:image.height;
  const scale=Math.max(w/iw,h/ih)*zoom;
  const scaledW=iw*scale,scaledH=ih*scale;
  const dx=offset.x*Math.max(0,(scaledW-w)/2),dy=offset.y*Math.max(0,(scaledH-h)/2);
  ctx.save();ctx.translate(w/2+dx,h/2+dy);ctx.rotate(rotation*Math.PI/180);
  ctx.drawImage(image,-image.width*scale/2,-image.height*scale/2,image.width*scale,image.height*scale);
  ctx.restore();
 };
 useEffect(()=>{
  if(!ready||!canvasRef.current)return;
  const canvas=canvasRef.current;
  const w=Math.round(360*Math.min(3,typeof window==='undefined'?1:window.devicePixelRatio||1)),h=Math.max(150,Math.round(w/aspect));
  try{draw(canvas,w,h)}catch{setError('Unable to preview this photo.')}
 },[ready,rotation,zoom,ratio,offset,aspect]);
 const save=async()=>{
  if(!imageRef.current||busy)return;
  setBusy(true);setError('');
  try{
   const limit=avatar?640:photoQuality().publicationSize;
   const turned=rotation%180!==0,iw=turned?imageRef.current.height:imageRef.current.width,ih=turned?imageRef.current.width:imageRef.current.height;
   const width=Math.max(1,Math.round(Math.min(limit,limit*aspect,iw,ih*aspect)));
   const canvas=document.createElement('canvas');
   draw(canvas,width,Math.round(width/aspect));
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not save edited photo')),'image/jpeg',photoQuality().clientQuality/100));
   onApply(new File([blob],'edited-photo.jpg',{type:'image/jpeg',lastModified:Date.now()}));
  }catch(e){setError((e as Error).message);setBusy(false)}
 };
 const dragStart=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  dragging.current={x:e.clientX,y:e.clientY,offsetX:offset.x,offsetY:offset.y};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const dragMove=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  const d=dragging.current;if(!d)return;
  const rect=e.currentTarget.getBoundingClientRect();
  const x=d.offsetX+(e.clientX-d.x)/Math.max(1,rect.width)*2;
  const y=d.offsetY+(e.clientY-d.y)/Math.max(1,rect.height)*2;
  setOffset({x:Math.max(-1,Math.min(1,x)),y:Math.max(-1,Math.min(1,y))});
 };
 return <div className="sw-photo-edit-backdrop" role="presentation">
  <div className="sw-photo-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="sw-photo-edit-title">
   <div className="sw-row-between"><h2 id="sw-photo-edit-title">{avatar?'Edit profile photo':'Edit photo'}</h2><button className="sw-secondary" type="button" onClick={onCancel} aria-label="Close photo editor">✕</button></div>
   {error&&<p role="alert" className="sw-error">{error}</p>}
   {!ready?<p>Opening photo…</p>:<>
    <canvas ref={canvasRef} className="sw-photo-edit-canvas" style={{aspectRatio:String(aspect)}} onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={()=>{dragging.current=null}} onPointerCancel={()=>{dragging.current=null}} aria-label="Photo crop preview; drag to reposition"/>
    <p className="sw-hint">Drag the photo to reposition it.</p>
    {!avatar&&<div className="sw-photo-edit-ratios">
     {([['original','Original'],['square','1:1'],['landscape','4:3'],['portrait','3:4']] as const).map(([v,label])=><button type="button" key={v} className={ratio===v?'selected':''} aria-pressed={ratio===v} onClick={()=>{setRatio(v);setOffset({x:0,y:0})}}>{label}</button>)}
    </div>}
    <div className="sw-photo-edit-tools"><button className="sw-secondary" type="button" onClick={()=>{setRotation(v=>(v+270)%360);setOffset({x:0,y:0})}}>↶ Rotate left</button><button className="sw-secondary" type="button" onClick={()=>{setRotation(v=>(v+90)%360);setOffset({x:0,y:0})}}>↷ Rotate right</button></div>
    <label className="sw-photo-edit-zoom">Crop / zoom <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
    <div className="sw-photo-edit-actions"><button type="button" className="sw-secondary" onClick={()=>{setRotation(0);setZoom(1);setOffset({x:0,y:0});setRatio(avatar?'square':'original')}}>Reset</button><button type="button" className="sw-secondary" onClick={onCancel}>Cancel</button><button type="button" className="sw-primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Use photo'}</button></div>
   </>}
  </div>
 </div>;
}
