import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const help=()=>readFile(new URL('../web/help.html',import.meta.url),'utf8');

test('Help is task-oriented and preserves the source tutorial',async()=>{const html=await help();for(const id of ['how','social','searches','timeline','manage-followed','publish','shortcuts','account','troubleshooting','self-host']){assert.ok(html.includes('id="'+id+'"'));assert.ok(html.includes('href="#'+id+'"'));}assert.match(html,/class="help-index"/);assert.match(html,/id="feedDemoReplay"/);assert.doesNotMatch(html,/id="storyReplay"/);assert.match(html,/id="bookmarklet"/);assert.match(html,/individual update errors/);assert.match(html,/RSS, Atom and JSON Feed/);assert.match(html,/<details><summary>/);assert.doesNotMatch(html,/Everything in a good place|The idea behind ownsfera|>Auction</);});
test('public login uses passkeys and retires legacy provider routes',async()=>{
 const server=await readFile(new URL('./server.ts',import.meta.url),'utf8');
 const login=await home();
 assert.ok(server.includes('data-passkey-signup'));
 assert.ok(server.includes('data-passkey-login'));
 assert.ok(server.includes('Retired sign-in URLs'));
 assert.ok(server.includes("redirect(res,'/');return"));
 for(const page of [login,await help(),await publicHome()]){assert.ok(!page.includes('href="/auth/google"'));assert.ok(!page.includes('href="/auth/facebook"'));assert.ok(!page.includes('href="/auth/recover"'))}
});
test('public Help and homepage auto-detect language and show local source logos',async()=>{
 const html=await help();
 const lang=await readFile(new URL('../web/i18n.js',import.meta.url),'utf8');
 assert.match(html,/src="\/i18n\.js"/);
 assert.match(lang,/navigator\.languages/);
 assert.match(lang,/ownsfera-language/);
 assert.match(lang,/sw-language-header/);
 assert.match(lang,/flags\[lang\]/);
 assert.match(html,/class="feed-source-grid"/);
 assert.doesNotMatch(html,/https:\/\/cdn\.simpleicons\.org/);
});

test('homepage quick start presents real self-hosting guides without fake live deployment',async()=>{
 const html=await publicHome();
 const start=html.indexOf('id="self-host"'),finish=html.indexOf('id="get-started"');
 assert.ok(start>0&&finish>start);
 const section=html.slice(start,finish);
 for(const provider of ['Railway','Render','Hetzner','Northflank','Coolify'])assert.ok(section.includes('<h3>'+provider+'</h3>'));
 for(const guide of ['DEPLOY_RAILWAY.md','DEPLOY_RENDER.md','DEPLOY_HETZNER.md','DEPLOY_NORTHFLANK.md','DEPLOY_COOLIFY.md'])assert.ok(section.includes(guide));
 assert.ok(section.includes('Guided setup · template pending'));
 assert.ok(section.includes('href="https://railway.com/new"'));
 assert.ok(!section.includes('href="https://railway.com/deploy/'));
 assert.ok(section.includes('github.com/jesty/ownsfera/blob/main/docs/DEPLOY_RAILWAY.md'));
 assert.ok(html.includes('href="#self-host"'));
});
test('WATCH_DATA_DIR uses the mounted volume fallback',async()=>{
 const source=await readFile(new URL('./multi-store.ts',import.meta.url),'utf8');
 const server=await readFile(new URL('./server.ts',import.meta.url),'utf8');
 const example=await readFile(new URL('../.env.example',import.meta.url),'utf8');
 assert.match(source,/process\.env\.WATCH_DATA_DIR\|\|process\.env\.RAILWAY_VOLUME_MOUNT_PATH/);
 assert.match(server,/!process\.env\.WATCH_DATA_DIR/);
 assert.match(example,/WATCH_DATA_DIR=\.\/data/);
 assert.match(example,/^WATCH_DATA_DIR=/m);
});

