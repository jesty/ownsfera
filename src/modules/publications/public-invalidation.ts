import {unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../../multi-store.js';
const PUBLIC=join(ROOT,'social','public');

/** Hide stale public snapshots before committing a public-to-restricted mutation. */
export async function invalidatePublicAggregates(id:string){
 const dir=join(PUBLIC,id.slice(2));
 await Promise.all(['rss.xml','atom.xml','feed.json','index.html'].map(name=>unlink(join(dir,name)).catch(error=>{if(error.code!=='ENOENT')throw error})));
}
