import type {DatabaseSync} from 'node:sqlite';

export type SessionRecord={
 id:string;userId:string;provider:string;credentialId?:string;
 name:string;client:string;createdAt:string;lastSeenAt:string;expiresAt:number;
 legacyHash?:string;revokedAt?:string;
 tokenHash?:string;tokenIssuedAt?:number;accountName?:string;
};

export interface SessionLedger{
 get(id:string):SessionRecord|undefined;
 legacy(hash:string):SessionRecord|undefined;
 token(hash:string):SessionRecord|undefined;
 list(userId:string):SessionRecord[];
 put(record:SessionRecord):void;
 remove(id:string):void;
 count():number;
 expired(before:number):SessionRecord[];
 blockLegacy(userId:string):void;
 legacyBlocked(userId:string):boolean;
 atomic<T>(fn:()=>T):T;
}

/** One persistent ledger for the web and messaging processes. Session IDs
 * remain stable for legacy signed cookies and existing device management.
 * Imported revocations are preserved; the migration marker prevents resurrection.
 */
export function createSqliteSessionLedger(db:DatabaseSync,readLegacy:()=>{sessions:SessionRecord[];legacyBlocks?:string[]}):SessionLedger{
 db.exec(`CREATE TABLE IF NOT EXISTS browser_sessions(
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  legacy_hash TEXT UNIQUE,
  token_hash TEXT,
  expires_at INTEGER NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data))
 );
 CREATE INDEX IF NOT EXISTS browser_sessions_user ON browser_sessions(user_id);
 CREATE INDEX IF NOT EXISTS browser_sessions_expiry ON browser_sessions(expires_at);
 CREATE TABLE IF NOT EXISTS browser_session_legacy_blocks(user_id TEXT PRIMARY KEY NOT NULL);
 CREATE TABLE IF NOT EXISTS browser_session_migration(id INTEGER PRIMARY KEY CHECK(id=1));`);
 if(!db.prepare('PRAGMA table_info(browser_sessions)').all().some(column=>column.name==='token_hash'))db.exec('ALTER TABLE browser_sessions ADD COLUMN token_hash TEXT');
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS browser_sessions_token ON browser_sessions(token_hash)');
 const parse=(row:{data?:unknown}|undefined)=>row?JSON.parse(String(row.data)) as SessionRecord:undefined;
 const get=db.prepare('SELECT data FROM browser_sessions WHERE id=?');
 const legacy=db.prepare('SELECT data FROM browser_sessions WHERE legacy_hash=?');
 const token=db.prepare('SELECT data FROM browser_sessions WHERE token_hash=?');
 const list=db.prepare('SELECT data FROM browser_sessions WHERE user_id=?');
 const insert=db.prepare('INSERT INTO browser_sessions(id,user_id,legacy_hash,token_hash,expires_at,data) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET legacy_hash=excluded.legacy_hash,token_hash=excluded.token_hash,expires_at=excluded.expires_at,data=excluded.data WHERE user_id=excluded.user_id');
 const put=(r:SessionRecord)=>{if(insert.run(r.id,r.userId,r.legacyHash??null,r.tokenHash??null,r.expiresAt,JSON.stringify(r)).changes!==1)throw Error('Session ownership mismatch')};
 const del=db.prepare('DELETE FROM browser_sessions WHERE id=?');
 const count=db.prepare('SELECT count(*) AS n FROM browser_sessions');
 const expired=db.prepare('SELECT data FROM browser_sessions WHERE expires_at<?');
 const block=db.prepare('INSERT OR IGNORE INTO browser_session_legacy_blocks VALUES(?)');
 const blocked=db.prepare('SELECT 1 FROM browser_session_legacy_blocks WHERE user_id=?');
 // Caller may already own the shared database transaction for a credential reset.
 const atomic=<T>(fn:()=>T):T=>{
  if(db.isTransaction)return fn();
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result}
  catch(error){db.exec('ROLLBACK');throw error}
 };
 atomic(()=>{
  if(db.prepare('SELECT id FROM browser_session_migration WHERE id=1').get())return;
  const imported=readLegacy();
  for(const record of imported.sessions)put(record);
  for(const userId of imported.legacyBlocks??[])block.run(userId);
  db.prepare('INSERT INTO browser_session_migration VALUES(1)').run();
 });
 return {
  get:id=>parse(get.get(id)),
  legacy:hash=>parse(legacy.get(hash)),
  token:hash=>parse(token.get(hash)),
  list:userId=>list.all(userId).map(row=>parse(row)!),
  put,remove:id=>{del.run(id)},
  count:()=>Number(count.get()?.n),
  expired:before=>expired.all(before).map(row=>parse(row)!),
  blockLegacy:userId=>{block.run(userId)},
  legacyBlocked:userId=>!!blocked.get(userId),
  atomic
 };
}
