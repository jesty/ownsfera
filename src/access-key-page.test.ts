import test from 'node:test';
import assert from 'node:assert/strict';
import {Script,runInNewContext} from 'node:vm';
import {accessKeyPage} from './server/access-key-page.js';
import {familyRecoveryPage} from './server/family-recovery-page.js';

const pages=[...(['login','signup','manage'] as const).map(mode=>accessKeyPage(mode,true)),familyRecoveryPage()];

test('credential pages share app header, stylesheet and accessible controls; secrets stay out of storage',()=>{
 for(const page of pages){
  assert.match(page,/class="sw-globalbar"/);
  assert.match(page,/href="\/social.css"/);
  assert.match(page,/class="sw-card sw-auth-card"/);
  assert.match(page,/class="sw-primary"/);
  assert.match(page,/class="sw-secondary"/);
  assert.match(page,/\.sw-auth-page \[hidden\]\{display:none!important\}/);
  const theme=page.match(/<script id="auth-theme">([\s\S]*?)<\/script>/);
  assert.ok(theme);
  assert.doesNotMatch(page.replace(theme[0],''),/localStorage|sessionStorage/);
  assert.doesNotMatch(theme[1],/setItem|removeItem|sessionStorage/);
  for(const match of page.matchAll(/<script(?: id="auth-theme")?>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Script(match[1]));
  assert.match(page,/\/i18n\.js/);
 }
 for(const mode of ['login','signup','manage'] as const){
  const html=accessKeyPage(mode);
  assert.match(html,/type="password"/);
  assert.match(html,/id="issued"/);
  assert.doesNotMatch(html,/api\('enroll'|Create access key<\/button>/);
 }
});

test('theme bootstrap prefers stored application choice, legacy preference, then device appearance',()=>{
 for(const html of pages){
  const script=html.match(/<script id="auth-theme">([\s\S]*?)<\/script>/)?.[1];assert.ok(script);
  for(const [current,legacy,systemDark,expected,blocked] of [
   ['dark','light',false,'dark',false],['light','dark',true,'light',false],
   [null,'dark',false,'dark',false],[null,null,true,'dark',false],
   [null,null,false,'light',false],[null,null,true,'dark',true]
  ] as const){
   const dataset:Record<string,string>={},reads:string[]=[];let color='';
   runInNewContext(script,{
    localStorage:{getItem:(key:string)=>{reads.push(key);if(blocked)throw Error('Storage blocked');assert.ok(key==='secondwatch-theme'||key==='secondwatch-feed-theme');return key==='secondwatch-theme'?current:legacy}},
    window:{matchMedia:(query:string)=>{assert.equal(query,'(prefers-color-scheme: dark)');return {matches:systemDark}}},
    document:{documentElement:{dataset},querySelector:(selector:string)=>{assert.equal(selector,'meta[name="theme-color"]');return {setAttribute:(name:string,value:string)=>{assert.equal(name,'content');color=value}}}}
   });
   assert.equal(dataset.secondwatchTheme,expected);
   assert.equal(color,expected==='dark'?'#201729':'#ffffff');
   assert.equal(reads[0],'secondwatch-theme');
  }
 }
});
