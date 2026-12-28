import React,{useRef,useState} from 'react';
import {FACE_STICKER_SRC,type FaceMask,type FaceSticker} from '../../../src/shared/publication-design';
import type {Circle} from '../../../src/shared/circles';
import {FlatIcon} from '../../components/flat-icon';
type Props={url:string;mask?:FaceMask;onChange:(mask:FaceMask|undefined)=>void;circles:Circle[];canAdd:boolean;renderActions?:(addMask:React.ReactNode)=>React.ReactNode;t:(s:string)=>string;alt:string};
export function PhotoMaskEditor({url,mask,onChange,circles,canAdd,renderActions,t,alt}:Props){
 const frame=useRef<HTMLDivElement>(null),drag=useRef<{id:string;dx:number;dy:number}|null>(null);
 const [selected,setSelected]=useState<string|null>(null);
 const active=mask?.stickers.find(s=>s.id===selected);
 const update=(id:string,patch:Partial<FaceSticker>)=>{if(mask)onChange({...mask,stickers:mask.stickers.map(s=>s.id===id?{...s,...patch}:s)})};
 const add=()=>{if(!canAdd||(mask?.stickers.length||0)>=12)return;const id=crypto.randomUUID();onChange({circleId:mask?.circleId||'',stickers:[...(mask?.stickers||[]),{id,x:50,y:45,size:30}]});setSelected(id)};
 const addMask=<button type="button" className="sw-photo-add-mask" disabled={!canAdd||(mask?.stickers.length||0)>=12} aria-label={t('Add face mask')} title={t('Add face mask')} onClick={add}><img src={FACE_STICKER_SRC} alt=""/></button>;
 return <div className="sw-photo-mask-editor">
  <div className="sw-photo-mask-frame" ref={frame}>
   <img className="sw-photo-mask-image" src={url} alt={alt} draggable={false}/>
   {mask?.stickers.map(s=><button type="button" className={'sw-photo-mask-sticker'+(selected===s.id?' selected':'')} key={s.id} aria-label={t('Add face mask')} aria-pressed={selected===s.id} style={{left:s.x+'%',top:s.y+'%',width:s.size+'%'}} onClick={()=>setSelected(s.id)} onPointerDown={e=>{const r=frame.current?.getBoundingClientRect();if(!r)return;setSelected(s.id);drag.current={id:s.id,dx:s.x-100*(e.clientX-r.left)/r.width,dy:s.y-100*(e.clientY-r.top)/r.height};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{const d=drag.current,r=frame.current?.getBoundingClientRect();if(!r||d?.id!==s.id)return;update(s.id,{x:Math.max(5,Math.min(95,100*(e.clientX-r.left)/r.width+d.dx)),y:Math.max(5,Math.min(95,100*(e.clientY-r.top)/r.height+d.dy))})}} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}><img src={FACE_STICKER_SRC} alt="" draggable={false}/></button>)}
  </div>
  {renderActions?renderActions(addMask):<div className="sw-photo-mask-tools">{addMask}</div>}
  {mask&&<div className="sw-photo-mask-tools"><label>{t('Visible without mask to')}<select value={mask.circleId} onChange={e=>onChange({...mask,circleId:e.target.value})}><option value="">{t('Choose a circle')}</option>{circles.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>}
  {mask&&<p className="sw-story-mask-hint">{t('Make sure the face is fully covered.')}</p>}
  {active&&mask&&<div className="sw-photo-mask-tools"><label>{t('Sticker size')}<input type="range" min="5" max="100" step="1" value={active.size} onChange={e=>update(active.id,{size:Number(e.target.value)})}/></label><button type="button" aria-label={t('Remove overlay')} title={t('Remove overlay')} onClick={()=>{const stickers=mask.stickers.filter(s=>s.id!==active.id);onChange(stickers.length?{...mask,stickers}:undefined);setSelected(null)}}><FlatIcon name="delete"/></button></div>}
 </div>;
}
