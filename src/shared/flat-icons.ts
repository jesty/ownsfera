import type {Visibility} from './circles.js';

type Shape={d:string}|{cx:number;cy:number;r:number};
/** Single geometry catalog for both React controls and static publication HTML. */
export const flatIcons={
 public:[{d:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z'},{cx:12,cy:12,r:3}],
 private:[{d:'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.3 6.3C3.6 8.3 2 12 2 12s4 7 10 7a10 10 0 0 0 4.1-.9'}],
 circles:[{cx:12,cy:12,r:8}],
 lock:[{d:'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4M12 14v3'}],
 edit:[{d:'m16 3 5 5M4 20l4-1L21 6a2 2 0 0 0-3-3L5 16l-1 4Z'}],
 pencil:[{d:'m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z'}],
 delete:[{d:'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 10v7m4-7v7'}],
 close:[{d:'M6 6l12 12M18 6 6 18'}],
 'chevron-down':[{d:'m6 9 6 6 6-6'}],
 emoji:[{cx:12,cy:12,r:9},{d:'M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01'}],
 mask:[{cx:12,cy:12,r:9},{d:'M8 16a4 4 0 0 0 8 0M3 9h6a2 2 0 0 1 2 2v1H3M21 9h-6a2 2 0 0 0-2 2v1h8'}],
} satisfies Record<string,Shape[]>;
export type FlatIconName=keyof typeof flatIcons;
export type RestrictedAudience=Exclude<Visibility['kind'],'public'>;
export function restrictedIcon(audience?:RestrictedAudience):{name:FlatIconName;label:string}{
 return audience==='circles'?{name:'circles',label:'Trusted circles'}:audience==='private'?{name:'private',label:'Only me'}:{name:'lock',label:'Restricted publication'};
}
/** Static HTML uses trusted constant shapes only, never interpolated user input. */
export function flatIconMarkup(name:FlatIconName,size=20){
 return '<svg data-icon="'+name+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:middle">'+flatIcons[name].map(shape=>'d' in shape?'<path d="'+shape.d+'"/>':'<circle cx="'+shape.cx+'" cy="'+shape.cy+'" r="'+shape.r+'"/>').join('')+'</svg>';
}
