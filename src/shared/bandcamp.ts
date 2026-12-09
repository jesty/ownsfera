/** Canonical artist catalogue URL; shared by browser routing and the feed adapter. */
export function bandcampArtistUrl(input:string):string|null{
 let u:URL;
 try{u=new URL(input)}catch{return null}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!/^([a-z0-9][a-z0-9-]*)\.bandcamp\.com$/.test(u.hostname)||['www.bandcamp.com','daily.bandcamp.com','get.bandcamp.com','help.bandcamp.com','blog.bandcamp.com','api.bandcamp.com','payments.bandcamp.com','artists.bandcamp.com','bandcamp.bandcamp.com'].includes(u.hostname))return null;
 return 'https://'+u.hostname+'/music';
}
