import {readFile,stat,statfs} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../multi-store.js';
import {status as scannerStatus} from '../scan-queue.js';
import {database} from '../sqlite-store.js';
import {rssCacheStats} from '../social.js';
import {imageCacheStats} from '../images.js';
import {rssGate,imageGate,uploadGate} from '../performance.js';
export async function healthReport(searches:number,SCAN_PAUSED:boolean){
 const readMetric=async(name:string)=>{try{const v=(await readFile('/sys/fs/cgroup/'+name,'utf8')).trim();return /^\d+$/.test(v)?Number(v):null}catch{return null}};
 const disk=await statfs(ROOT);const fileSize=async(name:string)=>(await stat(join(ROOT,name)).catch(()=>null))?.size||0;
 const scan=scannerStatus();const cpu=await readFile('/sys/fs/cgroup/cpu.stat','utf8').catch(()=> '');
 const quota=await readFile('/sys/fs/cgroup/cpu.max','utf8').catch(()=> '');
 const count=(table:'profiles'|'sources'|'publications')=>Number(database().prepare('SELECT count(*) AS n FROM '+table).get()?.n||0);
 return {sampledAt:new Date().toISOString(),uptimeSeconds:Math.floor(process.uptime()),cpuUsageMicroseconds:Number(/usage_usec (\d+)/.exec(cpu)?.[1])||null,cpuQuota:quota.trim()||null,containerMemoryBytes:await readMetric('memory.current'),containerMemoryLimitBytes:await readMetric('memory.max'),webRssBytes:process.memoryUsage().rss,diskTotalBytes:disk.blocks*disk.bsize,diskAvailableBytes:disk.bavail*disk.bsize,databaseBytes:await fileSize('ownsfera.db')+await fileSize('ownsfera.db-wal'),profiles:count('profiles'),sources:count('sources'),publications:count('publications'),searches,rssCache:rssCacheStats(),imageCache:imageCacheStats(),queues:{rss:rssGate.stats(),image:imageGate.stats(),upload:uploadGate.stats()},scraper:{alive:!!scan&&Date.now()-scan.heartbeat<30000,scanning:!!scan?.scanning,nextCheck:scan?.nextCheck||null,paused:SCAN_PAUSED,sandbox:process.env.CHROMIUM_SANDBOX!=='false'},security:{nonRoot:typeof process.getuid==='function'?process.getuid()!==0:null,manualScraping:false}};
}
