import React,{useState} from 'react';
import {t} from '../../shared/i18n';
import {AudiencePicker} from '../circles/audience-picker';
import type {Circle,Visibility} from '../../../src/shared/circles';
import type {AdProvider,AgeRating} from '../../model/types';
type Props={circles?:Circle[];visibility?:Visibility;setVisibility?:(v:Visibility)=>void;editCircles:()=>void;working:boolean;adv:boolean;aiGenerated:boolean;ageRating?:AgeRating;adProviderId:string;adProviders:AdProvider[];setAdv:(v:boolean)=>void;setAiGenerated:(v:boolean)=>void;setAgeRating:(v:AgeRating|undefined)=>void;setAdProviderId:(v:string)=>void};
export function PublicationOptions({circles,visibility,setVisibility,editCircles,working,adv,aiGenerated,ageRating,adProviderId,adProviders,setAdv,setAiGenerated,setAgeRating,setAdProviderId}:Props){
 const [open,setOpen]=useState<'labels'|'audience'|'ad'|null>(null);
 const labels=[adv||adProviderId?'ADV':'',aiGenerated?'AI Generated':'',ageRating?ageRating+'+':''].filter(Boolean).join(', ')||t('No labels');
 const audience=visibility?.kind==='private'?t('Only me'):visibility?.kind==='circles'?(circles||[]).filter(c=>visibility.circleIds.includes(c.id)).map(c=>c.name).join(', ')||t('Trusted circles'):t('Public');
 const ad=adProviders.find(p=>p.id===adProviderId)?.name||t('No ad');
 const restricted=!!visibility&&visibility.kind!=='public';
 return <div className="sw-publication-options" onKeyDown={e=>{if(e.key==='Escape')setOpen(null)}}>
  {([['labels','Labels',labels],['audience','Audience',audience],['ad','Ad provider',ad]] as const).map(([id,label,value])=><button type="button" key={id} className="sw-publication-option" aria-label={t(label)+': '+value} title={value} aria-expanded={open===id} aria-controls={'sw-options-'+id} disabled={working||id==='audience'&&!circles||id==='ad'&&restricted} onClick={()=>setOpen(old=>old===id?null:id)}><span>{value}</span><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 6 5 5 5-5"/></svg></button>)}
  {open==='labels'&&<fieldset id="sw-options-labels" className="sw-publication-labels sw-options-panel"><legend>{t('Labels')}</legend><div className="sw-audience-options"><label className="sw-adv-option"><input type="checkbox" checked={adv||!!adProviderId} disabled={!!adProviderId} onChange={e=>setAdv(e.target.checked)}/>ADV</label><label className="sw-adv-option"><input type="checkbox" checked={aiGenerated} onChange={e=>setAiGenerated(e.target.checked)}/>AI Generated</label>{([13,16,18] as const).map(age=><label className="sw-adv-option" key={age}><input type="checkbox" checked={ageRating===age} onChange={e=>setAgeRating(e.target.checked?age:undefined)}/>{age}+</label>)}</div></fieldset>}
  {open==='audience'&&circles&&visibility&&setVisibility&&<div id="sw-options-audience" className="sw-options-panel"><AudiencePicker circles={circles} value={visibility} change={v=>{setVisibility(v);if(v.kind!=='public')setAdProviderId('')}} edit={editCircles} working={working}/></div>}
  {open==='ad'&&!restricted&&<fieldset id="sw-options-ad" className="sw-publication-labels sw-options-panel"><legend>{t('Ad provider')}</legend><label className="sw-adv-option"><input type="radio" name="publication-ad" checked={!adProviderId} onChange={()=>{setAdProviderId('');setOpen(null)}}/>{t('No ad')}</label>{adProviders.map(p=><label className="sw-adv-option" key={p.id}><input type="radio" name="publication-ad" checked={adProviderId===p.id} onChange={()=>{setAdProviderId(p.id);setOpen(null)}}/>{p.name} · {p.type==='adsense'?'Google AdSense':'Affiliate'}</label>)}</fieldset>}
 </div>
}
