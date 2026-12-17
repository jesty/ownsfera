/** Access-key forms use the existing translation and passkey scripts. Secrets
 * are kept only in the current document and never put into browser storage. */
export function accessKeyPage(mode:'login'|'signup'|'manage',familyRecovery=false,telegramRecovery=false){
 const title=mode==='signup'?'Create account with access key':mode==='manage'?'Manage access key':'Sign in with access key';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>ownsfera · ${title}</title><link rel="icon" href="/icon.svg"><script>window.__VW_ACCESS_KEY_AUTH__=true;</script><script src="/i18n.js"></script><script defer src="/passkeys.js"></script><style>
 :root{font:16px system-ui,sans-serif;color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;box-sizing:border-box}main{width:min(100%,440px);padding:24px;border:1px solid #8a789b;border-radius:20px;box-sizing:border-box}a{color:inherit}img{width:50px;height:50px}label,button,input{display:block;width:100%;box-sizing:border-box}label{margin-top:16px}input{font:inherit;padding:12px;border:1px solid #8a789b;border-radius:8px;margin-top:5px}button{font:inherit;padding:12px;border:1px solid #7446d9;border-radius:8px;margin-top:16px;background:#7446d9;color:white;cursor:pointer}button:disabled{opacity:.55}button.secondary{color:inherit;background:transparent}code{display:block;overflow-wrap:anywhere;padding:16px;border:1px solid #8a789b;border-radius:8px;user-select:all}[hidden]{display:none!important}.nav{display:flex;align-items:center;justify-content:space-between}p{line-height:1.45}#error{color:#c35c50}h1{font-size:1.55rem}
 </style></head><body><main><div class="nav"><a href="/"><img src="/icon.svg" alt="ownsfera"></a></div><h1>${title}</h1>
 <form id="form"><label id="user-label">Username<input id="username" autocomplete="username" minlength="3" maxlength="32" required></label><label id="key-label">Access key<input id="key" type="password" autocomplete="current-password" maxlength="46"></label><label id="setup-label" hidden>Installation setup token<input id="setup" type="password" autocomplete="off" maxlength="512"></label>
 <div id="secret" hidden><p>Save your access key in a safe place. It will not be shown again.</p><code id="issued"></code><button type="button" class="secondary" id="copy">Copy access key</button><label id="saved-label"><input style="display:inline;width:auto" type="checkbox" id="saved"> I saved my access key</label></div>
 <button id="submit" type="submit">${mode==='signup'?'Generate access key':mode==='manage'?'Create access key':'Sign in'}</button>
 <button id="rotate" class="secondary" type="button" hidden>Replace access key</button><button id="global" class="secondary" type="button" hidden>Sign out all devices</button></form>
 <p id="error" role="alert"></p>${familyRecovery?'<p><a href="/family-recovery">Family recovery</a></p>':''}${telegramRecovery?'<p><a href="/telegram-recovery">Telegram recovery</a></p>':''}<a href="${mode==='manage'?'/social/devices':'/'}">Back</a>
 </main><script>
 (()=>{const mode=${JSON.stringify(mode)},t=s=>window.SW_I18N?.t(s)||s,$=id=>document.getElementById(id);
 const form=$('form'),submit=$('submit'),username=$('username'),key=$('key'),setup=$('setup'),secret=$('secret'),issued=$('issued'),saved=$('saved'),error=$('error');
 let prepared=null,existing=null,finished=false;
 async function api(action,data){const res=await fetch('/api/access-key/'+action,{method:data===undefined?'GET':'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(t(result.error||'Request failed'));return result}
 function reveal(value){issued.textContent=value;secret.hidden=false;key.value='';$('key-label').hidden=true}
 function busy(fn){return async()=>{submit.disabled=true;error.textContent='';try{await fn()}catch(e){error.textContent=e.message||t('Request failed')}finally{submit.disabled=false}}}
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(issued.textContent)}catch{error.textContent=t('Select and copy the access key manually.')}};
 if(mode==='signup'){$('setup-label').hidden=false;setup.required=true;$('key-label').hidden=true;key.required=false}else if(mode==='login'){key.required=true}else{
  $('key-label').hidden=true;submit.disabled=true;
  api('status').then(data=>{existing=data.username;username.value=existing||'';username.readOnly=!!existing;submit.hidden=!!existing;$('rotate').hidden=!existing;$('global').hidden=false;submit.disabled=false}).catch(e=>{error.textContent=e.message});
 }
 form.onsubmit=e=>{e.preventDefault();void busy(async()=>{
  if(finished){location.assign('/');return}
  if(mode==='login'){await api('login',{username:username.value,key:key.value});key.value='';location.assign('/');return}
  if(mode==='signup'){
   if(!prepared){prepared=await api('signup/prepare',{username:username.value,setupToken:setup.value});username.value=prepared.username;username.readOnly=true;reveal(prepared.key);submit.textContent=t('Confirm account creation');return}
   if(!saved.checked)throw Error(t('Save your access key before continuing.'));
   await api('signup/finish',{username:prepared.username,key:prepared.key,token:prepared.token,setupToken:setup.value});prepared=null;setup.value='';issued.textContent='';location.assign('/');return;
  }
  await window.SW_confirmSensitive();const result=await api('enroll',{username:username.value});username.value=result.username;username.readOnly=true;reveal(result.key);finished=true;submit.textContent=t('Continue');$('saved-label').hidden=true;
 })()};
 $('rotate').onclick=busy(async()=>{if(!confirm(t('Replace this access key and sign out all devices?')))return;await window.SW_confirmSensitive();const result=await api('rotate',{});reveal(result.key);finished=true;submit.hidden=false;submit.textContent=t('Continue');$('rotate').hidden=true;$('global').hidden=true;$('saved-label').hidden=true});
 $('global').onclick=busy(async()=>{if(confirm(t('Sign out all devices?'))){await window.SW_confirmSensitive();await api('logout-all',{});location.assign('/')}});
 window.addEventListener('pagehide',()=>{key.value='';setup.value='';issued.textContent='';prepared=null});
 })();
 </script></body></html>`;
}
