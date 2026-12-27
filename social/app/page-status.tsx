import React from 'react';
import {t} from '../shared/i18n';
type Props={section:string;kind:'post'|'story';error:string;offline:boolean;loading:boolean;setError:(v:string)=>void};
export function PageStatus({section,kind,error,offline,loading,setError}:Props){
 return <>{section!=='timeline'&&section!=='me'&&section!=='devices'&&section!=='post'&&section!=='notifications'&&<div className="sw-section-heading"><h1>{section==='create'?(kind==='post'?t('New post'):t('New story')):section==='circles'?t('Trusted circles'):section==='follow'?t('Follow a new feed or search'):section==='advertising'?t('Advertising'):section==='algorithm'?t('My algorithm'):section==='family'?t('Family and profiles'):section==='health'?t('System'):section==='push-settings'?t('Notifications'):section==='federation'?t('Federation security'):section==='blacklist'?t('Blacklist'):section==='bookmarks'?t('Bookmarks'):section==='preferences'?t('Settings'):t('Followed')}</h1></div>}
   {error&&<div className="sw-error" role="alert">{error}<button onClick={()=>setError('')}>✕</button></div>}
   {offline&&<div className="sw-offline" role="status">{t('Offline or unreachable: showing your latest saved timeline.')}</div>}
   {loading&&<p className="sw-loading">{t('Loading timeline…')}</p>}</>;
}
