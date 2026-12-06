import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {assembleI18n} from '../scripts/build-i18n.mjs';
test('assembled i18n matches the shared browser asset exactly',async()=>{
 assert.equal(await assembleI18n(),await readFile(new URL('../web/i18n.js',import.meta.url),'utf8'));
});
test('shared i18n runtime preserves five languages, stored preference, date and fallback',async()=>{
 const source=await assembleI18n();
 function boot(stored,languages,unavailable=false){
  const window={};const listeners=[];
  runInNewContext(source,{window,navigator:{languages},localStorage:{getItem(key){assert.equal(key,'secondwatch-language');if(unavailable)throw Error('disabled');return stored}},document:{readyState:'loading',addEventListener(...args){listeners.push(args)}}});
  assert.equal(listeners[0][0],'DOMContentLoaded');assert.equal(listeners[0][2].once,true);
  return window.SW_I18N;
 }
 for(const [lang,expected] of [['en','Personalize your feed'],['it','Personalizza il feed'],['fr','Personnalisez votre fil'],['es','Personaliza tu feed'],['pt','Personalize o seu feed']]){
  const api=boot(lang,['en-US']);assert.equal(api.lang,lang);assert.equal(api.t('Personalize your feed'),expected);assert.equal(api.t('unknown untranslated key'),'unknown untranslated key');assert.equal(api.date(null),api.t('Never'));assert.ok(api.date('2026-01-01T12:00:00Z'));assert.equal(typeof api.translateDOM,'function');assert.equal(typeof api.init,'function');
 }
 assert.equal(boot('invalid',['de-DE','fr-CA']).lang,'fr');assert.equal(boot(null,['de-DE']).lang,'en');assert.equal(boot(null,['pt-BR'],true).lang,'pt');
});
