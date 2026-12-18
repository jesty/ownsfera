/** Shared JSON transport for the existing social and watch endpoints. */
async function request<T>(prefix:string,path:string,method:string,body?:unknown):Promise<T>{
 const res=await fetch(prefix+path,{method,headers:{'Content-Type':'application/json','X-Ownsfera-Profile':(globalThis as typeof globalThis & {window:{__VW_ACCOUNT_ID__?:string}}).window.__VW_ACCOUNT_ID__||''},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await res.json();
 if(!res.ok)throw Error(value.error||'Request failed');
 return value as T;
}
export function api<T=any>(path:string,method='GET',body?:unknown):Promise<T>{
 return request<T>('/api/social/',path,method,body);
}
export function watchApi<T=unknown>(path:string,method='GET',body?:unknown):Promise<T>{
 return request<T>('/api/',path,method,body);
}
