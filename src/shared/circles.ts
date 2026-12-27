export type Visibility={kind:'public'}|{kind:'private'}|{kind:'circles';circleIds:string[]};
export type Circle={id:string;owner:string;name:string;members:string[]};
export const publicVisibility:Visibility={kind:'public'};
