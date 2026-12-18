import test from 'node:test';
import assert from 'node:assert/strict';
import {readTheme,applyTheme,subscribeTheme} from '../social/hooks/use-theme.js';
import {demoSecondsRemaining,subscribeDemoSession} from '../social/hooks/use-demo-session.js';
import {subscribeMenuViewport} from '../social/hooks/use-menu-viewport.js';
import {subscribeNetworkStatus} from '../social/hooks/use-network-status.js';

function globals(values:Record<string,unknown>,fn:()=>void){
 const previous=Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 try{
  for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,value});
  fn();
 }finally{for(const [key,d] of previous){if(d)Object.defineProperty(globalThis,key,d);else Reflect.deleteProperty(globalThis,key)}}
}
test('theme preserves legacy fallback, preferred key and DOM metadata',()=>{
 const values=new Map([['secondwatch-feed-theme','dark']]);
 const colors:string[]=[];
 const dataset:Record<string,string>={};
 globals({localStorage:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)},document:{documentElement:{dataset},querySelector:()=>({setAttribute:(name:string,value:string)=>{assert.equal(name,'content');colors.push(value)}})}},()=>{
  assert.equal(readTheme(),true);
  applyTheme(false);assert.equal(readTheme(),false);
  assert.equal(dataset.ownsferaTheme,'light');assert.equal(values.get('secondwatch-theme'),'light');
  applyTheme(true);assert.equal(dataset.ownsferaTheme,'dark');
  assert.deepEqual(colors,['#ffffff','#201729']);
 });
});
test('theme tolerates inaccessible storage and missing metadata',()=>{
 const dataset:Record<string,string>={};
 globals({localStorage:{getItem:()=>{throw Error('disabled')},setItem:()=>{throw Error('disabled')}},document:{documentElement:{dataset},querySelector:()=>null}},()=>{
  assert.equal(readTheme(),false);applyTheme(true);assert.equal(dataset.ownsferaTheme,'dark');
 });
});
test('theme storage subscription ignores unrelated keys and cleans up',()=>{
 const win=new EventTarget();
 const values:boolean[]=[];
 const storage=(key:string,newValue:string)=>Object.assign(new Event('storage'),{key,newValue});
 globals({window:win},()=>{
  const stop=subscribeTheme(value=>values.push(value));
  win.dispatchEvent(storage('unrelated','dark'));
  win.dispatchEvent(storage('secondwatch-theme','dark'));
  win.dispatchEvent(storage('secondwatch-theme','light'));
  stop();win.dispatchEvent(storage('secondwatch-theme','dark'));
  assert.deepEqual(values,[true,false]);
 });
});
test('demo session counts down, redirects on expiry and clears timer',t=>{
 const win={__VW_DEMO__:false,__VW_DEMO_EXPIRES__:2501};
 const values:number[]=[],paths:string[]=[];
 const now=t.mock.method(Date,'now',()=>1000);
 let tick:()=>void=()=>{};
 let cleared=false;
 globals({window:win,location:{replace:(path:string)=>paths.push(path)},setInterval:(fn:()=>void,delay:number)=>{assert.equal(delay,1000);tick=fn;return 42},clearInterval:(id:number)=>{assert.equal(id,42);cleared=true}},()=>{
  assert.equal(demoSecondsRemaining(),2);
  assert.equal(subscribeDemoSession(value=>values.push(value)),undefined);
  win.__VW_DEMO__=true;
  const stop=subscribeDemoSession(value=>values.push(value));
  now.mock.mockImplementation(()=>2501);tick();
  assert.deepEqual(values,[2,0]);assert.deepEqual(paths,['/']);
  stop?.();assert.equal(cleared,true);
 });
});
test('menu viewport responds to visual viewport movement and removes listeners',()=>{
 const viewport=Object.assign(new EventTarget(),{offsetTop:10,height:500});
 const win=Object.assign(new EventTarget(),{visualViewport:viewport,innerHeight:900});
 const style={maxHeight:''};
 const element={style,getBoundingClientRect:()=>({top:100})} as unknown as HTMLElement;
 globals({window:win},()=>{
  const stop=subscribeMenuViewport(element);
  assert.equal(style.maxHeight,'398px');
  viewport.height=300;viewport.dispatchEvent(new Event('resize'));assert.equal(style.maxHeight,'198px');
  viewport.offsetTop=20;viewport.dispatchEvent(new Event('scroll'));assert.equal(style.maxHeight,'208px');
  stop();viewport.height=50;viewport.dispatchEvent(new Event('resize'));viewport.dispatchEvent(new Event('scroll'));win.dispatchEvent(new Event('resize'));
  assert.equal(style.maxHeight,'208px');
 });
});
test('menu viewport falls back to window height and clamps to zero',()=>{
 const win=Object.assign(new EventTarget(),{innerHeight:90});
 const style={maxHeight:''};
 globals({window:win},()=>{
  const stop=subscribeMenuViewport({style,getBoundingClientRect:()=>({top:100})} as unknown as HTMLElement);
  assert.equal(style.maxHeight,'0px');
  win.innerHeight=500;win.dispatchEvent(new Event('resize'));assert.equal(style.maxHeight,'388px');
  stop();
 });
});
test('network subscription preserves online reload and offline notification',()=>{
 const win=new EventTarget();
 const events:string[]=[];
 globals({window:win},()=>{
  const stop=subscribeNetworkStatus(()=>events.push('reload'),offline=>events.push(String(offline)));
  win.dispatchEvent(new Event('offline'));win.dispatchEvent(new Event('online'));
  stop();win.dispatchEvent(new Event('online'));win.dispatchEvent(new Event('offline'));
  assert.deepEqual(events,['true','reload']);
 });
});
