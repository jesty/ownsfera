/* Native WebAuthn UI; the server verifies every challenge and cryptographic signature. */
(()=>{
 'use strict';
 const t=value=>window.SW_I18N?.t(value)||value;
 const supported=()=>Boolean(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials);
 const api=async(path,payload,method='POST')=>{
  const res=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
  const data=await res.json();
  if(!res.ok){
   if(data.code==='DEMO_CAPACITY'&&Number.isFinite(data.retryAfterMinutes)&&data.retryAfterMinutes>0)throw Error(t('Demo is full. Try again in about {minutes} min.').replace('{minutes}',String(data.retryAfterMinutes)));
   throw Error(t(data.error||'Passkey request failed'));
  }
  return data;
 };
 const decode=value=>{
  const input=value.replace(/-/g,'+').replace(/_/g,'/');
  const raw=atob(input+'='.repeat((4-input.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
 };
 const encode=buffer=>{
  const bytes=new Uint8Array(buffer);
  let text='';for(const byte of bytes)text+=String.fromCharCode(byte);
  return btoa(text).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 };
 const withBuffers=options=>({
  ...options,
  challenge:decode(options.challenge),
  ...(options.user?{user:{...options.user,id:decode(options.user.id)}}:{}),
  ...(options.excludeCredentials?{excludeCredentials:options.excludeCredentials.map(c=>({...c,id:decode(c.id)}))}:{}),
  ...(options.allowCredentials?{allowCredentials:options.allowCredentials.map(c=>({...c,id:decode(c.id)}))}:{})
 });
 function credentialJSON(cred){
  if(typeof cred.toJSON==='function')return cred.toJSON();
  const response=cred.response;
  const shared={
   id:cred.id,rawId:encode(cred.rawId),type:cred.type,
   authenticatorAttachment:cred.authenticatorAttachment||undefined,
   clientExtensionResults:cred.getClientExtensionResults()
  };
  if(response.attestationObject)return {...shared,response:{
   clientDataJSON:encode(response.clientDataJSON),
   attestationObject:encode(response.attestationObject),
   transports:response.getTransports?.()||[]
  }};
  return {...shared,response:{
   clientDataJSON:encode(response.clientDataJSON),
   authenticatorData:encode(response.authenticatorData),
   signature:encode(response.signature),
   userHandle:response.userHandle?encode(response.userHandle):undefined
  }};
 }
 async function confirmAccessKey(){
  const response=await fetch('/api/access-key/status',{cache:'no-store'});
  if(!response.ok)return false;
  const status=await response.json();
  if(status.method!=='access-key'||!status.username)return false;
  const dialog=document.createElement('dialog'),form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input'),confirmButton=document.createElement('button'),cancel=document.createElement('button');
  dialog.className='sw-sensitive-dialog';dialog.setAttribute('aria-label',t('Access key'));
  form.className='sw-form';form.method='dialog';label.textContent=t('Access key');input.type='password';input.autocomplete='current-password';input.required=true;input.autofocus=true;label.append(input);
  confirmButton.className='sw-primary';confirmButton.type='submit';confirmButton.textContent=t('Confirm');confirmButton.value='confirm';
  cancel.className='sw-secondary';cancel.textContent=t('Cancel');cancel.type='button';
  const actions=document.createElement('div');actions.className='sw-sensitive-actions';actions.append(cancel,confirmButton);
  form.append(label,actions);dialog.append(form);document.body.append(dialog);
  try{
   const key=await new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'?input.value:null),{once:true});cancel.onclick=()=>dialog.close('cancel');dialog.showModal()});
   if(!key)throw Error(t('Operation cancelled'));
   await api('/api/access-key/confirm',{username:status.username,key});return true;
  }finally{input.value='';dialog.remove()}
 }
 window.SW_confirmSensitive=async()=>{
  if(window.__VW_ACCESS_KEY_AUTH__&&await confirmAccessKey())return;
  if(!supported())throw Error(t('Passkeys require a compatible browser and HTTPS'));
  const options=await api('/api/passkeys/confirm/options');
  const cred=await navigator.credentials.get({publicKey:withBuffers(options)});
  if(!cred)throw Error('Passkey operation cancelled or not allowed');
  await api('/api/passkeys/confirm/verify',credentialJSON(cred));
 };
 function message(error){
  if(error?.name==='NotAllowedError')return t('Passkey operation cancelled or not allowed');
  return t(error?.message||'Passkey request failed');
 }
 async function busy(button,task){
  if(!supported()){alert(t('Passkeys require a compatible browser and HTTPS'));return}
  button.disabled=true;const original=button.textContent;
  button.textContent=t('Waiting for passkey…');
  try{await task()}catch(error){alert(message(error))}
  finally{button.disabled=false;button.textContent=original}
 }
 async function login(button){
  await busy(button,async()=>{
   const options=await api('/api/passkeys/login/options');
   const cred=await navigator.credentials.get({publicKey:withBuffers(options)});
   if(!cred)throw Error('Passkey operation cancelled or not allowed');
   await api('/api/passkeys/login/verify',credentialJSON(cred));
   location.href='/';
  });
 }
 async function signup(button){
  await busy(button,async()=>{
   if(!confirm(t('Create a passkey-only account? If you lose all passkeys, this account cannot be recovered.'))){return}
   const setupToken=window.__VW_DEMO__?'':prompt(t('Enter the installation setup token'));if(!window.__VW_DEMO__&&!setupToken)return;
   const options=await api('/api/passkeys/signup/options',{setupToken});
   const cred=await navigator.credentials.create({publicKey:withBuffers(options)});
   if(!cred)throw Error('Passkey operation cancelled or not allowed');
   await api('/api/passkeys/signup/verify',{setupToken,credential:credentialJSON(cred)});
   location.href='/';
  });
 }
 let managementButton=null;
 function createManagement(){
  const button=document.getElementById('registerPasskey');
  const list=document.getElementById('passkeyList');
  if(!button||!list||button===managementButton)return;
  managementButton=button;
  if(window.__VW_GUEST_MODE__){button.hidden=true;list.hidden=true;return}
  if(!supported()){button.hidden=true;list.textContent=t('Passkeys require a compatible browser and HTTPS');return}
  async function refresh(){
   const data=await api('/api/passkeys',undefined,'GET');
   list.replaceChildren();
   if(!data.passkeys.length){list.textContent=t('No passkeys registered');return}
   for(const key of data.passkeys){
    const row=document.createElement('div');row.className='sw-passkey-row';
    const description=document.createElement('div');description.className='sw-passkey-info';
    const name=document.createElement('strong');
    const date=document.createElement('small');
    name.textContent=key.name||t('Unnamed device');
    date.textContent=new Date(key.createdAt).toLocaleDateString(document.documentElement.lang)+(key.current?' · '+t('Current device'):'');
    description.append(name,date);
    const actions=document.createElement('div');actions.className='sw-passkey-actions';
    const edit=document.createElement('button');edit.type='button';edit.textContent=t('Edit name');edit.className='btn';
    edit.onclick=async()=>{
     const changed=prompt(t('Device name'),key.name||'');
     if(changed===null)return;
     const clean=changed.trim();
     if(!clean||clean.length>60){alert(t('Enter a device name (maximum 60 characters).'));return}
     try{await api('/api/passkeys/'+encodeURIComponent(key.id),{name:clean},'PATCH');await refresh()}
     catch(error){alert(message(error))}
    };
    actions.append(edit);
    const del=document.createElement('button');del.type='button';del.textContent=t('Remove');del.className='btn';
    del.disabled=data.passkeys.length<=1||Boolean(key.current);
    if(del.disabled){
     del.title=t(data.passkeys.length<=1?'You must keep at least one passkey.':'You cannot remove the passkey used on this device.');
     del.setAttribute('aria-label',del.title);
    }
    del.onclick=async()=>{
     if(del.disabled)return;
     if(!confirm(t('Remove this passkey? You will no longer be able to sign in using this credential.')))return;
     try{await window.SW_confirmSensitive();await api('/api/passkeys/'+encodeURIComponent(key.id),undefined,'DELETE');await refresh()}
     catch(error){alert(message(error))}
    };
    actions.append(del);
    row.append(description,actions);list.append(row);
   }
  }
  button.addEventListener('click',()=>busy(button,async()=>{
   await window.SW_confirmSensitive();
   const options=await api('/api/passkeys/register/options');
   const credential=await navigator.credentials.create({publicKey:withBuffers(options)});
   if(!credential)throw Error('Passkey operation cancelled or not allowed');
   await api('/api/passkeys/register/verify',credentialJSON(credential));
   await refresh();alert(t('Passkey added. You can now sign in without Google or Facebook.'));
  }));
  refresh().catch(error=>{list.textContent=message(error)});
 }
 function init(){
  document.querySelectorAll('[data-passkey-login]').forEach(button=>{
   if(!supported()){button.hidden=true;return}
   button.addEventListener('click',()=>login(button));
  });
  document.querySelectorAll('[data-demo-anonymous]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await api('/api/demo/anonymous',{});location.assign('/social')}catch(e){alert(e.message);button.disabled=false}}));
  document.querySelectorAll('[data-passkey-signup]').forEach(button=>{
   if(!supported()){button.hidden=true;return}
   button.addEventListener('click',()=>signup(button));
  });
  createManagement();
  // Feed mounts and unmounts Settings through React; bind each new button once.
  const observer=new MutationObserver(()=>{if(document.getElementById('registerPasskey')!==managementButton)createManagement()});
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();