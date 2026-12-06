import React,{useRef,type RefObject} from 'react';
import {transformStoryImage,type StoryImageTransform,type GesturePoint} from '../../../src/shared/publication-design';
import LinkPreview from '../../link-preview';
import {t} from '../../shared/i18n';

type Props={url:string;transform:StoryImageTransform;frame:RefObject<HTMLDivElement|null>;editing:boolean;publicMode:boolean;onChange?:(value:StoryImageTransform)=>void;onSelect:()=>void};
export function StoryLinkOverlay({url,transform,frame,editing,publicMode,onChange,onSelect}:Props){
 const pointers=useRef(new Map<number,GesturePoint>());
 const current=useRef(transform);current.current=transform;
 const gesture=useRef<{base:StoryImageTransform;start:GesturePoint[]}|null>(null);
 let target:URL;
 try{target=new URL(url);if(!['http:','https:'].includes(target.protocol)||target.username||target.password)return null}catch{return null}
 const point=(e:React.PointerEvent<HTMLDivElement>,rect:DOMRect)=>({x:e.clientX-rect.left,y:e.clientY-rect.top});
 const reset=()=>{gesture.current=pointers.current.size?{base:{...current.current},start:[...pointers.current.values()]}:null};
 const down=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(!editing||!onChange||!frame.current||pointers.current.size>=2||(e.pointerType==='mouse'&&e.button!==0))return;
  e.preventDefault();e.stopPropagation();onSelect();pointers.current.set(e.pointerId,point(e,frame.current.getBoundingClientRect()));e.currentTarget.setPointerCapture(e.pointerId);reset();
 };
 const move=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(!pointers.current.has(e.pointerId)||!gesture.current||!frame.current)return;
  e.preventDefault();const rect=frame.current.getBoundingClientRect();pointers.current.set(e.pointerId,point(e,rect));
  const next=transformStoryImage(gesture.current.base,gesture.current.start,[...pointers.current.values()],rect.width,rect.height);current.current=next;onChange?.(next);
 };
 const finish=(e:React.PointerEvent<HTMLDivElement>)=>{if(pointers.current.delete(e.pointerId))reset()};
 return <div className={'sw-story-link-overlay'+(editing?' editable':'')} style={{left:transform.x+'%',top:transform.y+'%',transform:'translate(-50%, -50%) rotate('+transform.rotation+'deg) scale('+transform.scale+')'}} onPointerDown={down} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
  {publicMode?<a className="sw-link-card" href={target.href} target="_blank" rel="noopener noreferrer"><strong>{target.hostname}</strong> ↗</a>:<div inert={editing}><LinkPreview url={url} t={t} compact cardOnly/></div>}
 </div>;
}
