export type Visibility={kind:'public'}|{kind:'private'}|{kind:'circles';circleIds:string[]};
export type Circle={id:string;owner:string;name:string;members:string[]};
export const publicVisibility:Visibility={kind:'public'};

/** Treat legacy posts without an audience as public; circle ordering is not a change. */
export function sameVisibility(a:Visibility=publicVisibility,b:Visibility=publicVisibility):boolean{
 if(a.kind!==b.kind)return false;
 return a.kind!=='circles'||b.kind==='circles'&&a.circleIds.length===b.circleIds.length&&a.circleIds.every(id=>b.circleIds.includes(id));
}
