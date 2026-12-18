import React,{type RefObject} from 'react';
import {t} from '../shared/i18n';
type Props={globalMenuRef:RefObject<HTMLElement|null>;ownProfiles:{id:string;name:string}[];nav:(path:string)=>void;openBookmarks:()=>void;darkMode:boolean;setDarkMode:(v:boolean)=>void;signOut:()=>Promise<void>};
export function GlobalMenu({globalMenuRef,ownProfiles,nav,openBookmarks,darkMode,setDarkMode,signOut}:Props){
 return <nav ref={globalMenuRef} className="sw-globalmenu sw-globalmenu-main" aria-label={t('Open settings menu')}>
     {ownProfiles.length>1&&<label className="sw-menu-lang">{t('Current profile')}<select value={window.__VW_ACCOUNT_ID__} onChange={e=>location.assign('/social?profile='+encodeURIComponent(e.target.value))}>{ownProfiles.map(p=><option key={p.id} value={p.id}>{t(p.name)}</option>)}</select></label>}
     <button onClick={()=>nav('/social/me')}>{t('My profile')}</button>
     {!window.__VW_DEMO__&&!window.__VW_GUEST_MODE__&&<button onClick={()=>nav('/social/family')}>{t('Family and profiles')}</button>}
     <button onClick={()=>nav('/social/settings')}>{t('Followed')}</button>
     <button onClick={openBookmarks}>{t('Bookmarks')}</button>
     <button onClick={()=>nav('/social/preferences')}>{t('Settings')}</button>
     <label className="sw-theme-toggle">
      <span>{t('Dark mode')}</span>
      <input type="checkbox" role="switch" aria-label={t('Dark mode')} checked={darkMode} onChange={e=>setDarkMode(e.target.checked)}/>
      <span className="sw-theme-track" aria-hidden="true"><span className="sw-theme-thumb"/></span>
     </label>
     {!window.__VW_DEMO__&&!window.__VW_RESTRICTED__&&<button onClick={()=>nav('/social/devices')}><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="5"/><path d="m12 11 8-8 2 2-3 3 2 2-3 3-2-2-3 3"/></svg> {t('Devices')}</button>}
     <label className="sw-menu-lang">{t('Language')}
      <select value={window.SW_I18N?.lang||'en'} onChange={e=>{try{localStorage.setItem('ownsfera-language',e.target.value)}catch{}window.location.reload()}}>
       <option value="en">English</option><option value="it">Italiano</option><option value="fr">Français</option><option value="es">Español</option><option value="pt">Português</option>
      </select>
     </label>
     <a href="/help">{t('Help & how it works')}</a>
     <button onClick={signOut}>{t('Sign out')}</button>
    </nav>;
}
