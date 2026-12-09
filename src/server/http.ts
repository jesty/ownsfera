import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomBytes} from 'node:crypto';
export function json(res:ServerResponse,status:number,body:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))}
export async function body(req:IncomingMessage,limit=16_384){let size=0;const chunks:Buffer[]=[];for await(const part of req){const b=Buffer.from(part);size+=b.length;if(size>limit)throw Error('Request too large');chunks.push(b)}const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('Invalid JSON body');return parsed}
function nonceHtml(content:string,nonce:string){return content.replace(/<script(?=[\\s>])/gi,'<script nonce="'+nonce+'"')}
export function html(res:ServerResponse,content:string){const nonce=randomBytes(18).toString('base64');content=nonceHtml(content,nonce);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff'});res.end(content)}
export function socialHtml(res:ServerResponse,content:string){const nonce=randomBytes(18).toString('base64');content=nonceHtml(content,nonce);
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: data: blob:; connect-src 'self'; frame-src https://www.youtube.com https://*/videos/embed/; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'"});
 res.end(content);
}
export function redirect(res:ServerResponse,path:string,status:302|303=302){res.writeHead(status,{Location:path,'Cache-Control':'no-store'});res.end()}
export function applySecurityHeaders(res:ServerResponse){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Permissions-Policy','geolocation=(), microphone=()');
 if(process.env.PUBLIC_URL?.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');
}
