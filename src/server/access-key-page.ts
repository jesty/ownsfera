import {authPageStart} from './auth-page-shell.js';
/** Access-key forms use the existing translation and passkey scripts. Secrets
 * are kept only in the current document and never put into browser storage. */
export function accessKeyPage(mode:'login'|'signup'|'manage',familyRecovery=false){
 const title=mode==='signup'?'Create account with access key':mode==='manage'?'Replace access key':'Sign in with access key';
 return `${authPageStart(title,mode==='manage'?'/social/devices':'/')}
 <form id="form"><label id="user-label">Username<input id="username" autocomplete="username" minlength="3" maxlength="32" required></label><label id="key-label">Access key<input id="key" type="password" autocomplete="current-password" maxlength="46"></label><label id="setup-label" hidden>Installation setup token<input id="setup" type="password" autocomplete="off" maxlength="512"></label>
 <div id="secret" hidden><p>Save your access key in a safe place. It will not be shown again.</p><code id="issued"></code><button type="button" class="sw-secondary" id="copy">Copy access key</button><label id="saved-label"><input type="checkbox" id="saved"> I saved my access key</label></div>
 <button class="sw-primary" id="submit" type="submit" ${mode==='manage'?'hidden':''}>${mode==='signup'?'Generate access key':mode==='manage'?'Continue':'Sign in'}</button>
 <button id="rotate" class="sw-secondary" type="button" hidden>Replace access key</button><button id="global" class="sw-secondary" type="button" hidden>Sign out all devices</button></form>
 <p id="error" role="alert"></p><div class="sw-auth-actions">${familyRecovery&&mode!=='manage'?'<a class="sw-secondary" href="/family-recovery">Family recovery</a>':''}<a class="sw-secondary" href="${mode==='manage'?'/social/devices':'/'}">Back</a></div>
 </main><script>
 (()=>{const mode=${JSON.stringify(mode)},t=s=>window.SW_I18N?.t(s)||s,$=id=>document.getElementById(id);
 const form=$('form'),submit=$('submit'),username=$('username'),key=$('key'),setup=$('setup'),secret=$('secret'),issued=$('issued'),saved=$('saved'),error=$('error');
 let prepared=null,existing=null,finished=false;
 async function api(action,data){const res=await fetch('/api/access-key/'+action,{method:data===undefined?'GET':'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(t(result.error||'Request failed'));return result}
 function reveal(value){issued.textContent=value;secret.hidden=false;key.value='';$('key-label').hidden=true}
 function busy(fn){return async()=>{submit.disabled=true;error.textContent='';try{await fn()}catch(e){error.textContent=e.message||t('Request failed')}finally{submit.disabled=false}}}
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(issued.textContent)}catch{error.textContent=t('Select and copy the access key manually.')}};
 if(mode==='signup'){$('setup-label').hidden=false;setup.required=true;$('key-label').hidden=true;key.required=false}else if(mode==='login'){key.required=true}else{
  $('key-label').hidden=true;submit.disabled=true;username.readOnly=true;
  api('status').then(data=>{existing=data.username;if(data.method!=='access-key'||!existing){location.replace('/social/devices');return}username.value=existing;$('rotate').hidden=false;$('global').hidden=false;submit.disabled=false}).catch(e=>{error.textContent=e.message});
 }
 form.onsubmit=e=>{e.preventDefault();void busy(async()=>{
  if(finished){if(!saved.checked)throw Error(t('Save your access key before continuing.'));issued.textContent='';location.assign('/');return}
  if(mode==='login'){await api('login',{username:username.value,key:key.value});key.value='';location.assign('/');return}
  if(mode==='signup'){
   if(!prepared){prepared=await api('signup/prepare',{username:username.value,setupToken:setup.value});username.value=prepared.username;username.readOnly=true;reveal(prepared.key);submit.textContent=t('Confirm account creation');return}
   if(!saved.checked)throw Error(t('Save your access key before continuing.'));
   await api('signup/finish',{username:prepared.username,key:prepared.key,token:prepared.token,setupToken:setup.value});prepared=null;setup.value='';issued.textContent='';location.assign('/');return;
  }
  // Access-key creation is limited to authorized new-account registration.
 })()};
 $('rotate').onclick=busy(async()=>{if(!confirm(t('Replace this access key and sign out all devices?')))return;await window.SW_confirmSensitive();const result=await api('rotate',{});reveal(result.key);finished=true;submit.hidden=false;submit.textContent=t('Continue');$('rotate').hidden=true;$('global').hidden=true;saved.checked=false});
 $('global').onclick=busy(async()=>{if(confirm(t('Sign out all devices?'))){await window.SW_confirmSensitive();await api('logout-all',{});location.assign('/')}});
 window.addEventListener('pagehide',()=>{key.value='';setup.value='';issued.textContent='';prepared=null});
 })();
 </script></body></html>`;
}
