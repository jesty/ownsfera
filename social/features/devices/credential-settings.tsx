import React,{useEffect,useState} from 'react';
import {watchApi} from '../../api/client';

type AccessStatus={username:string|null;method:string};
export function DeviceCredentialSettings({t}:{t:(value:string)=>string}){
 const [access,setAccess]=useState<AccessStatus|null>(null);
 useEffect(()=>{
  let active=true;
  void watchApi<AccessStatus>('access-key/status').then(v=>{if(active)setAccess(v)}).catch(()=>{});
  return ()=>{active=false};
 },[]);
 return access?.method==='access-key'&&access.username?<section className="sw-card">
  <h2>{t('Access key')}</h2>
  <p>{t('Username')}: <strong>{access.username}</strong></p>
  <a className="sw-secondary sw-devices-link" href="/access-key">{t('Replace access key')}</a>
 </section>:null;
}
