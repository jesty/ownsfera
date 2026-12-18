import {DatabaseSync} from 'node:sqlite';
import {existsSync,statSync,copyFileSync,constants,mkdtempSync,chmodSync,renameSync,writeFileSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {join} from 'node:path';

function verify(file:string){
 const db=new DatabaseSync(file,{readOnly:true});
 try{const row=db.prepare('PRAGMA integrity_check').get();if(row?.integrity_check!=='ok')throw Error('Database integrity check failed');}
 finally{db.close()}
}
export function renameStorage(root:string,required=false){
 const old=join(root,'secondwatch.db'),target=join(root,'ownsfera.db'),pending=join(root,'ownsfera-rename.pending');
 if(existsSync(old)&&existsSync(target))throw Error('Both database names exist; refusing to choose or overwrite data');
 if(!existsSync(old)){if(required&&!existsSync(target))throw Error('Existing database missing; refusing to initialize empty production data');return false}
 if(!statSync(old).isFile())throw Error('Existing SQLite path is not a regular file');
 // Runs only in the supervisor, before any worker opens SQLite.
 const db=new DatabaseSync(old);
 try{
  db.exec('PRAGMA busy_timeout=5000');
  const ck=db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
  if(ck?.busy!==0)throw Error('SQLite still in use; refusing rename');
  const result=db.prepare('PRAGMA integrity_check').get();if(result?.integrity_check!=='ok')throw Error('Original SQLite integrity check failed');
 }finally{db.close()}
 for(const suffix of ['-wal','-shm','-journal'])if(existsSync(old+suffix))throw Error('SQLite sidecar still present; refusing rename');
 // A verified, private, immutable-in-practice copy is retained on the same volume.
 const backupDir=mkdtempSync(join(root,'ownsfera-pre-rename-'));
 chmodSync(backupDir,0o700);
 const backup=join(backupDir,'ownsfera.db');
 copyFileSync(old,backup,constants.COPYFILE_EXCL);chmodSync(backup,0o600);verify(backup);
 const fd=openSync(backup,'r');try{fsyncSync(fd)}finally{closeSync(fd)}
 writeFileSync(pending,'pending\n',{mode:0o600});
 if(existsSync(target))throw Error('Destination appeared during migration; refusing overwrite');
 renameSync(old,target);verify(target);
 console.info('[ownsfera-rename] SQLite integrity verified; private pre-rename backup retained; database renamed');
 return true;
}
