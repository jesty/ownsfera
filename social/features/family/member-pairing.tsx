import React,{useState} from 'react';
import {QrScanner} from '../../qr-tools';
import {devicePairingId} from '../devices/pairing-qr';
import {watchApi} from '../../api/client';

type Member={id:string;name:string;pending:boolean};
type Props={t:(value:string)=>string;members:Member[];confirmSensitive:()=>Promise<void>};
export function FamilyMemberPairing({t,members,confirmSensitive}:Props){
 const pending=members.filter(m=>m.pending);
 const [scanner,setScanner]=useState(false),[id,setId]=useState(''),[target,setTarget]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(false);
 const accept=(url:string)=>{
  setScanner(false);setError('');setSuccess(false);
  try{setId(devicePairingId(url,window.location.origin));setTarget(pending.length===1?pending[0].id:'')}
  catch(e){setError(t((e as Error).message))}
 };
 const approve=async()=>{
  if(busy||!id||!pending.some(m=>m.id===target))return;
  if(!window.confirm(t('Authorize this device for the selected new family member?')))return;
  setBusy(true);setError('');
  try{
   await confirmSensitive();
   await watchApi('devices/approve','POST',{id,target});
   setId('');setTarget('');setSuccess(true);
  }catch(e){setError(t((e as Error).message))}
  finally{setBusy(false)}
 };
 return <div>
  <p>{t('On the new family member’s device, choose Add this device at login, then scan its QR code here.')}</p>
  <button type="button" className="sw-primary" disabled={busy||pending.length===0} onClick={()=>{setScanner(true);setId('');setError('');setSuccess(false)}}>{t('Scan new family member QR Code')}</button>
  {error&&<p role="alert" className="sw-error">{error}</p>}
  {success&&<p role="status" className="sw-device-success">{t('Device approved. Complete registration on the new device.')}</p>}
  {id&&<div className="sw-device-approval" role="group" aria-label={t('Approve new family member')}>
   <h3>{t('Approve new family member')}</h3>
   <label>{t('Select family member')}<select value={target} disabled={busy} onChange={e=>setTarget(e.target.value)}><option value="">{t('Select family member')}</option>{pending.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
   <div className="sw-devices-actions"><button type="button" className="sw-primary" disabled={busy||!pending.some(m=>m.id===target)} onClick={()=>void approve()}>{t(busy?'Approving…':'Approve new family member')}</button><button type="button" className="sw-secondary" disabled={busy} onClick={()=>{setId('');setTarget('');setError('')}}>{t('Cancel')}</button></div>
  </div>}
  {scanner&&<QrScanner onClose={()=>setScanner(false)} onFollow={accept} t={t} description={t('Scan the QR code displayed on the new family member’s device.')} resultHelp={t('Review the device request before approving it.')} actionLabel={t('Review device request')}/>}
 </div>;
}
