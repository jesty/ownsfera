import React,{useEffect,useState} from 'react';
import {QrScanner} from './qr-tools';
import {DeviceCredentialSettings} from './features/devices/credential-settings';

type LoginSession={id:string;name:string;client:string;provider:string;createdAt:string;lastSeenAt:string;current:boolean;usesPasskey:boolean};
type T=(value:string)=>string;
export default function Devices({t}:{t:T}){
 const confirmSensitive=()=>{const fn=(window as Window & {SW_confirmSensitive?:()=>Promise<void>}).SW_confirmSensitive;if(!fn)throw Error('Passkey confirmation unavailable');return fn()};
 const [scanner,setScanner]=useState(false);
 const [pendingId,setPendingId]=useState<string|null>(null);
 const [ownProfiles,setOwnProfiles]=useState<{id:string;name:string}[]>([]),[limited,setLimited]=useState(false),[selectedProfiles,setSelectedProfiles]=useState<string[]>([]);
 const [pairTargets,setPairTargets]=useState<{id:string;name:string;pending:boolean}[]>([]),[pairTarget,setPairTarget]=useState('');
 useEffect(()=>{void fetch('/api/family').then(r=>r.ok?r.json():null).then(v=>{if(v?.profiles)setOwnProfiles(v.profiles);if(v?.instanceAdmin)setPairTargets((v.family?.members||[]).filter((m:{pending:boolean})=>m.pending))}).catch(()=>{})},[]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [success,setSuccess]=useState(false);
 const [sessions,setSessions]=useState<LoginSession[]>([]);
 const [sessionBusy,setSessionBusy]=useState(false);
 const [sessionError,setSessionError]=useState('');
 const refreshSessions=async()=>{
  const response=await fetch('/api/devices/sessions',{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Unable to load sessions');
  setSessions(data.sessions||[]);
 };
 useEffect(()=>{void refreshSessions().catch(e=>setSessionError((e as Error).message))},[]);
 const editSession=async(session:LoginSession)=>{
  const name=window.prompt(t('Session name'),session.name);
  if(name===null)return;
  const clean=name.trim();
  if(!clean||clean.length>60){setSessionError(t('Enter a session name (maximum 60 characters).'));return}
  setSessionBusy(true);setSessionError('');
  try{
   const response=await fetch('/api/devices/sessions/'+encodeURIComponent(session.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:clean})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Could not rename session');
   await refreshSessions();
  }catch(e){setSessionError((e as Error).message)}
  finally{setSessionBusy(false)}
 };
 const endSession=async(session:LoginSession)=>{
  if(session.current)return;
  if(!window.confirm(t('Revoke access for this browser session? The device will need to sign in again. Its passkey will not be deleted.')))return;
  setSessionBusy(true);setSessionError('');
  try{
   await confirmSensitive();
   const response=await fetch('/api/devices/sessions/'+encodeURIComponent(session.id),{method:'DELETE'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Unable to revoke session');
   await refreshSessions();
  }catch(e){setSessionError((e as Error).message)}
  finally{setSessionBusy(false)}
 };
 useEffect(()=>{
  const id=new URLSearchParams(window.location.search).get('approve');
  if(id)setPendingId(id);
 },[]);
 const acceptQr=(url:string)=>{
  setScanner(false);setError('');setSuccess(false);
  try{
   const candidate=new URL(url);
   if(candidate.origin!==window.location.origin||candidate.pathname!=='/social/devices')throw Error('This QR code is not a ownsfera device pairing code.');
   const id=candidate.searchParams.get('approve');
   if(!id||!/^[a-zA-Z0-9_-]{32}$/.test(id))throw Error('Invalid pairing QR code.');
   setPendingId(id);
  }catch(e){setError((e as Error).message)}
 };
 const approve=async()=>{
  if(!pendingId||busy||(!pairTarget&&limited&&!selectedProfiles.length))return;
  if(!window.confirm(t(pairTarget?'Authorize this device for the selected new family member?':'Allow this new device to access your existing ownsfera account and all its Auction and Feed data? Only approve a QR shown on a device you control.')))return;
  setBusy(true);setError('');
  try{
   await confirmSensitive();
   const response=await fetch('/api/devices/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:pendingId,...(pairTarget?{target:pairTarget}:limited?{profiles:selectedProfiles}:{})})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Unable to approve device');
   setPendingId(null);setSuccess(true);
   window.history.replaceState(null,'','/social/devices');
  }catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 };
 const endOthers=async()=>{if(!window.confirm(t('Sign out all other devices?')))return;setSessionBusy(true);setSessionError('');try{await confirmSensitive();const r=await fetch('/api/devices/sessions',{method:'DELETE'});const d=await r.json();if(!r.ok)throw Error(d.error||'Unable to revoke sessions');await refreshSessions()}catch(e){setSessionError((e as Error).message)}finally{setSessionBusy(false)}};
 const reject=()=>{
  setPendingId(null);setError('');window.history.replaceState(null,'','/social/devices');
 };
 return <div className="sw-devices-page">
  <section className="sw-card">
   <h2>{t('Devices')}</h2>
   <p>{t('Your devices use the same ownsfera account. The primary account keeps all Auction searches, Feed follows and posts.')}</p>
   {sessions.some(s=>s.current&&(s.provider==='google'||s.provider==='facebook'))&&<p className="sw-device-approval" role="status">{t('Your current session uses a legacy sign-in method. Before signing out, register a passkey below. Your existing searches, posts and followed sources stay on this account. Next time, sign in with that passkey.')}</p>}
   {error&&<p role="alert" className="sw-error">{error}</p>}
   {success&&<p role="status" className="sw-device-success">{t('Device approved. On the new device, authenticate with its passkey or biometrics to finish.')}</p>}
   {pendingId&&<div className="sw-device-approval" role="group" aria-label={t('Approve new device')}>
     <h3>{t('Approve new device?')}</h3>
     <p>{t('A new device is requesting access to your existing account. Approve only if you recognize its QR code. This QR expires 120 seconds after generation.')}</p>
     {pairTargets.length>0&&<label>{t('Account for new device')}<select value={pairTarget} onChange={e=>setPairTarget(e.target.value)}><option value="">{t('My account')}</option>{pairTargets.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
     {!pairTarget&&ownProfiles.length>0&&<div><label><input type="checkbox" checked={limited} onChange={e=>setLimited(e.target.checked)}/>{t('Limit access to selected profiles')}</label>{limited&&ownProfiles.map(p=><label key={p.id} style={{display:'block'}}><input type="checkbox" checked={selectedProfiles.includes(p.id)} onChange={e=>setSelectedProfiles(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>{t(p.name)}</label>)}</div>}
     <div className="sw-devices-actions"><button className="sw-primary" type="button" disabled={busy||(!pairTarget&&limited&&!selectedProfiles.length)} onClick={()=>void approve()}>{busy?t('Approving…'):t('Approve new device')}</button><button type="button" className="sw-secondary" onClick={reject}>{t('Cancel')}</button></div>
    </div>}
   <div className="sw-devices-actions">
    <button className="sw-primary" type="button" onClick={()=>{setScanner(true);setSuccess(false)}}>{t('Scan new device QR')}</button>
    <a className="sw-secondary sw-devices-link" href="/devices/add">{t('Show QR on this device')}</a>
   </div>
   <p className="sw-hint">{t('On the device you want to add, select Add this device at login, then use Scan new device QR here on a device where you are already signed in.')}</p>
  </section>
  <section className="sw-card sw-device-list">
   <div className="sw-row-between"><h2>{t('Active sessions')}</h2><button className="sw-secondary" type="button" disabled={sessionBusy} onClick={()=>void refreshSessions().catch(e=>setSessionError((e as Error).message))}>{t('Refresh')}</button></div>
   <p>{t('These are browser sessions signed in to your account, even if they use the same synced passkey. You can rename sessions and revoke access from other browsers.')}</p>
   {sessionError&&<p className="sw-error" role="alert">{sessionError}</p>}
   {sessions.some(s=>!s.current)&&<button className="sw-secondary" disabled={sessionBusy} onClick={()=>void endOthers()}>{t('Sign out all other devices')}</button>}
   <div className="sw-devices-list">
    {sessions.length===0&&<p className="sw-hint">{t('No active sessions found yet. Older devices appear after they next open ownsfera.')}</p>}
    {sessions.map(item=><div className="sw-passkey-row" key={item.id}>
     <div className="sw-passkey-info">
      <strong>{item.name}{item.current&&<span className="sw-session-current"> · {t('This device')}</span>}</strong>
      <small>{item.client} · {item.usesPasskey?t('Passkey sign-in'):t('Account sign-in')}</small>
      <small>{t('Last used')}: {new Date(item.lastSeenAt).toLocaleString()}</small>
     </div>
     <div className="sw-passkey-actions">
      <button type="button" className="sw-secondary" disabled={sessionBusy} onClick={()=>void editSession(item)}>{t('Edit name')}</button>
      {!item.current&&<button type="button" className="sw-secondary" disabled={sessionBusy} onClick={()=>void endSession(item)}>{t('Revoke access')}</button>}
     </div>
    </div>)}
   </div>
  </section>
  <section className="sw-card sw-device-list">
   <h2>{t('Registered passkeys')}</h2>
   <p>{t('Passkeys are credentials, not devices. A synced passkey can sign in to several browsers while appearing only once here.')}</p>
   <p>{t('Give each passkey a device name. You may remove other passkeys but not the one used to sign in on this device. The last passkey for an account cannot be removed.')}</p>
   <button id="registerPasskey" type="button" className="sw-secondary">{t('Add passkey on this device')}</button>
   <div id="passkeyList" aria-live="polite" className="sw-devices-list"/>
  </section>
  {(window as Window & {__VW_ACCESS_KEY_AUTH__?:boolean}).__VW_ACCESS_KEY_AUTH__&&<DeviceCredentialSettings t={t} confirmSensitive={confirmSensitive}/>}
  {scanner&&<QrScanner onClose={()=>setScanner(false)} onFollow={acceptQr} t={t} description={t('Scan the QR code displayed on the new device.')} resultHelp={t('Review the device request before approving it.')} actionLabel={t('Review device request')}/>}
 </div>;
}
