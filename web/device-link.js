/* Add this device: show a 120-second QR containing only the public request ID.
 * Keep the private pairing secret exclusively in this browser session.
 */
(()=>{
 'use strict';
 const el=id=>document.getElementById(id);
 const start=el('start'),next=el('continue'),existing=el('existing'),cancel=el('cancel'),alertBox=el('alert'),
  code=el('code'),timer=el('timer'),seconds=el('seconds'),status=el('status'),errorBox=el('error');
 const t=s=>window.SW_I18N?.t(s)||s;
 const keySection=el('family-key'),username=el('family-username'),generate=el('family-generate'),issued=el('family-issued'),keyText=el('family-key-value'),saved=el('family-saved'),finish=el('family-finish');
 let prepared=null;
 let pair=null,interval=0,checking=false,approved=false,confirmed=false,registering=false;
 const api=async(path,payload)=>{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload||{})});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
 };
 const error=message=>{errorBox.hidden=!message;errorBox.textContent=message};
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
   status.textContent='Scan this QR with your already signed-in device, within 120 seconds.';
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
    status.textContent='Dispositivo autorizzato. Hai 5 minuti per creare la passkey su questo telefono.';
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
     next.textContent='Ho capito · Continua';
    }else{
     // A signed-out device can still hold passkeys for a different account:
     // always explain that existing accounts and data cannot be merged.
     confirmed=false;
     next.textContent='Verifica e crea passkey';
    }
   }else if(info.status==='registering'){
    status.textContent='Passkey registration in progress on this device.';
   }
  }catch(e){
   clearInterval(interval);reset();status.textContent='This QR expired. Generate a new one.';
   error(e.message);
  }finally{checking=false}
 }
 function acknowledge(){
  if(confirmed)return true;
  if(!confirm('Important: linking this device does NOT merge data from another account previously used here. That other account is not deleted, but its data may become permanently inaccessible if you lose its original passkey. This device will show the approved account\'s data after linking. Do you want to continue?'))return false;
  confirmed=true;alertBox.hidden=true;cancel.hidden=true;
  return true;
 }
 function isDuplicateCredential(error){
  return error?.name==='InvalidStateError'||/already registered with the relying party|already (?:exists|registered)|contains one of the credentials/i.test(error?.message||'');
 }
 async function enroll(){
  if(!approved||!pair||registering||!acknowledge())return;
  registering=true;next.disabled=true;existing.disabled=true;status.textContent='Create a new passkey using your device biometrics…';error('');
  try{
   const options=await api('/api/devices/link/options',{id:pair.id,secret:pair.secret});
   const credential=await navigator.credentials.create({publicKey:withBuffers(options)});
   if(!credential)throw Error('Passkey operation cancelled');
   await api('/api/devices/link/verify',{id:pair.id,secret:pair.secret,credential:credentialJSON(credential),name:el('deviceName')?.value?.trim().slice(0,60)||''});
   status.textContent='New passkey added to the main account. Your original data remain unchanged.';
   location.assign('/social/devices');
  }catch(e){
   if(isDuplicateCredential(e)){
    error('Questo dispositivo ha già una passkey ownsfera sincronizzata. Non serve crearne un duplicato: scegli «Accedi con una passkey già disponibile».');
    status.textContent='La passkey esistente deve appartenere all’account principale approvato.';
   }else{
    error(e?.message||'Unable to register passkey');
    status.textContent='Registrazione non completata. Puoi riprovare con la stessa autorizzazione entro 5 minuti, oppure generare un nuovo QR.';
    if(e?.name==='NotAllowedError')error('Il browser o il gestore delle passkey ha interrotto la creazione. Verifica il blocco schermo e il gestore delle passkey. Se usi Ecosia o un altro browser alternativo, prova Chrome aggiornato direttamente, non in navigazione privata. Se cambi browser, genera un nuovo QR.');
    else if(e?.name==='NotSupportedError'||e?.name==='SecurityError')error('Il browser non supporta questa operazione con le passkey. Prova Chrome aggiornato e genera un nuovo QR.');
   }
  }finally{registering=false;next.disabled=false;existing.disabled=false;start.hidden=false;start.disabled=false}
 }
 async function useExisting(){
  if(!approved||!pair||registering||!acknowledge())return;
  registering=true;next.disabled=true;existing.disabled=true;error('');
  status.textContent='Seleziona e verifica la passkey già presente su questo dispositivo…';
  try{
   const options=await api('/api/devices/link/existing/options',{id:pair.id,secret:pair.secret});
   const credential=await navigator.credentials.get({publicKey:withBuffers(options)});
   if(!credential)throw Error('Passkey authentication cancelled');
   await api('/api/devices/link/existing/verify',{id:pair.id,secret:pair.secret,credential:credentialJSON(credential)});
   status.textContent='Questo dispositivo è già autorizzato con la passkey sincronizzata. Account e dati invariati.';
   location.assign('/social/devices');
  }catch(e){
   error(e?.name==='NotAllowedError'?'Nessuna passkey compatibile selezionata. Scegli una passkey dell’account principale o prova a crearne una nuova.':e?.message||'Unable to sign in with existing passkey');
   status.textContent='L’accesso non è stato completato. Non è stato modificato nessun account.';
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
 cancel.addEventListener('click',()=>{clearInterval(interval);pair=null;reset();status.textContent='Link cancelled. Your existing account is unchanged.'});
 window.addEventListener('pagehide',()=>{clearInterval(interval);pair=null;prepared=null;keyText.textContent='';el('family-resume-key').value='';},{once:true});
 // The login action "Add this device" shows the first QR immediately.
 // The button remains available to renew it after 120 seconds.
 void startPair();
})();
