import React from 'react';
import {t} from '../../shared/i18n';
import type {Circle,Visibility} from '../../../src/shared/circles';
export function AudiencePicker({circles,value,change}:{circles:Circle[];value:Visibility;change:(v:Visibility)=>void}){
 return <fieldset className="sw-publication-labels"><legend>{t('Audience')}</legend>
  <label><select value={value.kind} onChange={e=>change(e.target.value==='circles'?{kind:'circles',circleIds:[]}:e.target.value==='private'?{kind:'private'}:{kind:'public'})}><option value="public">{t('Public')}</option><option value="private">{t('Only me')}</option><option value="circles" disabled={!circles.length}>{t('Trusted circles')}</option></select></label>
  {value.kind==='circles'&&circles.map(c=><label key={c.id}><input type="checkbox" checked={value.circleIds.includes(c.id)} onChange={e=>change({kind:'circles',circleIds:e.target.checked?[...value.circleIds,c.id]:value.circleIds.filter(id=>id!==c.id)})}/>{c.name}</label>)}
 </fieldset>
}
