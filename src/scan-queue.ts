import {database,transaction,getRecord,putRecord} from './sqlite-store.js';
import type {Shared} from './multi-store.js';
import type {Watch} from './model.js';
import type {Cooldown} from './modules/searches/marketplace-backoff.js';
export type ScanStatus={scanning:boolean;message:string;nextCheck:string|null;currentUrl:string|null;heartbeat:number};
function tables(){const d=database();d.exec(`CREATE TABLE IF NOT EXISTS scan_requests(url TEXT PRIMARY KEY,requested INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS scan_lease(id INTEGER PRIMARY KEY CHECK(id=1),owner TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS scan_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,url TEXT NOT NULL,data TEXT NOT NULL,created INTEGER NOT NULL);`);return d}
export function enqueueScan(url=''){tables().prepare('INSERT INTO scan_requests VALUES(?,?) ON CONFLICT(url) DO UPDATE SET requested=excluded.requested').run(url,Date.now())}
export function takeRequests(){return tables().prepare('SELECT url,requested FROM scan_requests ORDER BY requested').all().map(r=>({url:String(r.url),requested:Number(r.requested)}))}
export function acknowledgeRequest(url:string,requested:number){tables().prepare('DELETE FROM scan_requests WHERE url=? AND requested=?').run(url,requested)}
export function acquireLease(owner:string){const d=tables();return Number(d.prepare('INSERT INTO scan_lease VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE owner=excluded.owner OR expires<=?').run(owner,Date.now()+30_000,Date.now()).changes)>0}
export function releaseLease(owner:string){tables().prepare('DELETE FROM scan_lease WHERE owner=?').run(owner)}
export function status(){return getRecord<ScanStatus>('scanner','status')}
export function setStatus(s:Omit<ScanStatus,'heartbeat'>){putRecord('scanner','status',{...s,heartbeat:Date.now()})}
export function ensureWatch(watch:Watch){transaction(()=>{const s=getRecord<Shared>('shared','searches');if(!s)throw Error('Shared storage missing');if(!s.watches.some(w=>w.url===watch.url)){s.watches.push(watch);putRecord('shared','searches',s)}})}
function assertLease(owner:string){const d=tables();if(!d.prepare('SELECT 1 FROM scan_lease WHERE owner=? AND expires>?').get(owner,Date.now()))throw Error('Scanner lease lost');return d}
export function readScanCooldown(domain:string){return getRecord<Cooldown>('scanner-cooldown',domain)}
export function writeScanCooldown(owner:string,domain:string,state:Cooldown){transaction(()=>{assertLease(owner);putRecord('scanner-cooldown',domain,state)})}
export function commitScan(owner:string,watch:Watch,items:unknown[]){
 transaction(()=>{const d=assertLease(owner);const s=getRecord<Shared>('shared','searches');if(!s)throw Error('Shared storage missing');const i=s.watches.findIndex(w=>w.url===watch.url);if(i<0)s.watches.push(watch);else s.watches[i]=watch;putRecord('shared','searches',s);if(items.length)d.prepare('INSERT INTO scan_events(url,data,created) VALUES(?,?,?)').run(watch.url,JSON.stringify(items),Date.now());d.prepare('DELETE FROM scan_events WHERE created<? OR seq<(SELECT COALESCE(MAX(seq),0)-1000 FROM scan_events)').run(Date.now()-86400000)})
}
export function lastEvent(){return Number(tables().prepare('SELECT COALESCE(MAX(seq),0) AS n FROM scan_events').get()?.n??0)}
export function eventsAfter(seq:number){return tables().prepare('SELECT seq,url,data,created FROM scan_events WHERE seq>? ORDER BY seq LIMIT 100').all(seq).map(r=>({seq:Number(r.seq),url:String(r.url),items:JSON.parse(String(r.data)) as unknown[],created:Number(r.created)}))}
