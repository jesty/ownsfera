import React,{useEffect,useState} from 'react';
import {watchApi} from '../../api/client';

type T=(value:string)=>string;
type Settings={enabled:boolean;canEnable:boolean;canApprove:boolean};
type AccessStatus={username:string|null;method:string};
type Props={t:T;confirmSensitive:()=>Promise<void>};
export function DeviceCredentialSettings({t,confirmSensitive}:Props){
 const [access,setAccess]=useState<AccessStatus|null>(null);
 const [settings,setSettings]=useState<Settings|null>(null);
 const [expanded,setExpanded]=useState(false),[username,setUsername]=useState(''),[code,setCode]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  let active=true;
  void watchApi<AccessStatus>('access-key/status').then(v=>{if(active)setAccess(v)}).catch(()=>{});
  void watchApi<Settings>('family-recovery/settings').then(v=>{if(active)setSettings(v)}).catch(()=>{});
  return ()=>{active=false};
 },[]);
 const run=async(task:()=>Promise<void>)=>{
  if(busy)return;
  setBusy(true);setError('');setNotice('');
  try{await task()}catch(e){setError(t(e instanceof Error?e.message:'Request failed'))}
  finally{setBusy(false)}
 };
 const toggle=()=>void run(async()=>{
  if(!settings?.canEnable)return;
  if(!settings.enabled&&!window.confirm(t('A dishonest manager could simulate a request. Enable only if you trust your family manager.')))return;
  await confirmSensitive();
  const result=await watchApi<{enabled:boolean}>('family-recovery/settings','POST',{enabled:!settings.enabled});
  setSettings(old=>old?{...old,enabled:result.enabled}:old);
 });
 const approve=(e:React.FormEvent)=>{e.preventDefault();void run(async()=>{
  if(!settings?.canApprove)return;
  await confirmSensitive();
  await watchApi('family-recovery/approve','POST',{username,code});
  setCode('');setUsername('');setExpanded(false);setNotice(t('Recovery approved'));
 })};
 return <>
  {access?.method==='access-key'&&access.username&&<section className="sw-card">
   <h2>{t('Access key')}</h2>
   <p>{t('Username')}: <strong>{access.username}</strong></p>
   <a className="sw-secondary sw-devices-link" href="/access-key">{t('Replace access key')}</a>
  </section>}
  {settings&&(settings.canEnable||settings.canApprove)&&<section className="sw-card sw-device-list">
   <h2>{t('Family recovery')}</h2>
   {settings.canEnable&&<>
    <p>{t('Only enable family recovery if you trust your family manager to verify your identity.')}</p>
    <button className="sw-secondary" type="button" disabled={busy} onClick={toggle}>{t(settings.enabled?'Disable family recovery':'Enable family recovery')}</button>
   </>}
   {settings.canApprove&&<>
    <button className="sw-secondary" type="button" aria-expanded={expanded} disabled={busy} onClick={()=>{setExpanded(!expanded);setError('');setNotice('');setCode('');setUsername('')}}>{t('Authorize family recovery')}</button>
    {expanded&&<form className="sw-form" onSubmit={approve}>
     <p>{t("Verify the member's identity directly before entering the code they communicated.")}</p>
     <label>{t('Username')}<input value={username} onChange={e=>setUsername(e.target.value)} maxLength={32} required/></label>
     <label>{t('Recovery code')}<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required/></label>
     <button className="sw-primary" type="submit" disabled={busy||!username.trim()||!/^\d{8}$/.test(code)}>{t('Approve recovery')}</button>
    </form>}
   </>}
   {error&&<p role="alert" className="sw-error">{error}</p>}
   {notice&&<p role="status" className="sw-device-success">{notice}</p>}
  </section>}
 </>;
}
