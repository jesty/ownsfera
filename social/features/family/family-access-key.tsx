import React,{useEffect,useState} from 'react';
import {watchApi} from '../../api/client';
import {FamilyMemberPairing} from './member-pairing';

type T=(value:string)=>string;
type Settings={enabled:boolean;canEnable:boolean;canApprove:boolean};
type Props={t:T;confirmSensitive:()=>Promise<void>;recoveryAvailable?:boolean;pairingMembers?:{id:string;name:string;pending:boolean}[]};
export function FamilyAccessKey({t,confirmSensitive,recoveryAvailable=true,pairingMembers}:Props){
 const [settings,setSettings]=useState<Settings|null>(null);
 const [expanded,setExpanded]=useState(false),[username,setUsername]=useState(''),[code,setCode]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  if(!recoveryAvailable){setSettings(null);return}
  let active=true;
  void watchApi<Settings>('family-recovery/settings').then(v=>{if(active)setSettings(v)}).catch(()=>{});
  return ()=>{active=false};
 },[recoveryAvailable]);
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
  {(pairingMembers||recoveryAvailable&&settings&&(settings.canEnable||settings.canApprove))&&<section className="sw-card sw-device-list sw-family-security">
   <h2>{t('Family Security Management')}</h2>
   {pairingMembers&&<FamilyMemberPairing t={t} members={pairingMembers} confirmSensitive={confirmSensitive}/>}
   {recoveryAvailable&&settings?.canEnable&&<>
    <p>{t('Family recovery is enabled by default for Access Key accounts. A dishonest manager could simulate a recovery request. Disable it if you do not trust your family manager.')}</p>
    <button className="sw-primary" type="button" disabled={busy} onClick={toggle}>{t(settings.enabled?'Disable family recovery':'Enable family recovery')}</button>
   </>}
   {recoveryAvailable&&settings?.canApprove&&<>
    <button className="sw-primary" type="button" aria-expanded={expanded} disabled={busy} onClick={()=>{setExpanded(!expanded);setError('');setNotice('');setCode('');setUsername('')}}>{t('Authorize family recovery')}</button>
    {expanded&&<form className="sw-form" onSubmit={approve}>
     <p>{t("Verify the member's identity directly before entering the code they communicated.")} {t("Use the member's Access Key username, not their profile name. Family recovery must be enabled for the member.")}</p>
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
