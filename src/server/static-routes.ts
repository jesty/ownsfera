import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {Resvg} from '@resvg/resvg-js';
import {socialHtml} from './http.js';

export async function loadStaticAssets(WEB_DIR:string){
 const socialTemplate=await readFile(join(WEB_DIR,'social.html'),'utf8');const homeTemplate=await readFile(join(WEB_DIR,'home.html'),'utf8');const passkeyScript=await readFile(join(WEB_DIR,'passkeys.js'),'utf8');const deviceAddTemplate=await readFile(join(WEB_DIR,'device-add.html'),'utf8');const deviceLinkScript=await readFile(join(WEB_DIR,'device-link.js'),'utf8');const i18nScript=await readFile(join(WEB_DIR,'i18n.js'),'utf8');const installScript=await readFile(join(WEB_DIR,'install-app.js'),'utf8');const manifest=await readFile(join(WEB_DIR,'manifest.webmanifest'));const sw=await readFile(join(WEB_DIR,'sw.js'));const iconSvg=await readFile(join(WEB_DIR,'icon.svg'));
 // PNG icons are rendered from the canonical SVG so PWA, iOS and favicon stay consistent.
 const icon192=Buffer.from(new Resvg(iconSvg,{fitTo:{mode:'width',value:192}}).render().asPng());
 const icon512=Buffer.from(new Resvg(iconSvg,{fitTo:{mode:'width',value:512}}).render().asPng());
 return {WEB_DIR,socialTemplate,homeTemplate,passkeyScript,deviceAddTemplate,deviceLinkScript,i18nScript,installScript,manifest,sw,iconSvg,icon192,icon512};
}
export type StaticAssets=Awaited<ReturnType<typeof loadStaticAssets>>;
export async function handleStaticRoute(req:IncomingMessage,res:ServerResponse,url:URL,assets:StaticAssets):Promise<boolean>{
 const {WEB_DIR,socialTemplate,homeTemplate,passkeyScript,deviceAddTemplate,deviceLinkScript,i18nScript,installScript,manifest,sw,iconSvg,icon192,icon512}=assets;
  if(req.method==='GET'&&url.pathname==='/manifest.webmanifest'){res.writeHead(200,{'Content-Type':'application/manifest+json','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});res.end(manifest);return true;}
  if(req.method==='GET'&&url.pathname==='/device-link.js'){
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(deviceLinkScript);return true;
  }
  if(req.method==='GET'&&url.pathname==='/devices/add'){
   socialHtml(res,deviceAddTemplate);return true;
  }
  if(req.method==='GET'&&url.pathname==='/passkeys.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(passkeyScript);return true;}
  if(req.method==='GET'&&['/social.css','/social-app.js'].includes(url.pathname)){
   const content=await readFile(join(WEB_DIR,url.pathname.slice(1)));
   res.writeHead(200,{'Content-Type':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'});
   res.end(content);return true;
  }
  if(req.method==='GET'&&url.pathname==='/install-app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});res.end(installScript);return true;}
  if(req.method==='GET'&&url.pathname==='/i18n.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});res.end(i18nScript);return true;}
  if(req.method==='GET'&&url.pathname==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','Service-Worker-Allowed':'/','X-Content-Type-Options':'nosniff'});res.end(sw);return true;}
  if(req.method==='GET'&&url.pathname==='/icon.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml; charset=utf-8','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(iconSvg);return true;}
  if(req.method==='GET'&&['/icon-192.png','/icon-512.png'].includes(url.pathname)){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(url.pathname.endsWith('192.png')?icon192:icon512);return true;}
 return false;
}
