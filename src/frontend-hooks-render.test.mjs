import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {useTheme} from '../social/hooks/use-theme.js';
import {useDemoSession} from '../social/hooks/use-demo-session.js';
import {useMenuViewport} from '../social/hooks/use-menu-viewport.js';
import {useNetworkStatus} from '../social/hooks/use-network-status.js';

test('browser lifecycle hooks expose consistent initial state during rendering',t=>{
 const old=new Map(['window','localStorage'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 t.mock.method(Date,'now',()=>1000);
 Object.defineProperty(globalThis,'window',{configurable:true,value:{__VW_DEMO__:true,__VW_DEMO_EXPIRES__:61001}});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>key==='ownsfera-theme'?'dark':null}});
 function Probe(){
  const [dark]=useTheme();
  const remaining=useDemoSession();
  const ref=React.useRef(null);
  useMenuViewport(false,ref);
  useNetworkStatus(()=>{},()=>{});
  return React.createElement('span',null,(dark?'dark':'light')+':'+remaining);
 }
 try{assert.equal(renderToString(React.createElement(Probe)),'<span>dark:61</span>')}
 finally{for(const [key,d] of old){if(d)Object.defineProperty(globalThis,key,d);else Reflect.deleteProperty(globalThis,key)}}
});
