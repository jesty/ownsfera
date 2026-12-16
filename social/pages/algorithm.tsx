import React from 'react';
import {t} from '../shared/i18n';
import {defaultAlgorithm,type FeedAlgorithm} from '../../src/shared/feed-algorithm';
type Props={algorithm:FeedAlgorithm;working:boolean;nav:(path:string)=>void;updateAlgorithm:(patch:Partial<FeedAlgorithm>)=>void;saveAlgorithm:(value:FeedAlgorithm)=>void};
export function AlgorithmPage({algorithm,working,nav,updateAlgorithm,saveAlgorithm}:Props){
 return <div className="sw-card sw-algorithm">
    <p>{t('Choose how your timeline is organized. Settings are saved to your account.')}</p>
    <label>{t('Order')}<select disabled={working} value={algorithm.order} onChange={e=>updateAlgorithm({order:e.target.value as FeedAlgorithm['order']})}><option value="chronological">{t('Newest first')}</option><option value="priority">{t('Priority first')}</option><option value="unread">{t('Unread first')}</option></select></label>
    <label className="sw-algorithm-check"><input type="checkbox" disabled={working} checked={algorithm.balance} onChange={e=>updateAlgorithm({balance:e.target.checked})}/><span>{t('Balance sources')}<small>{t('Avoid too many consecutive posts from one source.')}</small></span></label>
    <label>{t('Source diversity')}<select disabled={working} value={algorithm.diversity} onChange={e=>updateAlgorithm({diversity:Number(e.target.value) as FeedAlgorithm['diversity']})}>{[0,25,50,75,100].map(n=><option key={n} value={n}>{n===0?t('Off'):n+'%'}</option>)}</select><small>{t('Higher values look further back for a different source.')}</small></label>
    <label>{t('Favor less active sources')}<select disabled={working} value={algorithm.frequencyBoost??0} onChange={e=>updateAlgorithm({frequencyBoost:Number(e.target.value) as FeedAlgorithm['frequencyBoost']})}>{[0,25,50,75,100].map(n=><option key={n} value={n}>{n===0?t('Off'):n+'%'}</option>)}</select><small>{t('Boost sources with fewer cached posts in the last seven days, by up to 12 hours.')}</small></label>
    <label>{t('Read posts')}<select disabled={working} value={algorithm.read} onChange={e=>updateAlgorithm({read:e.target.value as FeedAlgorithm['read']})}><option value="show">{t('Show')}</option><option value="last">{t('Move to bottom')}</option><option value="hide">{t('Hide')}</option></select></label>
    <p>{t('Posts are marked as read after five seconds on screen. Choose Show to see them again.')}</p>
    <p>{t('Set source and search priorities in Followed.')}</p><button className="sw-secondary" onClick={()=>nav('/social/settings')}>{t('Followed')}</button>
    <button className="sw-secondary" disabled={working} onClick={()=>{if(window.confirm(t('Reset algorithm settings?')))saveAlgorithm(defaultAlgorithm())}}>{t('Reset settings')}</button>
   </div>;
}
