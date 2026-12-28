import React from 'react';
import {t} from '../shared/i18n';
import {restrictedIcon,type RestrictedAudience} from '../../src/shared/flat-icons';
import {FlatIcon} from './flat-icon';

export function RestrictedAudienceIcon({audience}:{audience?:RestrictedAudience}){
 const {name,label}=restrictedIcon(audience);
 const translated=t(label);
 return <span title={translated} aria-label={translated} role="img" style={{marginInlineStart:4}}><FlatIcon name={name} size={16}/></span>;
}
