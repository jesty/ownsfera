import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage} from 'node:http';
import {parseAndroidShare,stashSharedFile,takeSharedFile} from './share-upload.js';

function multipart(fields:Record<string,string>,file?:{name:string;type:string;bytes:Buffer}){
 const form=new FormData();
 for(const [key,value] of Object.entries(fields))form.set(key,value);
 if(file)form.set('file',new Blob([new Uint8Array(file.bytes)],{type:file.type}),file.name);
 return new Request('https://secondwatch.example/share-target',{method:'POST',body:form});
}
async function asMessage(request:Request):Promise<IncomingMessage>{
 const body=Buffer.from(await request.arrayBuffer());
 const source=Readable.from([body]) as IncomingMessage;
 source.headers={'content-type':request.headers.get('content-type')||'','content-length':String(body.length)};
 return source;
}
test('Android multipart share handles a regular link, caption and photo',async()=>{
 const payload=await asMessage(multipart({url:'https://example.com/story',text:'Good reading'},{
  name:'camera.jpg',type:'image/jpeg',bytes:Buffer.from([0xff,0xd8,0xff,0xd9])
 }));
 const parsed=await parseAndroidShare(payload);
 assert.equal(parsed.params.get('url'),'https://example.com/story');
 assert.equal(parsed.params.get('text'),'Good reading');
 assert.equal(parsed.file?.name,'camera.jpg');
 assert.equal(parsed.file?.type,'image/jpeg');
 assert.deepEqual(parsed.file?.bytes,Buffer.from([0xff,0xd8,0xff,0xd9]));
});
test('staged files are scoped by authenticated account and taken once',()=>{
 const file={bytes:Buffer.from('hello'),name:'note.txt',type:'text/plain'};
 const id=stashSharedFile('u_'+ 'a'.repeat(40),file);
 assert.equal(takeSharedFile('u_'+ 'b'.repeat(40),id),null);
 assert.deepEqual(takeSharedFile('u_'+ 'a'.repeat(40),id)?.bytes,file.bytes);
 assert.equal(takeSharedFile('u_'+ 'a'.repeat(40),id),null);
});
test('unknown shared file formats cannot be staged',async()=>{
 const payload=await asMessage(multipart({title:'file'},{name:'payload.bin',type:'application/octet-stream',bytes:Buffer.from('binary')}));
 await assert.rejects(()=>parseAndroidShare(payload),/not supported/);
});

test('gallery image staging permits files above the publication upload limit',async()=>{const parsed=await parseAndroidShare(await asMessage(multipart({}, {name:'large.jpg',type:'image/jpeg',bytes:Buffer.alloc(15_000_001)})));assert.equal(parsed.file?.bytes.length,15_000_001);});
test('non-image staging retains the 15 MB limit',async()=>{await assert.rejects(parseAndroidShare(await asMessage(multipart({}, {name:'large.pdf',type:'application/pdf',bytes:Buffer.alloc(15_000_001)}))),/exceeds 15 MB/);});
