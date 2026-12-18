import {useEffect,useState} from 'react';

const THEME_KEY='secondwatch-theme';
const LEGACY_THEME_KEY='secondwatch-feed-theme';
export function readTheme(){
 try{
  return (localStorage.getItem(THEME_KEY)??localStorage.getItem(LEGACY_THEME_KEY))==='dark';
 }catch{return false}
}
export function applyTheme(dark:boolean){
 const value=dark?'dark':'light';
 document.documentElement.dataset.ownsferaTheme=value;
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#201729':'#ffffff');
 try{localStorage.setItem(THEME_KEY,value)}catch{}
}
export function subscribeTheme(setDark:(dark:boolean)=>void){
 const sync=(e:StorageEvent)=>{if(e.key===THEME_KEY)setDark(e.newValue==='dark')};
 window.addEventListener('storage',sync);
 return ()=>window.removeEventListener('storage',sync);
}
export function useTheme(){
 const [dark,setDark]=useState(readTheme);
 useEffect(()=>{applyTheme(dark)},[dark]);
 useEffect(()=>subscribeTheme(setDark),[]);
 return [dark,setDark] as const;
}
