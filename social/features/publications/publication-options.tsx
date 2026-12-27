import React,{useEffect,useState} from 'react';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Circle,Visibility} from '../../../src/shared/circles';
import type {AdProvider,AgeRating} from '../../model/types';
type Props={circles?:Circle[];visibility?:Visibility;setVisibility?:(v:Visibility)=>void;editCircles:()=>void;working:boolean;adv:boolean;aiGenerated:boolean;ageRating?:AgeRating;adProviderId:string;adProviders:AdProvider[];setAdv:(v:boolean)=>void;setAiGenerated:(v:boolean)=>void;setAgeRating:(v:AgeRating|undefined)=>void;setAdProviderId:(v:string)=>void};
const marked=(checked:boolean,label:string)=>(checked?'✓ ':'')+label;
export function PublicationOptions({circles,visibility,setVisibility,editCircles,working,adv,aiGenerated,ageRating,adProviderId,adProviders,setAdv,setAiGenerated,setAgeRating,setAdProviderId}:Props){
 const [freshProviders,setFreshProviders]=useState<AdProvider[]|null>(null);
 useEffect(()=>{
  let active=true;
  // Fetch the profile's actual configured providers on entering the composer.
  void api<{providers:AdProvider[]}>('ad-providers').then(result=>{if(active&&Array.isArray(result.providers))setFreshProviders(result.providers)}).catch(()=>{});
  return()=>{active=false};
 },[]);
 const providers=freshProviders??adProviders;
 const hasAdv=adv||!!adProviderId;
 const labels=[hasAdv?'ADV':'',aiGenerated?'AI Generated':'',ageRating?ageRating+'+':''].filter(Boolean).join(', ')||t('No labels');
 const circleIds=visibility?.kind==='circles'?visibility.circleIds:[];
 const audience=visibility?.kind==='private'?t('Only me'):visibility?.kind==='circles'?(circles||[]).filter(c=>circleIds.includes(c.id)).map(c=>c.name).join(', ')||t('Trusted circles'):t('Public');
 const restricted=!!visibility&&visibility.kind!=='public';
 const ad=providers.find(p=>p.id===adProviderId)?.name||t('No ADV');
 function changeLabel(value:string){
  if(value==='clear'){setAdv(false);setAiGenerated(false);setAgeRating(undefined)}
  else if(value==='adv'&&!adProviderId)setAdv(!adv);
  else if(value==='ai')setAiGenerated(!aiGenerated);
  else if(value==='13'||value==='16'||value==='18'){const age=Number(value) as AgeRating;setAgeRating(age===ageRating?undefined:age)}
 }
 function changeAudience(value:string){
  if(value==='edit'){editCircles();return}
  if(!setVisibility)return;
  if(value==='public'){setVisibility({kind:'public'});return}
  if(value==='private'){setVisibility({kind:'private'});setAdProviderId('');return}
  const id=circles?.find(c=>'circle:'+c.id===value)?.id;
  if(!id)return;
  setVisibility({kind:'circles',circleIds:circleIds.includes(id)?circleIds.filter(v=>v!==id):[...circleIds,id]});setAdProviderId('');
 }
 return <div className="sw-publication-options">
  <select className="sw-publication-option" aria-label={t('Labels')} title={labels} value="summary" disabled={working} onChange={e=>changeLabel(e.target.value)}>
   <option value="summary" disabled>{labels}</option>
   {(aiGenerated||ageRating||adv)&&<option value="clear">{t('No labels')}</option>}
   <option value="adv" disabled={!!adProviderId}>{marked(hasAdv,'ADV')}</option><option value="ai">{marked(aiGenerated,'AI Generated')}</option>
   {([13,16,18] as const).map(age=><option key={age} value={age}>{marked(ageRating===age,age+'+')}</option>)}
  </select>
  <select className="sw-publication-option" aria-label={t('Audience')} title={audience} value={visibility?.kind==='circles'?'summary':visibility?.kind||'public'} disabled={working||!circles} onChange={e=>changeAudience(e.target.value)}>
   {visibility?.kind==='circles'&&<option value="summary" disabled>{audience}</option>}
   <option value="public">{t('Public')}</option><option value="private">{t('Only me')}</option>
   {circles?.map(c=><option key={c.id} value={'circle:'+c.id}>{marked(circleIds.includes(c.id),c.name)}</option>)}
   <option value="edit">{t('Edit circles')}</option>
  </select>
  <select className="sw-publication-option" aria-label={t('Ad provider')} title={restricted?t('Private publications cannot use ad providers'):ad} value={restricted?'':adProviderId} disabled={working||restricted} onChange={e=>setAdProviderId(e.target.value)}>
   <option value="">{t('No ADV')}</option>
   {providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
  </select>
 </div>
}
