import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {PeerTubePlayer} from '../social/components/peertube-player.tsx';
import {AuctionCarousel} from '../social/features/feed/auction-carousel.tsx';
import {SocialCounters} from '../social/features/profiles/social-counters.tsx';
import {PublicationDetail} from '../social/features/publications/publication-detail.tsx';
const h=React.createElement;
const item=(id,extra={})=>({id,title:'Item '+id,description:'Description',link:'https://example.com/post/'+id,publishedAt:'2026-01-01T00:00:00Z',...extra});
const markup=r=>JSON.stringify(r.toJSON());
async function fixture(fn){
 const roots=[],calls=[];let handler=()=>({});
 const win=Object.assign(new EventTarget(),{__VW_GUEST_MODE__:true,__VW_ACCOUNT_ID__:'profile',innerWidth:1000,innerHeight:800});
 const originals=new Map();
 for(const [key,value] of Object.entries({window:win,location:{origin:'https://instance.example'},IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{calls.push({url,method:init.method,body:init.body?JSON.parse(init.body):undefined});try{return new Response(JSON.stringify(await handler(url,init)),{status:200})}catch(e){return new Response(JSON.stringify({error:e.message}),{status:400})}}})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const mount=async(element,nodeMock)=>{let r;await act(async()=>{r=create(element,{createNodeMock:nodeMock})});roots.push(r);return r};
 try{await fn({mount,calls,respond:fn=>{handler=fn}})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const click=async node=>act(async()=>node.props.onClick());
test('PeerTube validates origin and starts only on user action',async()=>fixture(async({mount})=>{
 const url='https://video.example/videos/embed/12345678-1234-1234-1234-123456789012';
 const link='https://video.example/w/example';
 const r=await mount(h(PeerTubePlayer,{url,link}));
 assert.match(markup(r),/Play video/);
 await click(r.root.findByType('button'));
 assert.equal(r.root.findByType('iframe').props.src,url);
 assert.equal(r.root.findByType('iframe').props.referrerPolicy,'no-referrer');
 await act(async()=>r.update(h(PeerTubePlayer,{url,link:'https://other.example/'})));
 assert.equal(r.toJSON(),null);
}));
test('auction carousel preserves share and bookmark actions and scroll position',async()=>fixture(async({mount})=>{
 const first=item('1',{image:'https://example.com/photo.jpg'}),second=item('2');
 const shares=[],moves=[];
 const rail={clientWidth:320,scrollTo:v=>moves.push(v)};
 const r=await mount(h(AuctionCarousel,{item:{...first,slides:[first,second]},onShare:v=>shares.push(v.id),renderBookmark:v=>h('span',null,'Bookmark '+v.id)}),()=>rail);
 const byLabel=label=>r.root.findAllByType('button').find(b=>b.props['aria-label']===label);
 assert.equal(byLabel('Previous').props.disabled,true);
 await click(byLabel('Next'));assert.equal(moves[0].left,320);
 const scroller=r.root.findAllByType('div').find(x=>x.props.onScroll);
 await act(async()=>scroller.props.onScroll({currentTarget:{scrollLeft:320,clientWidth:320}}));
 assert.equal(byLabel('Next').props.disabled,true);
 await click(byLabel('Previous'));assert.equal(moves.at(-1).left,0);
 await click(byLabel('Share'));assert.deepEqual(shares,['1']);assert.match(markup(r),/Bookmark 2/);
}));
test('social counters list, search and paginate profiles',async()=>fixture(async({mount,respond,calls})=>{
 const alpha={id:'a',name:'Alpha',url:'https://other.example/a',isFollowing:false};
 const beta={id:'b',name:'Beta',url:'https://other.example/b',isFollowing:true,avatar:'https://other.example/b.jpg'};
 respond(url=>url.includes('stats')?{followers:2,following:1,reads24h:7}:url.includes('offset=1')?{profiles:[beta],total:2}:{profiles:[alpha],total:2});
 const r=await mount(h(SocialCounters,{initial:{followers:0,following:0,reads24h:0},refresh:async()=>{}}));
 await click(r.root.findAllByType('button')[0]);
 assert.match(markup(r),/Alpha/);
 const more=r.root.findAllByType('button').find(b=>b.props.children==='Load more');
 await click(more);assert.match(markup(r),/Beta/);
 await act(async()=>r.root.findByType('input').props.onChange({target:{value:'beta'}}));
 assert.doesNotMatch(markup(r),/Alpha/);assert.match(markup(r),/Beta/);
 await click(r.root.findAllByType('button').find(b=>b.props['aria-label']==='Close'));
 assert.doesNotMatch(markup(r),/Beta/);
 respond(()=>{throw Error('Denied')});await click(r.root.findAllByType('button')[1]);assert.match(markup(r),/Denied/);
 assert.ok(calls.some(c=>c.url.includes('offset=1')));
}));
test('publication detail renders media, disclosures, affiliate links and API errors',async()=>fixture(async({mount,respond})=>{
 let data={item:item('1',{image:'https://example.com/file.pdf',mediaKind:'file',adv:true,adProvider:{type:'affiliate',name:'Partner',url:'https://partner.example/',bannerText:'Offer'}}),profile:{nick:'Author'},owner:'a',adHtml:'ad'};
 const counts=[];
 respond(url=>url.includes('comments')?{comments:[],total:0}:data);
 const props={page:'/social/post/a/1',profile:'https://instance.example/',onCount:(...v)=>counts.push(v),renderBookmark:v=>h('span',null,'Bookmark '+v.id)};
 const r=await mount(h(PublicationDetail,props));
 assert.match(markup(r),/Download attachment/);assert.match(markup(r),/Partner/);assert.match(markup(r),/Bookmark 1/);
 data={...data,item:item('2',{image:'https://example.com/video.mp4',mediaKind:'video',ageRating:16}),adHtml:'<p>Ad</p>'};
 await act(async()=>r.update(h(PublicationDetail,{...props,page:'/social/post/a/2'})));
 assert.equal(r.root.findByType('video').props.src,'https://example.com/video.mp4');assert.match(markup(r),/allow-scripts allow-popups/);
 respond(()=>{throw Error('Unavailable')});
 await act(async()=>r.update(h(PublicationDetail,{...props,page:'/social/post/a/3'})));
 assert.match(markup(r),/Unavailable/);assert.ok(counts.length);
}));

test('untitled detail omits the fallback heading and shows comments beneath masked stories without exposing a private comment channel',async()=>fixture(async({mount,respond,calls})=>{
 let data={item:item('1',{title:'',description:'',restricted:true,restrictedAudience:'circles',maskedStory:true,image:'https://example.com/hidden.webp'}),profile:{nick:'Author'},owner:'a',adHtml:''};
 respond(url=>url.includes('comments')?{comments:[{id:'one',text:'Public comment',createdAt:'2026-01-01T00:00:00Z',author:{name:'Reader'}}],total:1}:data);
 const props={page:'/social/post/a/1',profile:'https://instance.example/',onCount:()=>{},renderBookmark:()=>null};
 const r=await mount(h(PublicationDetail,props));
 assert.equal(r.root.findAllByType('h1').length,0);
 assert.match(markup(r),/Public comment/);assert.match(markup(r),/Comments are public/);
 assert.equal(r.root.findAllByType('textarea').length,1);
 const count=calls.filter(c=>c.url.includes('comments')).length;
 data={...data,item:item('2',{title:'Explicit title',restricted:true,restrictedAudience:'circles'})};
 await act(async()=>r.update(h(PublicationDetail,{...props,page:'/social/post/a/2'})));
 assert.match(markup(r),/Explicit title/);assert.match(markup(r),/Comments disabled/);assert.doesNotMatch(markup(r),/Public comment/);
 assert.equal(r.root.findAllByType('textarea').length,0);
 assert.equal(calls.filter(c=>c.url.includes('comments')).length,count);
}));
