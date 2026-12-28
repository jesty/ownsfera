import React from 'react';
import {flatIcons,type FlatIconName} from '../../src/shared/flat-icons';

export function FlatIcon({name,size=20}:{name:FlatIconName;size?:number}){
 return <svg data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{verticalAlign:'middle',flexShrink:0}}>
  {flatIcons[name].map((shape,index)=>'d' in shape?<path key={index} d={shape.d}/>:<circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r}/>)}
 </svg>;
}
