import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {accessKeyPage} from './server/access-key-page.js';
test('access key pages have valid scripts, masked inputs and no browser credential storage',()=>{
 for(const mode of ['login','signup','manage'] as const){
  const html=accessKeyPage(mode);
  assert.match(html,/type="password"/);
  assert.match(html,/id="issued"/);
  assert.doesNotMatch(html,/localStorage|sessionStorage/);
  for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Script(match[1]));
  assert.match(html,/\/i18n\.js/);
 }
});
