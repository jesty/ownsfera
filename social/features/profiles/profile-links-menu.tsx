import React,{useRef,type ReactNode} from 'react';
import {FlatIcon} from '../../components/flat-icon';
import {t} from '../../shared/i18n';

/** Native disclosure: links stay real anchors; existing profile actions stay buttons. */
export function ProfileLinksMenu({children}:{children:ReactNode}){
 const ref=useRef<HTMLDetailsElement>(null);
 return <details className="sw-profile-link-menu" ref={ref} onBlur={e=>{if(ref.current&&e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))ref.current.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&ref.current?.open){e.stopPropagation();ref.current.open=false;ref.current.querySelector('summary')?.focus()}}}>
  <summary>{t('Links')} <FlatIcon name="chevron-down" size={16}/></summary>
  <nav className="sw-profile-link-list" aria-label={t('Profile links')} onClick={e=>{if((e.target as Element).closest('a,button')&&ref.current)ref.current.open=false}}>{children}</nav>
 </details>;
}
