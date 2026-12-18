import {authPageStart} from './auth-page-shell.js';
export function familyRecoveryPage(){
 return `${authPageStart('Family recovery','/access-key')}
 <section id="request-panel"><p>Contact your family manager directly. No notification will be sent.</p><p>Family recovery must have been enabled on your account before you request a code. Enter your Access Key username, not your profile name.</p><form id="request-form"><label>Username<input id="username" maxlength="32" required></label><button class="sw-primary">Request recovery code</button></form><div id="pending" hidden><p>Communicate this code to your family manager. It expires in 15 minutes.</p><code id="code"></code></div><div class="sw-auth-actions"><button class="sw-secondary" id="check" type="button">Check approval</button><button class="sw-primary" id="redeem" type="button" hidden>Complete recovery</button><button class="sw-secondary" id="cancel" type="button">Cancel request</button></div><div id="result" hidden><p>Save your access key in a safe place. It will not be shown again.</p><code id="key"></code><button class="sw-secondary" id="copy" type="button">Copy access key</button><a class="sw-primary" href="/access-key">Sign in</a></div></section>
 <p id="status" role="status"></p><div class="sw-auth-actions"><a class="sw-secondary" href="/access-key">Back</a></div></main>
 <script>(()=>{const $=id=>document.getElementById(id),t=s=>window.SW_I18N?.t(s)||s,status=$('status');let working=false;
 async function api(action,data){const res=await fetch('/api/family-recovery/'+action,{method:data===undefined?'GET':'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(t(result.error||'Request failed'));return result}
 function run(task){return async e=>{e?.preventDefault();if(working)return;working=true;status.textContent='';try{await task()}catch(err){status.textContent=err.message||t('Request failed')}finally{working=false}}}
 $('request-form').onsubmit=run(async()=>{const r=await api('request',{username:$('username').value});$('code').textContent=r.code;$('pending').hidden=false;$('redeem').hidden=true});
 $('check').onclick=run(async()=>{const r=await api('status');$('redeem').hidden=r.status!=='approved';status.textContent=t(r.status==='approved'?'Recovery approved':'Waiting for approval')});
 $('cancel').onclick=run(async()=>{await api('cancel',{});$('pending').hidden=true;$('redeem').hidden=true;$('code').textContent=''});
 $('redeem').onclick=run(async()=>{const r=await api('redeem',{});$('key').textContent=r.key;$('result').hidden=false;$('pending').hidden=true;$('redeem').hidden=true;$('request-form').hidden=true;$('check').hidden=true;$('cancel').hidden=true});
 $('copy').onclick=run(async()=>{await navigator.clipboard.writeText($('key').textContent)});
 window.addEventListener('pagehide',()=>{$('key').textContent='';$('code').textContent=''});
 })()</script></body></html>`;
}
