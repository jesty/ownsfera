import React from 'react';
import type {AgeRating} from '../model/types';
import {t} from '../shared/i18n';
export function AdvBadge(){return <span className="sw-adv-badge" aria-label="Advertising">ADV</span>}
export function AiBadge(){return <span className="sw-adv-badge sw-ai-badge">AI Generated</span>}
export function AgeBadge({age}:{age:AgeRating}){return <span className="sw-adv-badge sw-age-badge" aria-label={t('Minimum age')+' '+age}>{age}+</span>}
export function DisclosureBadges({adv,ai,age}:{adv?:boolean;ai?:boolean;age?:AgeRating}){return <>{adv&&<AdvBadge/>}{ai&&<AiBadge/>}{age&&<AgeBadge age={age}/>}</>}
export function AdvMedia({adv,ai,age,visual,children}:{adv?:boolean;ai?:boolean;age?:AgeRating;visual:boolean;children:React.ReactNode}){return adv||ai||age?<div className={visual?'sw-adv-media':'sw-adv-text'}>{children}<DisclosureBadges adv={adv} ai={ai} age={age}/></div>:<>{children}</>}
