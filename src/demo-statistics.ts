import {database} from './sqlite-store.js';

export type DemoRegistrationKind='anonymous'|'passkey';

/** Called inside the account creation transaction. Only aggregate UTC-day counts are retained. */
export function recordDemoRegistration(kind:DemoRegistrationKind,now:number){
 const db=database();
 const active=Number(db.prepare("SELECT count(*) AS n FROM records WHERE kind='demo-account' AND json_extract(data,'$.expires')>?").get(now)?.n??0);
 db.prepare(`INSERT INTO demo_registration_daily(day,anonymous,passkey,peak_active) VALUES(?,?,?,?)
 ON CONFLICT(day) DO UPDATE SET anonymous=anonymous+excluded.anonymous,passkey=passkey+excluded.passkey,peak_active=max(peak_active,excluded.peak_active)`)
 .run(new Date(now).toISOString().slice(0,10),kind==='anonymous'?1:0,kind==='passkey'?1:0,active);
}
