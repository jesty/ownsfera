import {randomBytes,createHash} from 'node:crypto';
import {database,getRecord,putRecord,recordIds,storageReady,transaction} from './sqlite-store.js';
import {recordDemoRegistration,type DemoRegistrationKind} from './demo-statistics.js';
export const DEMO=process.env.DEMO_MODE==='true';
const int=(key:string,fallback:number,min:number,max:number)=>{const n=Number(process.env[key]||fallback);if(!Number.isInteger(n)||n<min||n>max)throw Error('Invalid '+key);return n};
export const DEMO_TTL=int('DEMO_ACCOUNT_TTL_MINUTES',60,1,1440)*60000;
export const DEMO_MAX=int('DEMO_MAX_ACCOUNTS',50,1,500);
export function demoExpiry(id:string){return storageReady()?getRecord<{expires:number}>('demo-account',id)?.expires||0:0}
export function demoActive(id:string){return !DEMO||demoExpiry(id)>Date.now()}
export function demoCapacityWaitSeconds(expiries:readonly number[],max:number,now=Date.now()):number {
 const active=expiries.filter(expiry=>expiry>now).sort((a,b)=>a-b);
 // If the operator lowered capacity, enough accounts must expire to open a slot.
 return active.length<max?0:Math.max(1,Math.ceil((active[active.length-max]-now)/1000));
}
export function demoRetryAfterSeconds(now=Date.now()){return DEMO?demoCapacityWaitSeconds(recordIds('demo-account').map(demoExpiry),DEMO_MAX,now):0}
export function demoCapacity(){return demoRetryAfterSeconds()===0}
export function registerDemo(id='u_'+randomBytes(20).toString('hex'),kind:DemoRegistrationKind='anonymous'){
 if(!DEMO)throw Error('Demo account limit or invalid account');
 return transaction(()=>{
  if(!demoCapacity()||demoExpiry(id))throw Error('Demo account limit or invalid account');
  const now=Date.now();
  putRecord('demo-account',id,{expires:now+DEMO_TTL});
  recordDemoRegistration(kind,now);
  return id;
 });
}
export function expiredDemoIds(){return DEMO?recordIds('demo-account').filter(id=>!demoActive(id)):[]}
export function deleteDemoRecords(id:string){if(!DEMO||!demoExpiry(id)||demoActive(id))throw Error('Invalid demo cleanup');const db=database();const prefix=(process.env.PUBLIC_URL||'http://localhost:3000').replace(/\/$/,'')+'/social/u/'+id.slice(2)+'/';transaction(()=>{
 for(const row of db.prepare('SELECT id FROM publications WHERE owner=?').all(id)){const ledger=createHash('sha256').update(prefix+'post/'+String(row.id)).digest('hex');db.prepare('DELETE FROM comments WHERE ledger=?').run(ledger);db.prepare('DELETE FROM nonces WHERE ledger=?').run(ledger)}
 db.prepare("DELETE FROM comments WHERE json_extract(data,'$.author.profile')=?").run(prefix);
 if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bookmarks'").get())db.prepare("DELETE FROM bookmarks WHERE owner=? OR instr(data,?)>0").run(id,prefix);
 db.prepare('DELETE FROM profiles WHERE id=?').run(id);db.prepare('DELETE FROM interaction_notifications WHERE owner=? OR actor LIKE ? OR post LIKE ?').run(id,'%'+id.slice(2)+'%','%'+id.slice(2)+'%');db.prepare('DELETE FROM reactions WHERE actor LIKE ? OR post LIKE ?').run('%'+id.slice(2)+'%','%'+id.slice(2)+'%');db.prepare("DELETE FROM records WHERE id=? AND kind IN ('watch-user','push-preferences','federation-profile-key')").run(id);for(const key of recordIds('push-device')){const v=getRecord<{owner:string;principal:string}>('push-device',key);if(v?.owner===id||v?.principal===id)db.prepare("DELETE FROM records WHERE id=? AND kind IN ('push-device','push-cursor','push-batch')").run(key)} })}
export function finishDemoCleanup(id:string){database().prepare("DELETE FROM records WHERE kind='demo-account' AND id=?").run(id)}

export const DEMO_MAX_SOURCES=int('DEMO_MAX_SOURCES',10,5,100);
export const DEMO_MAX_SEARCHES=int('DEMO_MAX_SEARCHES',3,2,100);
export const DEMO_MAX_POSTS=int('DEMO_MAX_POSTS',20,1,500);
export const DEMO_MAX_MEDIA_BYTES=int('DEMO_MAX_MEDIA_MB',25,1,200)*1000000;
export const DEMO_MAX_BOOKMARKS=int('DEMO_MAX_BOOKMARKS',50,1,500);
export const DEMO_MAX_REGISTRATIONS=int('DEMO_MAX_REGISTRATIONS_PER_IP',5,1,100);
export function requireDemoActive(id:string){if(!demoActive(id))throw Error('Demo account unavailable or expired')}
export function allowDemoRegistration(ip:string,now=Date.now()){if(!DEMO)return true;return transaction(()=>{const db=database();db.exec('CREATE TABLE IF NOT EXISTS demo_registration_rate(ip TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)');db.prepare('DELETE FROM demo_registration_rate WHERE expires<=?').run(now);const key=createHash('sha256').update(ip).digest('hex');const old=db.prepare('SELECT count FROM demo_registration_rate WHERE ip=?').get(key);if(Number(old?.count||0)>=DEMO_MAX_REGISTRATIONS)return false;db.prepare('INSERT INTO demo_registration_rate VALUES(?,?,?) ON CONFLICT(ip) DO UPDATE SET count=count+1').run(key,1,now+3600000);return true})}
