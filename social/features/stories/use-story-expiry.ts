import {useEffect,useState} from 'react';
import {storyExpiry} from '../../../src/shared/publication-placement';
import type {Entry} from '../../model/types';
/** A single timeout for the next story deadline, even on an already-open page. */
export function useStoryExpiry(items:Entry[]){
 const [,refresh]=useState(0);
 const now=Date.now();
 const next=items.reduce((min,item)=>{const deadline=storyExpiry(item);return deadline>now?Math.min(min,deadline):min},Infinity);
 useEffect(()=>{if(!Number.isFinite(next))return;const timer=setTimeout(()=>refresh(n=>n+1),Math.max(1,next-Date.now()));return()=>clearTimeout(timer)},[next]);
}
