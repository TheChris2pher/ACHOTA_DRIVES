// Builds an upload-ready copy of the game for a web portal (CrazyGames, Poki…).
// Usage:  node tools/build-portal.mjs crazygames      ->  dist/crazygames/ and dist/achota-drives-crazygames.zip
//         node tools/build-portal.mjs gamedistribution GD_GAME_ID
//         node tools/build-portal.mjs all                (every portal; GameDistribution only if GD_GAME_ID is given)
// Portal builds are single-player (AI races, career, free roam, time trial): portals host static files only,
// so the online server features (accounts, quick match, leaderboards) are hidden there. Progress and XP are saved in the browser.
import fs from 'fs';import path from 'path';import {execSync} from 'child_process';import {fileURLToPath} from 'url';

const PORTALS=['crazygames','crazygames-full','poki','playgama','gamedistribution','itch'];
// 'crazygames' = Basic Launch build (SDK events, no ads, as CrazyGames requires); 'crazygames-full' = with ads, for Full Launch
const arg=(process.argv[2]||'crazygames').toLowerCase(),gdId=process.argv[3]||process.env.GD_GAME_ID||'';
if(arg==='all'){for(const p of PORTALS)if(p!=='gamedistribution'||gdId)execSync(`node "${fileURLToPath(import.meta.url)}" ${p} ${gdId}`,{stdio:'inherit'});process.exit(0)}
const target=arg,portal=arg.replace('-full','');
if(!PORTALS.includes(target)){console.error('Portal must be one of: '+PORTALS.join(', '));process.exit(1)}
if(portal==='gamedistribution'&&!gdId){console.error('GameDistribution needs the game id: node tools/build-portal.mjs gamedistribution YOUR_GD_GAME_ID');process.exit(1)}
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.join(root,'dist',target);
const CLIENT=fs.readdirSync(root).filter(f=>/\.(js|css)$/.test(f)&&!['server.js','db.js'].includes(f));

fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,'lib'),{recursive:true});
for(const f of CLIENT)fs.copyFileSync(path.join(root,f),path.join(out,f));
fs.copyFileSync(path.join(root,'lib/three.module.js'),path.join(out,'lib/three.module.js'));
// 3D models: kept in models/<kind>/ ; CrazyGames wants loose top-level files, so there they become <kind>_<name>.glb (see assets.js modelURL)
// Playgama: the zip must stay self-contained and small, so it takes the compact copies in models-lite/ (same models,
// 256-512 px textures and repacked geometry; made with tools/lite-models.mjs + gltfpack)
const MODELS=portal==='playgama'&&fs.existsSync(path.join(root,'models-lite'))?'models-lite':'models';
for(const kind of fs.readdirSync(path.join(root,MODELS)))for(const f of fs.readdirSync(path.join(root,MODELS,kind)).filter(f=>f.endsWith('.glb'))){
  if(target==='crazygames')fs.copyFileSync(path.join(root,MODELS,kind,f),path.join(out,kind+'_'+f));
  else{fs.mkdirSync(path.join(out,'models',kind),{recursive:true});fs.copyFileSync(path.join(root,MODELS,kind,f),path.join(out,'models',kind,f))}}

let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
// no game server on a portal: drop the socket.io script (it would 404) and tell the game which portal it is on
html=html.replace(/<script src="\/socket\.io\/socket\.io\.js"><\/script>\n?/,'');
// Playgama only allows its own servers: online races there go through Playgama Bridge Multiplayer (pgnet.js), no server of ours.
// PLAYGAMA_SERVER=https://... builds the older variant that connects to our game server instead.
const SERVER=portal==='playgama'?(process.env.PLAYGAMA_SERVER||''):'';const REMOTE=[];
const cfg=`window.ACHOTA_PORTAL=${JSON.stringify(portal)}`+(SERVER?`;window.ACHOTA_SERVER=${JSON.stringify(SERVER)};window.ACHOTA_REMOTE_MODELS=${JSON.stringify(REMOTE)};(function(){var s=document.createElement('script');s.src=window.ACHOTA_SERVER+'/socket.io/socket.io.js';s.async=true;s.onload=function(){dispatchEvent(new Event('achota-net'))};document.head.appendChild(s)})()`:'')+(target==='crazygames'?';window.ACHOTA_NOADS=true;window.ACHOTA_FLAT=true':'')+(portal==='gamedistribution'?`;window.ACHOTA_GD_ID=${JSON.stringify(gdId)}`:'');
if(portal==='crazygames')   // start the SDK first: its Data module (saved progress) must be ready before the game reads its saves
  html=html.replace('<script type="module" src="main.js"></script>',`<script>${cfg}</script>\n<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n<script type="module">window.ACHOTA_SDK_READY=(async()=>{try{await window.CrazyGames.SDK.init()}catch(e){console.warn('[ads] SDK init failed',e)}})();await window.ACHOTA_SDK_READY;import('./main.js')</script>`);
else html=html.replace('<script type="module" src="main.js"></script>',`<script>${cfg}</script>\n<script type="module" src="main.js"></script>`);
if(/src="\//.test(html)||/href="\//.test(html))throw new Error('Absolute path left in index.html — portals need relative paths');
if(portal==='crazygames'){   // CrazyGames takes loose files (no zip), so keep every file at the top level
  fs.renameSync(path.join(out,'lib/three.module.js'),path.join(out,'three.module.js'));fs.rmdirSync(path.join(out,'lib'));
  html=html.replace('"./lib/three.module.js"','"./three.module.js"')}
fs.writeFileSync(path.join(out,'index.html'),html);
// Smaller download: minify the scripts when esbuild is installed (npm i --no-save esbuild). Each file stays its own ES module.
try{const {transformSync}=await import('esbuild');
  for(const f of fs.readdirSync(out,{recursive:true}).filter(f=>f.endsWith('.js'))){const p=path.join(out,f);
    fs.writeFileSync(p,transformSync(fs.readFileSync(p,'utf8'),{minify:true,format:'esm',target:'es2020',legalComments:'inline'}).code)}
  console.log('Scripts minified')}catch(e){if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;console.log('esbuild not installed: scripts left as they are')}
// Bridge reads this file next to index.html. saas.publicToken (the game id shown in the Playgama dashboard) switches on Bridge Multiplayer.
if(portal==='playgama')fs.writeFileSync(path.join(out,'playgama-bridge-config.json'),JSON.stringify({saas:{publicToken:process.env.PLAYGAMA_TOKEN||'cmxqff3bk0ttrin0hcxxvxzbt'}},null,2));

const zip=path.join(root,'dist',`achota-drives-${target}.zip`);fs.rmSync(zip,{force:true});
execSync(`cd "${out}" && zip -9 -qr "${zip}" .`);
const size=f=>fs.statSync(f).size,total=fs.readdirSync(out,{recursive:true}).map(f=>path.join(out,f)).filter(f=>fs.statSync(f).isFile()).reduce((a,f)=>a+size(f),0);
console.log(`Built ${path.relative(root,out)}  (${(total/1e6).toFixed(2)} MB, ${fs.readdirSync(out,{recursive:true}).length} entries)\nZip: ${path.relative(root,zip)} (${(size(zip)/1e6).toFixed(2)} MB)`);
