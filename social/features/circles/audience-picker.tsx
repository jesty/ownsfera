import React from 'react';
import {t} from '../../shared/i18n';
import type {Circle,Visibility} from '../../../src/shared/circles';
export function AudiencePicker({circles,value,change,edit,working=false}:{circles:Circle[];value:Visibility;change:(v:Visibility)=>void;edit:()=>void;working?:boolean}){
 return <fieldset className="sw-publication-labels"><legend>{t('Audience')}</legend>
  <div className="sw-audience-options">
   {(['public','private','circles'] as const).map(kind=><label key={kind} className="sw-adv-option"><input type="radio" name="publication-audience" value={kind} checked={value.kind===kind} disabled={working||kind==='circles'&&!circles.length} onChange={()=>change(kind==='circles'?{kind,circleIds:[]}:kind==='private'?{kind}:{kind:'public'})}/>{t(kind==='public'?'Public':kind==='private'?'Only me':'Trusted circles')}</label>)}
   <button type="button" className="sw-secondary sw-audience-edit" aria-haspopup="dialog" disabled={working} onClick={edit}>{t('Edit')}</button>
  </div>
  {value.kind==='circles'&&<div className="sw-audience-options">
   {circles.map(c=><label className="sw-adv-option" key={c.id}><input type="checkbox" disabled={working} checked={value.circleIds.includes(c.id)} onChange={e=>change({kind:'circles',circleIds:e.target.checked?[...value.circleIds,c.id]:value.circleIds.filter(id=>id!==c.id)})}/>{c.name}</label>)}
   {!value.circleIds.length&&<p className="sw-hint">{t('Choose at least one circle')}</p>}
  </div>}
 </fieldset>
}
