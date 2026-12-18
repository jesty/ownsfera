import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const script=await readFile(new URL('../web/passkeys.js',import.meta.url),'utf8');

function fixture({accepted=true}={}){
 const requests=[],nodes=[];
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.events={};this.value='';this.returnValue='';this.removed=false}
  append(...children){this.children.push(...children)}
  setAttribute(name,value){this.attributes[name]=value}
  addEventListener(name,fn){this.events[name]=fn}
  showModal(){this.open=true}
  close(value=''){this.returnValue=value;this.open=false;this.events.close()}
  remove(){this.removed=true}
 }
 const body=new Element('body');
 const document={body,readyState:'loading',addEventListener(){},createElement(tag){const element=new Element(tag);nodes.push(element);return element}};
 const window={__VW_ACCESS_KEY_AUTH__:true,SW_I18N:{t:s=>s}};
 const fetch=async(url,options)=>{
  requests.push({url,body:options.body?JSON.parse(options.body):null});
  if(url==='/api/access-key/status')return {ok:true,json:async()=>({method:'access-key',username:'alice'})};
  if(url==='/api/access-key/confirm')return {ok:accepted,json:async()=>accepted?{ok:true}:{error:'Invalid access key'}};
  throw Error('Unexpected request '+url);
 };
 runInNewContext(script,{window,document,fetch});
 return {window,requests,nodes,body};
}
test('fresh Access Key confirmation uses the shared native dialog and clears secrets',async()=>{
 const f=fixture(),result=f.window.SW_confirmSensitive();
 await new Promise(resolve=>setImmediate(resolve));
 const [dialog]=f.body.children,[form]=dialog.children,[label,actions]=form.children,[input]=label.children,[cancel,confirm]=actions.children;
 assert.equal(dialog.className,'sw-sensitive-dialog');
 assert.equal(dialog.attributes['aria-label'],'Access key');assert.ok(dialog.open);
 assert.equal(form.className,'sw-form');assert.equal(form.method,'dialog');
 assert.equal(input.type,'password');assert.equal(input.autofocus,true);assert.equal(input.required,true);
 assert.equal(cancel.className,'sw-secondary');assert.equal(cancel.type,'button');
 assert.equal(confirm.className,'sw-primary');assert.equal(confirm.type,'submit');assert.equal(confirm.value,'confirm');
 input.value='test-key';dialog.close(confirm.value);
 await result;
 assert.deepEqual(f.requests,[{url:'/api/access-key/status',body:null},{url:'/api/access-key/confirm',body:{username:'alice',key:'test-key'}}]);
 assert.equal(input.value,'');assert.equal(dialog.removed,true);
 const css=await readFile(new URL('../web/social.css',import.meta.url),'utf8');
 assert.match(css,/\.sw-sensitive-dialog\{[^}]*background:var\(--paper\)[^}]*color:var\(--ink\)/);
 assert.match(css,/\.sw-sensitive-dialog::backdrop\{/);
});
test('cancellation and a rejected proof clear the dialog without bypassing verification',async()=>{
 for(const cancel of [true,false]){
  const f=fixture({accepted:false}),result=f.window.SW_confirmSensitive(),rejected=assert.rejects(result,cancel?/Operation cancelled/:/Invalid access key/);
  await new Promise(resolve=>setImmediate(resolve));
  const [dialog]=f.body.children,[form]=dialog.children,[label,actions]=form.children,[input]=label.children;
  input.value='test-key';
  if(cancel)actions.children[0].onclick();else dialog.close('confirm');
  await rejected;
  assert.equal(input.value,'');assert.ok(dialog.removed);
  assert.equal(f.requests.length,cancel?1:2);
 }
});
