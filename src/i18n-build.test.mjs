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
  runInNewContext(source,{window,navigator:{languages},localStorage:{getItem(key){assert.equal(key,'ownsfera-language');if(unavailable)throw Error('disabled');return stored}},document:{readyState:'loading',addEventListener(...args){listeners.push(args)}}});
  assert.equal(listeners[0][0],'DOMContentLoaded');assert.equal(listeners[0][2].once,true);
  return window.SW_I18N;
 }
 for(const [lang,expected] of [['en','Personalize your feed'],['it','Personalizza il feed'],['fr','Personnalisez votre fil'],['es','Personaliza tu feed'],['pt','Personalize o seu feed']]){
  const api=boot(lang,['en-US']);assert.equal(api.lang,lang);assert.equal(api.t('Personalize your feed'),expected);assert.equal(api.t('unknown untranslated key'),'unknown untranslated key');assert.equal(api.date(null),api.t('Never'));assert.ok(api.date('2026-01-01T12:00:00Z'));assert.equal(typeof api.translateDOM,'function');assert.equal(typeof api.init,'function');
 }
 for(const [lang,expected] of [["en","Videos up to 60 MB are automatically compressed to a maximum of 15 MB. Other files: up to 15 MB."],["it","I video fino a 60 MB vengono compressi automaticamente a un massimo di 15 MB. Altri file: fino a 15 MB."],["fr","Les vidéos jusqu’à 60 Mo sont automatiquement compressées à 15 Mo maximum. Autres fichiers : jusqu’à 15 Mo."],["es","Los vídeos de hasta 60 MB se comprimen automáticamente a un máximo de 15 MB. Otros archivos: hasta 15 MB."],["pt","Os vídeos até 60 MB são comprimidos automaticamente para um máximo de 15 MB. Outros ficheiros: até 15 MB."]]){
  assert.equal(boot(lang,['en-US']).t('Videos up to 60 MB are automatically compressed to a maximum of 15 MB. Other files: up to 15 MB.'),expected);
 }
 assert.equal(boot('invalid',['de-DE','fr-CA']).lang,'fr');assert.equal(boot(null,['de-DE']).lang,'en');assert.equal(boot(null,['pt-BR'],true).lang,'pt');
});

test('browser deployment catalogue exposes localized Northflank and Coolify actions',async()=>{
 const source=await readFile(new URL('../web/i18n.js',import.meta.url),'utf8');
 // Execute the actual browser asset as a script so coverage is attributed to that file.
 const {Script}=await import('node:vm');
 const script=new Script(source,{filename:new URL('../web/i18n.js',import.meta.url).pathname});
 for(const [lang,northflank,coolify] of [['it','Installa su Northflank','Installa su Coolify'],['fr','Déployer sur Northflank','Déployer sur Coolify'],['es','Desplegar en Northflank','Desplegar en Coolify'],['pt','Instalar na Northflank','Instalar no Coolify'],['en','Deploy on Northflank','Deploy on Coolify']]){
  const window={};
  script.runInNewContext({window,navigator:{languages:[lang]},localStorage:{getItem:()=>lang},document:{readyState:'loading',addEventListener(){}}});
  assert.equal(window.SW_I18N.t('Deploy on Northflank'),northflank);
  assert.equal(window.SW_I18N.t('Deploy on Coolify'),coolify);
 }
});