const home=()=>readFile(new URL('../web/home.html',import.meta.url),'utf8');
const publicHome=()=>readFile(new URL('../site/index.html',import.meta.url),'utf8');
test('homepage, login and Help use independent templates',async()=>{
 const html=await help(),landing=await publicHome(),login=await home();
 for(const id of ['manage-followed','shortcuts']){assert.ok(html.includes('id="'+id+'"'));assert.ok(!login.includes('id="'+id+'"'))}
 assert.ok(html.includes('class="help-index"'));
 assert.ok(!html.includes('id="tutorials"'));
 assert.ok(landing.includes('id="tutorials"'));
 assert.match(landing,/<span>Your interest,<\/span><span class="sw-hero-highlight">Your algorithm,<\/span><span>Your data\.<\/span>/);
 assert.ok(landing.includes('href="./help.html#desktop"'));
 assert.ok(login.includes('Access ownsfera'));
 assert.ok(!login.includes('id="tutorials"'));
 const server=await readFile(new URL('./server.ts',import.meta.url),'utf8');
 assert.ok(server.includes('helpPage(homeTemplate,null)'));
});
test('tutorial carousel synchronizes copy and animation with manual controls',async()=>{
 const html=await publicHome();
 assert.match(html,/id="tutorials"/);
 assert.match(html,/data-demo-slide="news"/);
 assert.doesNotMatch(html,/data-demo-slide="search"/);
 assert.match(html,/id="searches"/);
 assert.deepEqual([...html.matchAll(/data-demo-slide="([^"]+)"/g)].map(m=>m[1]),["news","publish"]);
 assert.match(html,/animationiteration/);
 assert.match(html,/slides.forEach\(\(slide,i\)=>\{slide.hidden=i!==active\}\)/);
 assert.doesNotMatch(html,/id="demo(?:Pause|Previous|Next)"/);
 assert.match(html,/data-demo-select="1"/);
 assert.doesNotMatch(html,/data-demo-select="2"/);
 assert.match(html,/prefers-reduced-motion/);
 assert.match(html,/data-demo-slide="publish" id="publish" hidden/);
 assert.match(html,/publishReplay/);
 assert.ok(html.indexOf("And you can publish, too")>html.indexOf('id="tutorials"'));
});

test('tutorial animations pause and resume on stage activation without restarting',async()=>{
 const html=await publicHome();
 assert.match(html,/function togglePlayback\(index\)/);
 assert.match(html,/animation-play-state:paused!important/);
 assert.match(html,/feedbackTimer=setTimeout\(\(\)=>el.classList.remove\('visible'\),1000\)/);
 assert.match(html,/index===active&&visible&&!document.hidden&&!paused&&!reduced.matches/);
 assert.match(html,/stage.addEventListener\('keydown'/);
});

test('mobile install invitation is shared without prompting installed apps',async()=>{const script=await readFile(new URL('../web/install-app.js',import.meta.url),'utf8');for(const file of ['social.html']){const html=await readFile(new URL('../web/'+file,import.meta.url),'utf8');assert.match(html,/src="\/install-app.js"/);}assert.ok(!(await home()).includes('src="/install-app.js"'));assert.match(script,/beforeinstallprompt/);assert.match(script,/appinstalled/);assert.match(script,/display-mode: standalone/);assert.match(script,/navigator.standalone===true/);assert.match(script,/7\*86400000/);});

test('Help omits direct follow and legacy recovery action links',async()=>{const html=await help();for(const link of ['/social/follow','/auth/recover','/auth/google','/auth/facebook'])assert.ok(!html.includes('href="'+link+'"'));});
test('marketplace integration is no longer advertised in public or instance Help',async()=>{
 for(const html of [await publicHome(),await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){
  assert.doesNotMatch(html,/aria-label="Vinted logo"/);
  assert.doesNotMatch(html,/Open Vinted, search for what you want/);
  assert.doesNotMatch(html,/id="storyReplay"|Your saved search is still being watched|Follow a new feed or search/);
  assert.match(html,/Existing saved searches and cached results are retained/);
  assert.match(html,/aria-label="YouTube logo"/);
  assert.match(html,/aria-label="PeerTube logo"/);
 }
 for(const html of [await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')])assert.match(html,/Existing saved searches and cached results are retained/);
});
test('public pages and Hetzner setup use the canonical repository and contribution links',async()=>{
 for(const path of ['../site/index.html','../site/help.html','../web/help.html','../web/home.html','../deploy/hetzner/cloud-init.yaml']){const html=await readFile(new URL(path,import.meta.url),'utf8');assert.doesNotMatch(html,new RegExp('jesty(?:/|%2F|[.]github[.]io/)VintedWatch','i'))}
 const landing=await readFile(new URL('../site/index.html',import.meta.url),'utf8');assert.ok(landing.includes('id="contribute"'));assert.ok(landing.includes('href="https://github.com/jesty/ownsfera"'));assert.ok(landing.includes('href="https://github.com/jesty/ownsfera/issues"'));
 const login=await home();assert.ok(login.includes('href="https://ownsfera.com/"'));
});

test('homepage and Help document experimental federated messaging and family limits',async()=>{const landing=await publicHome();assert.match(landing,/id="messaging"/);assert.match(landing,/href="\.\/help\.html#messaging"/);for(const html of [await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){assert.match(html,/href="#messaging"/);assert.match(html,/id="messaging"/);assert.match(html,/Send in chat/);assert.match(html,/Minors can message only members of their own family on the same server/);assert.match(html,/not end-to-end encrypted/);assert.match(html,/SERVICE_ROLE=messaging/);assert.doesNotMatch(html,/Tap the arrows to move one story/);}});

test('Help explains cross-server authentication, credential isolation and rotation',async()=>{for(const html of [await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){assert.match(html,/id="federation"/);assert.match(html,/href="#federation"/);assert.match(html,/session cookie are never sent/);assert.match(html,/private messages always require both signatures/);assert.match(html,/rotate all profile keys/);assert.match(html,/not a federated follow request/);}});

test('homepage keeps messaging within the feature grid and removes the three-step section',async()=>{const html=await publicHome();const features=html.match(/<section class="section" id="features">[\s\S]*?<\/section>/)?.[0]||'';assert.match(features,/<article class="step" id="messaging"/);assert.doesNotMatch(html,/<section[^>]*id="messaging"/);assert.doesNotMatch(html,/<section[^>]*id="how"/);assert.match(html,/main > section:nth-of-type\(odd\)\{background:#fff/);assert.match(html,/main > section:nth-of-type\(even\)\{background:#f5efff/);});

test('homepage hero uses original logo, responsive phone and minimal masthead',async()=>{const html=await publicHome();assert.match(html,/class="sw-hero-brand"[^>]*><img src="\.\/icon\.svg"/);assert.match(html,/class="sw-hero-highlight">Your algorithm,/);assert.match(html,/class="sw-hero-poster" src="\.\/hero-screen\.webp"/);assert.match(html,/class="sw-hero-video" muted loop playsinline/);assert.match(html,/<source src="\.\/ownsfera_hero_web\.mp4" type="video\/mp4">/);assert.match(html,/<source src="\.\/ownsfera_english\.mp4" type="video\/mp4">/);assert.match(html,/href="\.\/ownsfera_english\.mp4"/);assert.doesNotMatch(html,/<a class="sw-github-link"/);assert.match(html,/sw-minimal-top/);assert.match(html,/\.top \.nav a:not\(\.button\)\{display:inline-flex/);});

test('homepage claim and social timeline description',async()=>{const html=await publicHome();const hero=html.match(/<section class="section" id="welcome"[\s\S]*?<\/section>/)?.[0]||'';assert.doesNotMatch(hero,/Everything in a good place\./);assert.ok(hero.includes("Stop chasing updates.<br>Follow what matters, without distractions.<br>Own your digital life."));});

test('benefit-led preview preserves feature and tutorial sections',async()=>{const html=await publicHome();assert.ok(html.indexOf('id="welcome"')<html.indexOf('id="benefits"'));assert.ok(html.indexOf('id="benefits"')<html.indexOf('id="tutorials"'));assert.ok(html.includes('More than a reader'));assert.ok(html.includes('Make it yours, share it with others.'));for(const heading of ['Stop checking. Start living.','News, not otters.','Freedom by design.','Your content. Your rules.'])assert.ok(html.includes(heading));});

test('standalone login and help pages initialize the theme in the head',async()=>{
 for(const path of ['../web/home.html','../web/help.html','../site/index.html','../site/help.html']){
  const html=await readFile(new URL(path,import.meta.url),'utf8');
  assert.match(html,/localStorage.getItem\('ownsfera-theme'\)/);
  assert.match(html,/prefers-color-scheme: dark/);
  assert.match(html,/data-ownsfera-theme="dark"/);
  assert.ok(html.indexOf('dataset.ownsferaTheme')<html.indexOf('</head>'));
 }
});

test('Northflank guided deployment is linked consistently and documents persistence',async()=>{
 for(const page of [await publicHome(),await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){
  assert.ok(page.includes('href="https://app.northflank.com/"'));
  assert.ok(page.includes('github.com/jesty/ownsfera/blob/main/docs/DEPLOY_NORTHFLANK.md'));
  assert.ok(page.includes('Guided setup · persistent volume required'));
 }
 const guide=await readFile(new URL('../docs/DEPLOY_NORTHFLANK.md',import.meta.url),'utf8');
 for(const setting of ['Combined service','/Dockerfile','8080','WATCH_DATA_DIR','/data','PUBLIC_URL','SESSION_SECRET','SETUP_TOKEN','one replica','same volume and hostname'])assert.ok(guide.includes(setting),setting);
 for(const path of ['../README.md','../docs/DEPLOY_PROVIDERS.md'])assert.ok((await readFile(new URL(path,import.meta.url),'utf8')).includes('DEPLOY_NORTHFLANK.md'));
});

test('Coolify guided deployment uses the existing Compose service and volume',async()=>{
 for(const page of [await publicHome(),await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){
  assert.ok(page.includes('href="https://coolify.io/docs/"'));
  assert.ok(page.includes('github.com/jesty/ownsfera/blob/main/docs/DEPLOY_COOLIFY.md'));
 }
 const guide=await readFile(new URL('../docs/DEPLOY_COOLIFY.md',import.meta.url),'utf8');
 const compose=await readFile(new URL('../compose.yaml',import.meta.url),'utf8');
 for(const setting of ['ownsfera','/compose.yaml','8080','/data','PUBLIC_URL','SESSION_SECRET','SETUP_TOKEN','same volume and hostname'])assert.ok(guide.includes(setting),setting);
 assert.ok(compose.includes('ownsfera-data:/data'));assert.doesNotMatch(compose,/CHROMIUM_SANDBOX/);
 assert.ok(compose.includes('127.0.0.1:8080:8080'));
});


test('login icons distinguish passkey, access key and device while preserving localized accessible labels',async()=>{
 const html=await home(),server=await readFile(new URL('./server.ts',import.meta.url),'utf8'),lang=await readFile(new URL('../web/i18n.js',import.meta.url),'utf8');
 assert.match(html,/\[data-passkey-login\],\[data-passkey-signup\]/);
 assert.match(html,/--login-icon:url\("data:image\/webp;base64,/);
 assert.match(html,/a\[href="\/access-key"\],a\[href="\/access-key\?mode=signup"\]\)\{--login-icon:url\("data:image\/svg\+xml,/);
 assert.match(html,/a\[href="\/devices\/add"\]\{--login-icon:url\("data:image\/svg\+xml,/);
 const accessIcon=decodeURIComponent(html.match(/a\[href="\/access-key"\],a\[href="\/access-key\?mode=signup"\]\)\{--login-icon:url\("data:image\/svg\+xml,([^"]+)"/)![1]);
 assert.match(accessIcon,/translate\(-1 -2\) rotate\(-36 22 16\)/);
 assert.match(accessIcon,/<mask id="access-key-raised"/);
 assert.match(accessIcon,/mask="url\(#access-key-raised\)"/);
 assert.match(accessIcon,/M9 20v6.*M16 20v6.*M23 20v6/);
 assert.match(html,/background-color:currentColor/);
 assert.match(server,/data-passkey-login>Sign in with a passkey<\/button>/);
 assert.match(server,/data-passkey-signup>Create account with a passkey<\/button>/);
 assert.match(server,/href="\/devices\/add">Add this device<\/a>/);
 for(const label of ['Sign in with a passkey','Create account with a passkey','Sign in with access key','Create account with access key','Add this device'])assert.ok(lang.includes('["'+label+'",'));
});

test('Help no longer exposes retired searches as active UI controls',async()=>{for(const html of [await help(),await readFile(new URL('../site/help.html',import.meta.url),'utf8')]){assert.match(html,/Follow at least one source to see new updates/);assert.doesNotMatch(html,/The RSS icon at the top|demo-filter-pair|RSS filter is enabled/);assert.match(html,/no longer appear in the feed, stories or Followed/);assert.doesNotMatch(html,/The two icons at the top|You can rename or remove saved searches|Check both filters/);}});
