// A lightweight, non-blocking PWA invitation, shared by the public pages and feed.
(()=>{
 const ua=navigator.userAgent||'';
 const apple=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/i.test(ua);
 if(!apple&&!android)return;
 const display=matchMedia('(display-mode: standalone)');
 const installedKey='ownsfera-pwa-installed';
 const dismissKey='ownsfera-pwa-install-dismissed';
 const read=key=>{try{return localStorage.getItem(key)}catch{return null}};
 const write=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
 const installed=()=>display.matches||navigator.standalone===true||read(installedKey)==='1';
 const dismissed=()=>Date.now()-Number(read(dismissKey)||0)<7*86400000;
 let promptEvent=null,card=null;
 const t=s=>window.SW_I18N?.t(s)||s;
 function hide(){card?.remove();card=null}
 function markInstalled(){write(installedKey,'1');hide()}
 function show(){
  if(installed()){if(display.matches||navigator.standalone===true)markInstalled();return}
  if(dismissed()||card||!document.body)return;
  card=document.createElement('aside');
  card.className='sw-install-invite';card.setAttribute('aria-label',t('Install ownsfera'));
  const icon=document.createElement('img');icon.src='/icon.svg';icon.alt='';
  const body=document.createElement('div');body.className='sw-install-copy';
  const title=document.createElement('strong');title.textContent=t('Install ownsfera');
  const message=document.createElement('p');message.textContent=t('Add ownsfera to your home screen for quicker access.');
  const instructions=document.createElement('p');instructions.hidden=true;
  const actions=document.createElement('div');actions.className='sw-install-actions';
  const install=document.createElement('button');install.type='button';install.className='sw-install-primary';install.textContent=t('Install app');
  const later=document.createElement('button');later.type='button';later.textContent=t('Not now');
  later.addEventListener('click',()=>{write(dismissKey,String(Date.now()));hide()});
  install.addEventListener('click',async()=>{
   if(promptEvent){const event=promptEvent;promptEvent=null;try{await event.prompt();const choice=await event.userChoice;if(choice.outcome==='accepted')markInstalled();else{write(dismissKey,String(Date.now()));hide()}return}catch{}}
   instructions.hidden=false;
   instructions.textContent=t(apple?'Open Safari, tap Share, then Add to Home Screen.':'Open the browser menu and choose Install app or Add to Home screen.');
   install.hidden=true;
  });
  actions.append(install,later);body.append(title,message,instructions,actions);card.append(icon,body);document.body.append(card);
 }
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;show()});
 window.addEventListener('appinstalled',markInstalled);
 display.addEventListener?.('change',()=>{if(display.matches)markInstalled()});
 function init(){
  const style=document.createElement('style');style.textContent='.sw-install-invite{position:fixed;z-index:10000;bottom:calc(12px + env(safe-area-inset-bottom,0px));left:12px;right:12px;max-width:440px;margin:auto;display:flex;align-items:flex-start;gap:12px;padding:14px;background:#fff;color:#332544;border:1px solid #e1d3f1;border-radius:16px;box-shadow:0 6px 32px #24133d33;font:14px/1.45 system-ui,sans-serif}.sw-install-invite img{width:44px;height:44px;border-radius:11px}.sw-install-copy{min-width:0;flex:1}.sw-install-copy strong{font-size:16px}.sw-install-copy p{margin:5px 0 10px;color:#62546f;font:13px/1.45 system-ui,sans-serif}.sw-install-actions{display:flex;flex-wrap:wrap;gap:8px}.sw-install-actions button{border:1px solid #dac9f4;border-radius:8px;background:#fff;color:#6036bd;padding:9px 13px;font:600 13px system-ui,sans-serif;cursor:pointer}.sw-install-actions .sw-install-primary{background:#7446d9;border-color:#7446d9;color:#fff}.sw-install-invite [hidden]{display:none!important}';document.head.append(style);
  if(installed()){if(display.matches||navigator.standalone===true)markInstalled();return}
  // Give Chromium a chance to deliver its native install prompt; fall back to manual instructions.
  setTimeout(show,1500);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
