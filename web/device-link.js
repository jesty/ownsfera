/* Add this device: show a 120-second QR containing only the public request ID.
 * Keep the private pairing secret exclusively in this browser session.
 */
(()=>{
 'use strict';
 const el=id=>document.getElementById(id);
 const start=el('start'),next=el('continue'),existing=el('existing'),cancel=el('cancel'),alertBox=el('alert'),
  code=el('code'),timer=el('timer'),seconds=el('seconds'),status=el('status'),errorBox=el('error');
 const t=s=>window.SW_I18N?.t(s)||s;
 document.title='ownsfera · '+t('Add this device');code.alt=t('120-second device linking QR');
 const keySection=el('family-key'),username=el('family-username'),generate=el('family-generate'),issued=el('family-issued'),keyText=el('family-key-value'),saved=el('family-saved'),finish=el('family-finish');
 let prepared=null;
 let pair=null,interval=0,checking=false,approved=false,confirmed=false,registering=false;
 const api=async(path,payload)=>{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload||{})});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
 };
 const error=message=>{errorBox.hidden=!message;errorBox.textContent=t(message)};
 const decode=value=>{
  const raw=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
 };
 const encode=buffer=>{
  let s='';for(const byte of new Uint8Array(buffer))s+=String.fromCharCode(byte);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 };
 const withBuffers=options=>({
  ...options,challenge:decode(options.challenge),
  ...(options.user?{user:{...options.user,id:decode(options.user.id)}}:{}),
  ...(options.excludeCredentials?{excludeCredentials:options.excludeCredentials.map(c=>({...c,id:decode(c.id)}))}:{}),
  ...(options.allowCredentials?{allowCredentials:options.allowCredentials.map(c=>({...c,id:decode(c.id)}))}:{})
 });
 function credentialJSON(cred){
  if(typeof cred.toJSON==='function')return cred.toJSON();
  const response=cred.response;
  return {id:cred.id,rawId:encode(cred.rawId),type:cred.type,
   authenticatorAttachment:cred.authenticatorAttachment||undefined,
   clientExtensionResults:cred.getClientExtensionResults(),
   response:response.attestationObject?{
    clientDataJSON:encode(response.clientDataJSON),attestationObject:encode(response.attestationObject),transports:response.getTransports?.()||[]
   }:{
    clientDataJSON:encode(response.clientDataJSON),authenticatorData:encode(response.authenticatorData),
    signature:encode(response.signature),userHandle:response.userHandle?encode(response.userHandle):undefined
   }
  };
 }
 function reset(){
  approved=false;confirmed=false;registering=false;el('device-name-label').hidden=false;el('passkey-help').hidden=false;prepared=null;el('family-resume').hidden=true;el('family-resume-key').value='';keyText.textContent='';username.value='';username.disabled=false;saved.checked=false;issued.hidden=true;keySection.hidden=true;generate.disabled=false;finish.disabled=true;
  alertBox.hidden=true;next.hidden=true;existing.hidden=true;cancel.hidden=true;code.hidden=true;timer.hidden=true;
  start.hidden=false;start.disabled=false;
 }
 async function startPair(){
  if(!window.isSecureContext){error(t('Device linking requires HTTPS.'));return;}
  clearInterval(interval);pair=null;reset();start.disabled=true;error('');
  try{
   pair=await api('/api/devices/start');
   code.src=pair.qr;code.hidden=false;timer.hidden=false;start.hidden=true;
   status.textContent=t('Scan this QR with your already signed-in device, within 120 seconds.');
   interval=setInterval(()=>{void poll()},950);
   void poll();
  }catch(e){start.disabled=false;error(e.message)}
 }
 async function poll(){
  if(!pair||checking||registering)return;
  checking=true;
  const left=Math.max(0,Math.ceil((pair.expiresAt-Date.now())/1000));
  seconds.textContent=String(left);
  try{
   const response=await fetch('/api/devices/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:pair.id,secret:pair.secret}),cache:'no-store'});
   const info=await response.json();
   if(!response.ok)throw Error(info.error||'Link expired');
   if(info.status==='approved'){
    clearInterval(interval);approved=true;code.hidden=true;timer.hidden=true;
    pair.expiresAt=info.expiresAt;
    status.textContent=t('Device approved. You have 5 minutes to create a passkey on this device.');
    next.hidden=false;existing.hidden=false;start.hidden=true;
    if(info.enrollmentMethod==='access-key'){
     status.textContent=t('Family member approved. Create your access key within 5 minutes.');
     next.hidden=true;existing.hidden=true;keySection.hidden=false;cancel.hidden=false;el('device-name-label').hidden=true;el('passkey-help').hidden=true;
     if(info.existingAccount)alertBox.hidden=false;
     return;
    }
    if(!window.PublicKeyCredential||!navigator.credentials){next.hidden=true;existing.hidden=true;start.hidden=false;error(t('Passkeys require a compatible browser and HTTPS.'));return;}
    if(info.existingAccount){
     alertBox.hidden=false;cancel.hidden=false;
     next.textContent=t('I understand · Continue');
    }else{
     // A signed-out device can still hold passkeys for a different account:
     // always explain that existing accounts and data cannot be merged.
     confirmed=false;
     next.textContent=t('Verify and create passkey');
    }
   }else if(info.status==='registering'){
    status.textContent=t('Passkey registration in progress on this device.');
   }
  }catch(e){
   clearInterval(interval);reset();status.textContent=t('This QR expired. Generate a new one.');
   error(e.message);
  }finally{checking=false}
 }
 function acknowledge(){
  if(confirmed)return true;
  if(!confirm(t('Important: linking this device does NOT merge data from another account previously used here. That other account is not deleted, but its data may become permanently inaccessible if you lose its original passkey. This device will show the approved account\'s data after linking. Do you want to continue?')))return false;
  confirmed=true;alertBox.hidden=true;cancel.hidden=true;
  return true;
 }
 function isDuplicateCredential(error){
  return error?.name==='InvalidStateError'||/already registered with the relying party|already (?:exists|registered)|contains one of the credentials/i.test(error?.message||'');
 }
 async function enroll(){
  if(!approved||!pair||registering||!acknowledge())return;
  registering=true;next.disabled=true;existing.disabled=true;status.textContent=t('Create a new passkey using your device biometrics…');error('');
  try{
   const options=await api('/api/devices/link/options',{id:pair.id,secret:pair.secret});
   const credential=await navigator.credentials.create({publicKey:withBuffers(options)});
   if(!credential)throw Error('Passkey operation cancelled');
   await api('/api/devices/link/verify',{id:pair.id,secret:pair.secret,credential:credentialJSON(credential),name:el('deviceName')?.value?.trim().slice(0,60)||''});
   status.textContent=t('New passkey added to the approved account. Your original data remain unchanged.');
   location.assign('/social/devices');
  }catch(e){
   if(isDuplicateCredential(e)){
    error('This device already has a synced ownsfera passkey. Choose Sign in with an existing passkey instead of creating a duplicate.');
    status.textContent=t('The existing passkey must belong to the approved account.');
   }else{
    error(e?.message||'Unable to register passkey');
    status.textContent=t('Registration incomplete. Retry within 5 minutes using the same approval, or generate a new QR code.');
    if(e?.name==='NotAllowedError')error('The browser or passkey manager interrupted registration. Check your screen lock and passkey manager. Try an up-to-date Chrome browser outside private browsing. If you switch browsers, generate a new QR code.');
    else if(e?.name==='NotSupportedError'||e?.name==='SecurityError')error('This browser does not support this passkey operation. Try an up-to-date Chrome browser and generate a new QR code.');
   }
  }finally{registering=false;next.disabled=false;existing.disabled=false;start.hidden=false;start.disabled=false}
 }
 async function useExisting(){
  if(!approved||!pair||registering||!acknowledge())return;
  registering=true;next.disabled=true;existing.disabled=true;error('');
  status.textContent=t('Select and verify the existing passkey on this device…');
  try{
   const options=await api('/api/devices/link/existing/options',{id:pair.id,secret:pair.secret});
   const credential=await navigator.credentials.get({publicKey:withBuffers(options)});
   if(!credential)throw Error('Passkey authentication cancelled');
   await api('/api/devices/link/existing/verify',{id:pair.id,secret:pair.secret,credential:credentialJSON(credential)});
   status.textContent=t('This device is authorized with the synced passkey. Your account and data are unchanged.');
   location.assign('/social/devices');
  }catch(e){
   error(e?.name==='NotAllowedError'?'No compatible passkey selected. Choose a passkey for the approved account or create a new one.':e?.message||'Unable to sign in with existing passkey');
   status.textContent=t('Sign-in was not completed. No account was changed.');
  }finally{registering=false;next.disabled=false;existing.disabled=false;start.hidden=false;start.disabled=false}
 }
 async function prepareKey(){
  if(!approved||!pair||registering||!acknowledge())return;
  registering=true;generate.disabled=true;cancel.disabled=true;error('');
  try{
   prepared=await api('/api/devices/link/access-key/prepare',{id:pair.id,secret:pair.secret,username:username.value});
   username.value=prepared.username;username.disabled=true;
   if(prepared.resume){el('family-resume').hidden=false;return;}
   keyText.textContent=prepared.key;
   issued.hidden=false;saved.checked=false;finish.disabled=true;
  }catch(e){error(t(e.message));generate.disabled=false}
  finally{registering=false;cancel.disabled=false;cancel.hidden=false}
 }
 async function finishKey(){
  if(!pair||!prepared||(!prepared.resume&&!saved.checked)||registering)return;
  const key=prepared.resume?el('family-resume-key').value:prepared.key;
  if(!key)return;
  registering=true;finish.disabled=true;el('family-resume-finish').disabled=true;cancel.disabled=true;error('');
  try{
   await api('/api/devices/link/access-key/finish',{id:pair.id,secret:pair.secret,username:prepared.username,key});
   prepared=null;keyText.textContent='';el('family-resume-key').value='';location.assign('/social/devices');
  }catch(e){error(t(e.message));finish.disabled=false;start.hidden=false}
  finally{registering=false;cancel.disabled=false;el('family-resume-finish').disabled=false}
 }
 generate.addEventListener('click',()=>void prepareKey());
 saved.addEventListener('change',()=>{finish.disabled=!prepared||!saved.checked||registering});
 finish.addEventListener('click',()=>void finishKey());
 el('family-resume-finish').addEventListener('click',()=>void finishKey());
 el('family-copy').addEventListener('click',async()=>{if(prepared)try{await navigator.clipboard.writeText(prepared.key)}catch{error(t('Copy the access key manually.'))}});
 start.addEventListener('click',()=>void startPair());
 next.addEventListener('click',()=>void enroll());
 existing.addEventListener('click',()=>void useExisting());
 cancel.addEventListener('click',()=>{clearInterval(interval);pair=null;reset();status.textContent=t('Link cancelled. Your existing account is unchanged.')});
 window.addEventListener('pagehide',()=>{clearInterval(interval);pair=null;prepared=null;keyText.textContent='';el('family-resume-key').value='';},{once:true});
 // The login action "Add this device" shows the first QR immediately.
 // The button remains available to renew it after 120 seconds.
 void startPair();
})();
