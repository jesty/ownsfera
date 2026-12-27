import {DatabaseSync} from 'node:sqlite';
import {mkdir,chmod} from 'node:fs/promises';
import {join} from 'node:path';
let db:DatabaseSync|undefined;
export function database(){if(!db)throw Error('Storage not initialized');return db}
export function storageReady(){return !!db}
export async function openStorage(root:string){
 if(db)throw Error('Storage already initialized');
 await mkdir(root,{recursive:true,mode:0o700});
 const path=join(root,'ownsfera.db');
 db=new DatabaseSync(path);
 await chmod(path,0o600);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS trusted_circles(id TEXT PRIMARY KEY,owner TEXT NOT NULL,name TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS trusted_circles_owner ON trusted_circles(owner);
 CREATE TABLE IF NOT EXISTS trusted_circle_members(circle TEXT NOT NULL,member TEXT NOT NULL,PRIMARY KEY(circle,member),FOREIGN KEY(circle) REFERENCES trusted_circles(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS trusted_circle_member ON trusted_circle_members(member,circle);
 CREATE TABLE IF NOT EXISTS private_feed_versions(owner TEXT PRIMARY KEY,version TEXT NOT NULL,ready INTEGER NOT NULL CHECK(ready IN (0,1)));
 CREATE TABLE IF NOT EXISTS private_request_nonces(actor TEXT NOT NULL,nonce TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(actor,nonce));
 CREATE INDEX IF NOT EXISTS private_request_expiry ON private_request_nonces(expires);
 CREATE TABLE IF NOT EXISTS rss_article_images(url TEXT PRIMARY KEY,image TEXT,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS rss_article_images_expiry ON rss_article_images(expires);
 CREATE TABLE IF NOT EXISTS reactions(post TEXT NOT NULL,actor TEXT NOT NULL,id TEXT NOT NULL,reaction TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(post,actor));
 CREATE TABLE IF NOT EXISTS reaction_nonces(id TEXT PRIMARY KEY,issued INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS interaction_notifications(owner TEXT NOT NULL,id TEXT NOT NULL,post TEXT NOT NULL,kind TEXT NOT NULL,actor TEXT NOT NULL,name TEXT NOT NULL,preview TEXT NOT NULL,created TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,id));
 CREATE INDEX IF NOT EXISTS interaction_notification_order ON interaction_notifications(owner,created DESC);
 CREATE INDEX IF NOT EXISTS interaction_notification_unread ON interaction_notifications(owner,seen);
 CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(kind,id));
 CREATE TABLE IF NOT EXISTS demo_registration_daily(day TEXT PRIMARY KEY, anonymous INTEGER NOT NULL DEFAULT 0 CHECK(anonymous>=0), passkey INTEGER NOT NULL DEFAULT 0 CHECK(passkey>=0), peak_active INTEGER NOT NULL DEFAULT 0 CHECK(peak_active>=0));
 CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)));
 CREATE TABLE IF NOT EXISTS publications(owner TEXT NOT NULL,id TEXT NOT NULL,position INTEGER NOT NULL,created TEXT NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(owner,id),FOREIGN KEY(owner) REFERENCES profiles(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS publication_order ON publications(owner,kind,created DESC,id);
 CREATE INDEX IF NOT EXISTS story_expiry_order ON publications(created,owner) WHERE kind='story';
 CREATE TABLE IF NOT EXISTS archived_stories(owner TEXT NOT NULL,id TEXT NOT NULL,created TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(owner,id),FOREIGN KEY(owner) REFERENCES profiles(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS archived_story_order ON archived_stories(owner,created DESC,id DESC);
 CREATE TABLE IF NOT EXISTS archived_story_media(owner TEXT NOT NULL,id TEXT NOT NULL,url TEXT NOT NULL,PRIMARY KEY(owner,id,url),FOREIGN KEY(owner,id) REFERENCES archived_stories(owner,id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS archived_story_media_url ON archived_story_media(owner,url);
 CREATE TABLE IF NOT EXISTS story_regeneration(owner TEXT PRIMARY KEY,FOREIGN KEY(owner) REFERENCES profiles(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS story_snapshot_deadlines(owner TEXT NOT NULL,kind TEXT NOT NULL,deadline INTEGER,PRIMARY KEY(owner,kind));
 CREATE TABLE IF NOT EXISTS sources(owner TEXT NOT NULL,slug TEXT NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(owner,slug),FOREIGN KEY(owner) REFERENCES profiles(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS read_status(owner TEXT NOT NULL,key TEXT NOT NULL,position INTEGER NOT NULL,PRIMARY KEY(owner,key),FOREIGN KEY(owner) REFERENCES profiles(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS read_order ON read_status(owner,position);
 CREATE TABLE IF NOT EXISTS comments(ledger TEXT NOT NULL,id TEXT NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(ledger,id));
 CREATE INDEX IF NOT EXISTS comment_order ON comments(ledger,position);
 CREATE TABLE IF NOT EXISTS nonces(ledger TEXT NOT NULL,id TEXT NOT NULL,issued INTEGER NOT NULL,PRIMARY KEY(ledger,id));
 `);
}
/** Wait for the web process to publish its completed migration, without creating or changing the database. */
export async function waitForWebStorage(root:string,{timeoutMs=60000,pollMs=250,signal}:{timeoutMs?:number;pollMs?:number;signal?:AbortSignal}={}):Promise<boolean>{
 const deadline=Date.now()+timeoutMs;
 while(!signal?.aborted){
  let probe:DatabaseSync|undefined;
  try{
   probe=new DatabaseSync(join(root,'ownsfera.db'),{readOnly:true});
   const row=probe.prepare("SELECT value FROM metadata WHERE key='json_import_v1'").get();
   if(row?.value==='complete')return true;
  }catch(e){
   // A missing file/table or a transient lock is normal during first startup.
   const code=(e as {errcode?:number}).errcode;
   if(code!==1&&code!==5&&code!==6&&code!==14)throw e;
  }finally{probe?.close()}
  const remaining=deadline-Date.now();if(remaining<=0)throw Error('Timed out waiting for web storage migration');
  await new Promise<void>(resolve=>{
   const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve()};
   const timer=setTimeout(done,Math.min(pollMs,remaining));signal?.addEventListener('abort',done,{once:true});if(signal?.aborted)done();
  });
 }
 return false;
}
export function closeStorage(){db?.close();db=undefined}
export function transaction<T>(fn:()=>T):T{const d=database();d.exec('BEGIN IMMEDIATE');try{const result=fn();d.exec('COMMIT');return result}catch(e){d.exec('ROLLBACK');throw e}}
export function metadata(key:string){return database().prepare('SELECT value FROM metadata WHERE key=?').get(key)?.value as string|undefined}
export function setMetadata(key:string,value:string){database().prepare('INSERT INTO metadata VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,value)}
export function getRecord<T>(kind:string,id:string):T|undefined{const row=database().prepare('SELECT data FROM records WHERE kind=? AND id=?').get(kind,id);return row?JSON.parse(String(row.data)) as T:undefined}
export function putRecord(kind:string,id:string,value:unknown){database().prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data').run(kind,id,JSON.stringify(value))}
export function recordIds(kind:string){return database().prepare('SELECT id FROM records WHERE kind=? ORDER BY id').all(kind).map(r=>String(r.id))}
export function socialIds(){return database().prepare('SELECT id FROM profiles ORDER BY id').all().map(r=>String(r.id))}
export function hasSocial(id:string){return !!database().prepare('SELECT 1 FROM profiles WHERE id=?').get(id)}
type SocialRecord={posts:{id:string;createdAt:string;type:string}[];sources:{slug:string}[];read:string[];[key:string]:unknown};
function syncRows(table:'publications'|'sources',owner:string,rows:{id:string;data:unknown;created?:string;kind?:string}[]){
 const d=database(),key=table==='publications'?'id':'slug';
 const existing=d.prepare('SELECT '+key+' AS id FROM '+table+' WHERE owner=?').all(owner);
 const keep=new Set(rows.map(r=>r.id));
 const del=d.prepare('DELETE FROM '+table+' WHERE owner=? AND '+key+'=?');
 for(const r of existing)if(!keep.has(String(r.id)))del.run(owner,String(r.id));
 const put=table==='publications'?d.prepare('INSERT INTO publications VALUES(?,?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET position=excluded.position,created=excluded.created,kind=excluded.kind,data=excluded.data WHERE position<>excluded.position OR data<>excluded.data'):d.prepare('INSERT INTO sources VALUES(?,?,?,?) ON CONFLICT(owner,slug) DO UPDATE SET position=excluded.position,data=excluded.data WHERE position<>excluded.position OR data<>excluded.data');
 rows.forEach((r,i)=>{if(table==='publications')put.run(owner,r.id,i,r.created!,r.kind!,JSON.stringify(r.data));else put.run(owner,r.id,i,JSON.stringify(r.data))});
}
export function writeSocial(id:string,value:SocialRecord){
 const {posts,sources,read,...profile}=value;const d=database();
 d.prepare('INSERT INTO profiles VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data').run(id,JSON.stringify(profile));
 syncRows('publications',id,posts.map(p=>({id:p.id,data:p,created:p.createdAt,kind:p.type})));
 syncRows('sources',id,sources.map(s=>({id:s.slug,data:s})));
 const keys=[...new Set(read)];const keep=new Set(keys);
 const del=d.prepare('DELETE FROM read_status WHERE owner=? AND key=?');
 for(const r of d.prepare('SELECT key FROM read_status WHERE owner=?').all(id))if(!keep.has(String(r.key)))del.run(id,String(r.key));
 const put=d.prepare('INSERT INTO read_status VALUES(?,?,?) ON CONFLICT(owner,key) DO UPDATE SET position=excluded.position WHERE position<>excluded.position');
 keys.forEach((key,i)=>put.run(id,key,i));
}
export function readSocial<T>(id:string):T|undefined{
 const d=database(),row=d.prepare('SELECT data FROM profiles WHERE id=?').get(id);if(!row)return;
 const rows=(sql:string)=>d.prepare(sql).all(id).map(r=>JSON.parse(String(r.data)));
 return {...JSON.parse(String(row.data)),posts:rows('SELECT data FROM publications WHERE owner=? ORDER BY position'),sources:rows('SELECT data FROM sources WHERE owner=? ORDER BY position'),read:d.prepare('SELECT key FROM read_status WHERE owner=? ORDER BY position').all(id).map(r=>String(r.key))} as T;
}
export function readKeys(id:string){return database().prepare('SELECT key FROM read_status WHERE owner=? ORDER BY position').all(id).map(r=>String(r.key))}
export function updateRead(id:string,keys:string[],read:boolean){transaction(()=>{const d=database();if(!hasSocial(id))throw Error('Profile not found');const put=d.prepare('INSERT OR IGNORE INTO read_status VALUES(?,?,?)'),del=d.prepare('DELETE FROM read_status WHERE owner=? AND key=?');let pos=Number(d.prepare('SELECT COALESCE(MAX(position),-1) AS n FROM read_status WHERE owner=?').get(id)?.n??-1);for(const key of keys)if(read)put.run(id,key,++pos);else del.run(id,key);d.prepare('DELETE FROM read_status WHERE owner=? AND key IN (SELECT key FROM read_status WHERE owner=? ORDER BY position DESC LIMIT -1 OFFSET 5000)').run(id,id)})}
type Ledger={comments:{id:string}[];nonces:Record<string,number>};
export function writeLedger(id:string,value:Ledger){const d=database();d.prepare('DELETE FROM comments WHERE ledger=?').run(id);d.prepare('DELETE FROM nonces WHERE ledger=?').run(id);const c=d.prepare('INSERT INTO comments VALUES(?,?,?,?)');value.comments.forEach((v,i)=>c.run(id,v.id,i,JSON.stringify(v)));const n=d.prepare('INSERT INTO nonces VALUES(?,?,?)');for(const [key,issued] of Object.entries(value.nonces))n.run(id,key,issued)}
export function readLedger<T>(id:string):T{const d=database();return {comments:d.prepare('SELECT data FROM comments WHERE ledger=? ORDER BY position').all(id).map(r=>JSON.parse(String(r.data))),nonces:Object.fromEntries(d.prepare('SELECT id,issued FROM nonces WHERE ledger=?').all(id).map(r=>[String(r.id),Number(r.issued)]))} as T}
export function commentPage<T>(id:string,offset:number,limit:number){const d=database();return {comments:d.prepare('SELECT data FROM comments WHERE ledger=? ORDER BY position LIMIT ? OFFSET ?').all(id,limit,offset).map(r=>JSON.parse(String(r.data)) as T),total:Number(d.prepare('SELECT count(*) AS n FROM comments WHERE ledger=?').get(id)?.n??0)}}
