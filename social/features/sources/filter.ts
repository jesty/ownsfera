import type {Priority} from '../../../src/shared/feed-algorithm.js';
export type FollowedRow={id:string;name:string;url:string;local?:boolean;extra?:string;last?:string;next?:string;status?:string;error?:string;priority?:Priority;notify?:boolean};
export function filterFollowedRows(rows:FollowedRow[],query:string,errorsOnly:boolean){
 const errorCount=rows.filter(row=>row.error).length;
 return rows.filter(row=>(!errorsOnly||!errorCount||row.error)&&[row.name,row.url,row.extra,row.error].some(v=>v?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).sort((a,b)=>Number(Boolean(b.error))-Number(Boolean(a.error)));
}
