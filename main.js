import * as THREE from 'three';
import {MAPS,buildTrack} from './maps.js';
import {gridPos,trafficAt,scProject,nearestIdx} from './trackdata.js';
import {Controls,DEFAULT_KEYS,KEY_NAMES} from './controls.js';
import {CARS,carCfg} from './cars.js';
import {CHARS,COMBAT,MODES,COMBAT_MODES,ARENA,SURVIVAL,TEAM_PTS,HELMETS,CAREER,tierOf,levelOf} from './characters.js';
import {makeCar,drawPortrait,loadCarModels,TRAFFIC_GLB} from './carmodel.js';
import {audio} from './audio.js';
import {net,online,connect,api,pgMode} from './multiplayer.js';
import {pgSupported} from './pgnet.js';
import {ads} from './ads.js';
import {Post,qOf,VOL} from './fx.js';
import {WIND} from './pbr.js';

const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ANG=a=>Math.atan2(Math.sin(a),Math.cos(a));
const IDLE={thr:0,brake:.5,steer:0,nitro:false,drift:false,hold:true};   // hold = brake only, never reverse

// ================= Saved preferences + account =================
// Saves go to the CrazyGames Data module when the game runs on CrazyGames (synced with the player's account), else localStorage.
const store=(()=>{try{const s=window.CrazyGames?.SDK;if(s?.environment==='crazygames'&&s.data){s.data.getItem('ad_probe');return s.data}}catch{}return localStorage})();
const LS={get(k,d){try{const v=store.getItem('ad_'+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{store.setItem('ad_'+k,JSON.stringify(v))}catch{}}};
const prefs=Object.assign({car:'comet',char:'blaze',paint:null,rim:0xdddddd,wing:false,map:'sunset',wx:'map',tod:'map',mode:'classic',bots:3,diff:'normal',gfx:'high',vol:.6,mus:.35,cam:'chase',name:'',helmet:'std',keys:{},traffic:'on',assist:'auto',autogas:'auto'},LS.get('prefs',{}));
// Settings and garage choices are saved on this device, and also on the account when logged in (sent 1.5 s after the last change)
let prefsTimer=null;
const save=()=>{LS.set('prefs',prefs);if(typeof token!=='undefined'&&token){clearTimeout(prefsTimer);prefsTimer=setTimeout(()=>{prefsTimer=null;pushPrefs()},1500)}};
function pushPrefs(){if(!token)return;const {name,...p}=prefs;api('prefs',{method:'POST',token,body:{prefs:p}})}
addEventListener('pagehide',()=>{if(!prefsTimer||!token)return;clearTimeout(prefsTimer);prefsTimer=null;const {name,...p}=prefs;   // closing the tab: send pending changes now
  try{fetch('/api/prefs',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({prefs:p})})}catch{}});
let token=LS.get('token',null),profile=null,netName=null;
// On web portals (CrazyGames, Poki…) there is no game server, so guests earn XP locally instead.
// A portal build that is connected to our server (window.ACHOTA_SERVER) plays exactly like our own site: accounts, online races, leaderboards.
const PORTAL=!!window.ACHOTA_PORTAL&&!window.ACHOTA_SERVER;if(PORTAL)document.body.classList.add('portal');if(window.ACHOTA_PORTAL)document.body.classList.add('onportal');
addEventListener('achota-net',()=>{ensureNet();refreshProfile()});   // the server's socket.io script arrived (portal builds load it in the background)
const level=()=>profile?profile.level:PORTAL?levelOf(LS.get('oxp',0)):1;
const earnTip=()=>profile?'':PORTAL?' Finish races to earn XP.':' Log in to earn XP.';
let trial=null;   // {kind:'car'|'char'|'helmet',id} unlocked for ONE race by watching a rewarded ad
const myName=()=>profile?.name||netName||prefs.name||'YOU';
const carOk=id=>CARS[id]&&CARS[id].lvl<=level(),charOk=id=>CHARS[id]&&CHARS[id].lvl<=level();
const helmOk=id=>HELMETS[id]&&HELMETS[id].lvl<=level();
const myLoadout=()=>({car:trial?.kind==='car'?trial.id:carOk(prefs.car)?prefs.car:'comet',char:trial?.kind==='char'?trial.id:charOk(prefs.char)?prefs.char:'blaze',
  helmet:trial?.kind==='helmet'?trial.id:helmOk(prefs.helmet)?prefs.helmet:'std',paint:prefs.paint,rim:prefs.rim,wing:prefs.wing});
const combatOn=()=>COMBAT_MODES.includes(sess?.mode),TEAMC=['#ff4a3a','#3a9bff'];

// ================= Renderer =================
// Anti-aliasing happens in the HDR render target (MSAA), so the canvas itself does not need it.
const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:false,powerPreference:'high-performance'});
renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(62,1,.5,6000);cam.layers.enable(1);   // layer 1 = seen by the camera but not in reflections
const post=new Post(renderer),dbs=new THREE.Vector2();   // bloom, sun shafts, colour grading, planar reflections
const resize=()=>{renderer.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();renderer.getDrawingBufferSize(dbs);post.setSize(dbs.x,dbs.y)};
function setQuality(q){const qp=qOf(q);renderer.shadowMap.enabled=qp.shadows;renderer.setPixelRatio(Math.min(devicePixelRatio,qp.pr));post.q=qp;
  scene.traverse(o=>{if(o.material)[].concat(o.material).forEach(m=>m.needsUpdate=true)});resize()}
addEventListener('resize',resize);
const ctl=new Controls(prefs.keys);
const dispose=m=>{m.geometry?.dispose();[].concat(m.material||[]).forEach(x=>{x.map?.dispose();x.dispose()})};
const drop=o=>{if(!o)return;scene.remove(o);o.traverse(dispose)};
const fmt=t=>t==null?'—':`${Math.floor(t/60)}:${(t%60).toFixed(2).padStart(5,'0')}`;
const ord=n=>n+(['th','st','nd','rd'][(n%100>10&&n%100<14)?0:n%10]||'th');
let tt;function toast(s,ms=1800,col='#7dffb2'){const e=$('toast');e.textContent=s;e.style.color=col;e.style.opacity=1;clearTimeout(tt);tt=setTimeout(()=>e.style.opacity=0,ms)}
function flash(col){const f=$('flash');f.style.background=col;f.style.opacity=.4;setTimeout(()=>f.style.opacity=0,140)}
let nt;function news(html){const n=$('news');n.innerHTML=html;n.classList.add('on');clearTimeout(nt);nt=setTimeout(()=>n.classList.remove('on'),6000)}

// ================= Weather + time of day =================
// grip = traction lost, vis = how far you can see (1 = clear), dark = less sunlight, p = particles, n = particle/sound amount
const WX={clear:{name:'Sunny',grip:0,vis:1,dark:0},cloudy:{name:'Cloudy',grip:0,vis:.75,dark:.35},
  rain:{name:'Rain',grip:.22,vis:.55,dark:.4,p:'rain',n:.55,wet:.8},heavy:{name:'Heavy rain',grip:.35,vis:.35,dark:.55,p:'rain',n:1,wet:1},
  fog:{name:'Fog',grip:.05,vis:.14,dark:.25,wet:.2},snow:{name:'Snow',grip:.4,vis:.42,dark:.15,p:'snow',n:.8,wet:.3,fogc:0xe8eef5},
  sand:{name:'Sandstorm',grip:.15,vis:.18,dark:.3,p:'sand',n:1,fogc:0xc8965a}};
const TOD={map:'Map default',morning:'Morning',day:'Afternoon',sunset:'Sunset',night:'Night'};
// Time-of-day presets: sun elevation/azimuth (degrees) drive the physical sky; the rest tints lights and fog.
const PRE={morning:{elev:12,az:110,turb:4,ray:1.6,fog:0xc9d4dc,sunc:0xffe2c0,si:2.2,hemi:.85,exp:.95,sky:0xd6e4f2,cloud:0xfff0e0},
  day:{elev:52,az:160,turb:2.5,ray:1.2,fog:0xb7c9da,sunc:0xfff4e6,si:2.8,hemi:1,exp:.9,sky:0xcfe2ff,cloud:0xffffff},
  sunset:{elev:3,az:250,turb:8,ray:2.6,fog:0xd49a78,sunc:0xff9a58,si:2,hemi:.7,exp:1,sky:0xffc8a0,cloud:0xffb48a},
  night:{elev:-8,az:250,turb:1,ray:.4,fog:0x0b0f1c,sunc:0x8aa0ff,si:.35,hemi:.22,exp:1.15,sky:0x31406a,cloud:0x404a66}};
document.querySelectorAll('.wxsel').forEach(s=>{s.add(new Option('Map default','map'));Object.entries(WX).forEach(([k,w])=>s.add(new Option(w.name,k)));s.add(new Option('Auto (changes)','auto'))});
document.querySelectorAll('.todsel').forEach(s=>Object.entries(TOD).forEach(([k,v])=>s.add(new Option(v,k))));

let track,P,T,R,N,seg,curMap=null,envT,envKey='day',wxSel='map',wxCur='clear',wxTimer=1e9,parts,rainL,partType=null;
const wp={grip:0,vis:1,dark:0,n:0,wet:0},fogBase=new THREE.Color(),fogTmp=new THREE.Color();
function setEnv(wx,tod){
  const th=MAPS[curMap].th,e=track.env,key=tod==='map'||!PRE[tod]?th.tod||'day':tod;envT={...PRE[key]};
  e.setSky(envT);fogBase.set(envT.fog);if(th.wx==='sand'&&key!=='night')fogBase.lerp(new THREE.Color(0xd9b07a),.5);renderer.toneMappingExposure=envT.exp;
  envKey=key;post.exposure=envT.exp;post.sunCol.set(envT.sunc);envT.vol=envT.elev<0?1:envT.elev<8?.35:0;   // volumetric lamp cones: night, dimmer at dusk
  wxSel=wx;wxCur=wx==='map'||wx==='auto'||!WX[wx]?th.wx||'clear':wx;wxTimer=wx==='auto'?25+Math.random()*30:1e9;
  Object.assign(wp,{grip:WX[wxCur].grip,vis:WX[wxCur].vis,dark:WX[wxCur].dark,n:WX[wxCur].n||0,wet:WX[wxCur].wet||0});
  post.setLook(key,curMap,wxCur);racers.forEach(headlights);
}
function makeParticles(){const a=new Float32Array(9000);for(let i=0;i<a.length;i+=3){a[i]=(Math.random()-.5)*70;a[i+1]=Math.random()*40;a[i+2]=(Math.random()-.5)*70}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(a,3));
  {const r=new Float32Array(1800*6);for(let i=0;i<r.length;i+=6){const x=(Math.random()-.5)*70,y=Math.random()*40,z=(Math.random()-.5)*70;r.set([x,y,z,x+.05,y+1.1,z],i)}   // rain = falling streaks
    const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.BufferAttribute(r,3));rainL=new THREE.LineSegments(rg,new THREE.LineBasicMaterial({color:0xbfd4ee,transparent:true,opacity:.45,depthWrite:false}));rainL.frustumCulled=false;rainL.visible=false;rainL.layers.set(1);scene.add(rainL)}
  parts=new THREE.Points(g,new THREE.PointsMaterial({color:0xcfe3ff,size:.3,map:softTex(),transparent:true,opacity:.85,depthWrite:false}));parts.frustumCulled=false;parts.layers.set(1);scene.add(parts);partType=null}
const PT={rain:{c:0xcfe3ff,s:.3,fall:45,wind:0},snow:{c:0xffffff,s:.5,fall:5,wind:2},sand:{c:0xd9a066,s:.4,fall:1.5,wind:28}};
function updateWeather(dt){
  wxTimer-=dt;if(wxTimer<=0){const opts=['clear','cloudy','rain','heavy','fog',MAPS[curMap].th.wx||'clear'];wxCur=opts[Math.random()*opts.length|0];wxTimer=40+Math.random()*50;post.setLook(envKey,curMap,wxCur);if(state==='racing')toast('WEATHER: '+WX[wxCur].name.toUpperCase(),1500,'#9fd8ff')}
  const w=WX[wxCur],k=Math.min(1,dt*.35);for(const key of['grip','vis','dark'])wp[key]+=(w[key]-wp[key])*k;wp.n+=((w.n||0)-wp.n)*k;wp.wet+=((w.wet||0)-wp.wet)*k*.5;
  const storm=meR&&meR.char==='storm'&&meR.s.ab.t>0,vis=storm?Math.max(wp.vis,.7):wp.vis,e=track.env;
  e.fog.far=Math.max(60,2600*vis**1.3);e.fog.near=Math.min(200,e.fog.far*.15);
  fogTmp.set(w.fogc||0x9aa0a8);e.fog.color.copy(fogBase).lerp(fogTmp,(1-wp.vis)*(envT.hemi>.5?.6:.12));
  e.sun.intensity=envT.si*(1-wp.dark);e.hemi.intensity=envT.hemi*(1-wp.dark*.45);
  post.mirror.u.uWet.value=wp.wet;post.mirror.need=wp.wet>.03||track.sea;   // wet road puddles + reflections (sea always reflects)
  VOL.uInt.value=envT.vol*(1+(1-wp.vis)*1.3);e.vol.forEach(m=>m.visible=VOL.uInt.value>.01);WIND.uWind.value=.7+wp.n*.9+(wxCur==='sand'?1:0);
  if(w.p&&w.p!==partType){partType=w.p;parts.material.color.set(PT[w.p].c);parts.material.size=PT[w.p].s}
  parts.visible=!!partType&&partType!=='rain'&&wp.n>.02;rainL.visible=partType==='rain'&&wp.n>.02;audio.weather(partType?wp.n:0,partType);
  if(rainL.visible){const a=rainL.geometry.attributes.position,v=a.array,f=45*dt;rainL.position.set(cam.position.x,cam.position.y-8,cam.position.z);
    for(let i=0;i<v.length;i+=6){v[i+1]-=f;v[i+4]-=f;if(v[i+1]<0){v[i+1]+=40;v[i+4]+=40}}a.needsUpdate=true;rainL.geometry.setDrawRange(0,Math.floor(1800*wp.n)*2)}
  if(parts.visible){const p=PT[partType],a=parts.geometry.attributes.position,v=a.array;parts.position.set(cam.position.x,cam.position.y-8,cam.position.z);
    for(let i=0;i<v.length;i+=3){v[i+1]-=p.fall*dt;v[i]+=p.wind*dt+(partType==='snow'?Math.sin(v[i+1]+i)*dt:0);if(v[i+1]<0)v[i+1]+=40;if(v[i]>35)v[i]-=70}
    a.needsUpdate=true;parts.geometry.setDrawRange(0,Math.floor(3000*wp.n))}
}

// ================= Effects (rings + smoke/spray puffs) =================
let rings=[],puffs=[];
const softTex=(()=>{let t;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#fff');g.addColorStop(1,'#fff0');x.fillStyle=g;x.fillRect(0,0,64,64);t=new THREE.CanvasTexture(c);return t}})();
function makeFx(){rings=[];puffs=[];
  for(let i=0;i<10;i++){const m=new THREE.Mesh(new THREE.RingGeometry(.85,1,48),new THREE.MeshBasicMaterial({transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));m.rotation.x=-Math.PI/2;m.visible=false;scene.add(m);rings.push({m,t:1,life:1,size:1})}
  for(let i=0;i<80;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:softTex(),transparent:true,opacity:0,depthWrite:false}));s.visible=false;scene.add(s);puffs.push({s,t:1,life:1,v:new THREE.Vector3(),size:1,op:.5})}}
function ring(x,y,z,col,size,life=.6){const r=rings.reduce((a,b)=>b.t/b.life>a.t/a.life?b:a);r.m.material.color.set(col).multiplyScalar(2.5);r.m.position.set(x,y+.4,z);Object.assign(r,{t:0,life,size});r.m.visible=true}
function puff(x,y,z,col,vx,vy,vz,life=.8,size=1.6,op=.45){const p=puffs.reduce((a,b)=>b.t/b.life>a.t/a.life?b:a);p.s.material.color.set(col);p.s.position.set(x,y,z);p.v.set(vx,vy,vz);Object.assign(p,{t:0,life,size,op});p.s.visible=true}
function updateFx(dt){
  for(const r of rings){if(r.t>=r.life){r.m.visible=false;continue}r.t+=dt;const f=r.t/r.life;r.m.scale.setScalar(1+f*r.size);r.m.material.opacity=(1-f)*.8}
  for(const p of puffs){if(p.t>=p.life){p.s.visible=false;continue}p.t+=dt;const f=p.t/p.life;p.s.position.addScaledVector(p.v,dt);p.s.scale.setScalar(p.size*(1+f*2.5));p.s.material.opacity=(1-f)*p.op}
}
const FXC={emp:0x22d3ee,shk:0xff6a00,shd:0x66ccff,rep:0x4ade80,volt:0x22d3ee,blaze:0xff6a00,titan:0xeab308,shadow:0x8b5cf6,phantom:0xe5e7eb,storm:0x60a5fa,blocked:0xffffff};
const FXS={emp:20,shk:18,volt:35,shd:4,rep:4,blocked:3};
function fxAt(r,k){const p=r.mesh.position;ring(p.x,p.y,p.z,FXC[k]??0xffffff,FXS[k]??6,k==='volt'||k==='shk'?.7:.5)}

// ================= Track + racers =================
let racers=[],meR=null,S=null,traffic=[],trafficM=[],elimN=0;
const BOTN=['RAVEN','KITE','NOVA','JINX','ROOK','ECHO','VEGA','ONYX'];
function loadMap(id){
  clearRacers();track?.real?.dispose();scene.traverse(m=>{if(m!==scene)dispose(m)});scene.clear();
  curMap=id;track=buildTrack(scene,MAPS[id],renderer,prefs.gfx,post.mirror);({P,T,R,N,seg}=track);post.sunDir=track.env.sunDir;makeParticles();makeFx();mini();
}
function newState(slot){const g=gridPos(track,slot);
  return{x:g.x,z:g.z,h:g.h,y:P[g.i].y,vx:0,vz:0,nit:100,total:g.total,last:g.i,nextCp:0,time:0,steer:0,hit:0,drift:false,boost:false,
    hp:100,ab:{t:0,cd:0},cd:{emp:0,shk:0,shd:0,rep:0},shield:0,cloak:0,slow:0,emp:0,ax:0,lat:0,stuck:0,dp:0,inSc:false,scY:0}}
function makeRacer(o){
  const car=CARS[o.car]?o.car:'comet',ch=CHARS[o.char]?o.char:'blaze',cf=CARS[car];
  const team=o.team??((o.slot||0)%2),hcol=HELMETS[o.helmet]?.col||CHARS[ch].col;
  const r={...o,car,char:ch,team,cfg:carCfg(cf),fin:null,pt:0,hits:0,kos:0,score:0,dp:0,out:false,lastInp:IDLE,mesh:makeCar(cf,{paint:o.paint,rim:o.rim,wing:o.wing,lamp:!!o.me,name:o.me?null:o.name,helmet:hcol,tagCol:sess?.mode==='team'?TEAMC[team]:null})};
  headlights(r);r.s=newState(o.slot||0);r.mesh.position.set(r.s.x,r.s.y,r.s.z);r.mesh.rotation.y=r.s.h;scene.add(r.mesh);
  if(o.remote)r.t={x:r.s.x,z:r.s.z,h:r.s.h,tot:r.s.total,f:0};
  return r;
}
function clearRacers(){racers.forEach(r=>drop(r.mesh));racers=[];meR=null;S=null;trafficM.forEach(drop);trafficM=[];traffic=[]}
function addMe(p){meR=makeRacer({...myLoadout(),...p,name:p.name||myName(),me:true});racers.push(meR);S=meR.s;
  const c=CARS[meR.car];audio.pitch=c.pitch;audio.wave(c.wave);lampOn()}
function addBots(n,from){
  const cars=Object.keys(CARS),chars=Object.keys(CHARS),base={easy:.8,normal:.88,hard:.95}[sess?.career?.diff||prefs.diff]||.88,names=[...BOTN].sort(()=>Math.random()-.5);
  for(let i=0;i<n;i++){const r=makeRacer({id:'bot'+i,name:names[i],car:cars[Math.random()*cars.length|0],char:chars[Math.random()*chars.length|0],bot:true,slot:from+i});
    r.skill=base+(Math.random()-.5)*.06;r.lane=0;r.laneT=0;racers.push(r)}
}
const lampOn=()=>{const u=meR?.mesh.userData,l=u?.lamp;if(l&&envT){l.intensity=envT.elev<5?3:0;u.beams.forEach(b=>b.visible=envT.elev<5)}};
// Real car bodies load in the background; cars built before that are rebuilt once they arrive.
function swapCar(m){const sp=m.userData.spec;if(!sp)return m;const n=makeCar(sp.cf,sp.o);n.position.copy(m.position);n.rotation.copy(m.rotation);
  if(m.parent){m.parent.add(n);m.parent.remove(m)}return n}
loadCarModels().then(()=>{racers.forEach(r=>{r.mesh=swapCar(r.mesh);headlights(r)});trafficM.forEach((m,k)=>trafficM[k]=swapCar(m));lampOn()});
function headlights(r){const hl=r.mesh?.userData.hl;if(hl)hl.emissiveIntensity=envT&&envT.elev<5?4:1.2}   // brighter (and blooming) after dark
function menuScene(){
  if(state!=='menu')return;
  if(curMap!==prefs.map||!track)loadMap(prefs.map);else clearRacers();
  addMe({id:'me',slot:0});setEnv(prefs.wx,prefs.tod);lampOn();camH=S.h;
}

// ================= Driving physics (same code for you and AI cars) =================
function drive(r,inp,dt){
  const s=r.s,c=r.cfg,A=s.ab,racing=state==='racing'&&r.fin==null;
  for(const k of['slow','emp','shield','cloak','hit'])s[k]=Math.max(0,s[k]-dt);
  A.t=Math.max(0,A.t-dt);A.cd=Math.max(0,A.cd-dt);for(const k in s.cd)s.cd[k]=Math.max(0,s.cd[k]-dt);
  if(racing&&combatOn()&&!r.out)actions(r,inp);
  const on=A.t>0,blz=on&&r.char==='blaze',ph=on&&r.char==='phantom',storm=on&&r.char==='storm';
  const dirt=s.inSc&&!c.offroad;
  s.steer+=(inp.steer-s.steer)*Math.min(1,dt*(inp.steer?9:12));
  let fx=Math.sin(s.h),fz=Math.cos(s.h);
  const f0=s.vx*fx+s.vz*fz,sp=Math.hypot(s.vx,s.vz),steerK=(1.55+c.grip*.05)*(ph?1.3:1);
  s.h-=s.steer*(f0<-1?-1:1)*Math.min(1,sp/9)*steerK/(1+sp/45)*(inp.drift?c.driftSteer:1)*dt;   // steer right => heading decreases; less steering at speed
  fx=Math.sin(s.h);fz=Math.cos(s.h);const rx=-fz,rz=fx;
  let fwd=s.vx*fx+s.vz*fz,lat=s.vx*rx+s.vz*rz;
  s.boost=!!inp.nitro&&s.nit>1&&s.emp<=0;
  if(s.boost&&!s.wasBoost&&r.me)audio.sfx('nitro');s.wasBoost=s.boost;
  s.nit=clamp(s.nit+(s.boost?-34:s.drift?c.driftNit:7)*dt,0,100);
  const hpF=.75+.25*Math.min(1,s.hp/60);   // a badly damaged car loses up to 25% top speed (never fully disabled)
  const max=c.vmax*(s.boost?1.3:1)*(blz?1.25:1)*(s.slow>0?.62:1)*hpF*(dirt?.88:1);
  if(inp.thr>0&&fwd<max)fwd+=c.acc*inp.thr*(s.boost||blz?2:1)*dt;
  else if(s.boost&&fwd<max)fwd+=c.acc*dt;
  if(inp.brake>0)fwd-=(fwd>.5?c.brk:inp.hold?0:c.acc*.5)*inp.brake*dt;
  else if(!inp.thr)fwd-=Math.sign(fwd)*Math.min(Math.abs(fwd),7*dt);
  fwd=Math.max(fwd,-12);if(fwd>max)fwd-=(s.slow>0?40:25)*dt;
  s.drift=(!!inp.drift&&Math.abs(fwd)>12)||Math.abs(lat)>7;
  const pen=wp.grip*(storm?0:1)*(c.offroad?.5:1)+(dirt?.2:0);   // weather traction loss (off-road SUVs suffer half); dirt shortcut is loose
  lat*=Math.exp(-(inp.drift?c.driftGrip:c.grip*(1-pen)*(ph?1.35:1))*dt);
  s.ax+=((fwd-f0)/Math.max(dt,1e-3)-s.ax)*Math.min(1,dt*6);s.lat+=(lat-s.lat)*Math.min(1,dt*6);
  s.vx=fx*fwd+rx*lat;s.vz=fz*fwd+rz*lat;
  const vv=Math.hypot(s.vx,s.vz),cap=c.vmax*1.75;if(!(vv<=cap)){const k=Number.isFinite(vv)&&vv>0?cap/vv:0;s.vx*=k;s.vz*=k}   // safety: never faster than physically possible
  s.x+=s.vx*dt;s.z+=s.vz*dt;
  if(s.drift&&sp>10){const a=Math.abs(ANG(Math.atan2(s.vx,s.vz)-s.h));if(a>.25&&a<1.4)s.dp+=sp*dt*a*10}   // drift points (same formula as the server)
  // Shortcut: while on the dirt road there are no barriers; progress is credited when you rejoin the track
  const q=track.sc&&scProject(track.sc,s.x,s.z);
  if(q?.in){s.inSc=true;s.scY=track.sc.ya+(track.sc.yb-track.sc.ya)*clamp(q.u,0,1)}
  else{
  if(s.inSc){s.inSc=false;const bj=nearestIdx(track,s.x,s.z,q.u>.5?track.sc.j:track.sc.i,40);s.total+=(((bj-s.last+N+N/2)%N)-N/2)*seg;s.last=bj;if(r.me)toast('SHORTCUT!',900,'#ffb000')}
  // Nearest track sample (windowed search) -> progress along the lap
  let best=1e9,bi=s.last;
  for(let k=-15;k<=15;k++){const i=(s.last+k+N)%N,p=P[i],d=(p.x-s.x)**2+(p.z-s.z)**2;if(d<best){best=d;bi=i}}
  s.total+=(((bi-s.last+N+N/2)%N)-N/2)*seg;s.last=bi;
  // Barriers: push back inside, bounce, damage
  const p=P[bi],rr=R[bi],off=(s.x-p.x)*rr.x+(s.z-p.z)*rr.z,lim=track.Wd[bi]/2-1.1;
  if(Math.abs(off)>lim&&!ph){const sg=Math.sign(off),ex=off-sg*lim;s.x-=rr.x*ex;s.z-=rr.z*ex;
    const vr=s.vx*rr.x+s.vz*rr.z;
    if(vr*sg>0){s.vx-=rr.x*vr*1.5;s.vz-=rr.z*vr*1.5;if(s.shield<=0){s.vx*=.9;s.vz*=.9}
      if(s.hit<=0){s.hit=.4;if(s.shield<=0&&sess?.mode!=='arena')s.hp=Math.max(0,s.hp-Math.min(22,Math.abs(vr)*1.2)*c.dmg);
        if(r.me){shake=Math.min(1,Math.abs(vr)/14);audio.crash();ctl.rumble(120,Math.min(1,Math.abs(vr)/12))}}}}
  else if(ph&&Math.abs(off)>track.Wd[bi]/2+6){const sg=Math.sign(off),ex=off-sg*(track.Wd[bi]/2+6);s.x-=rr.x*ex;s.z-=rr.z*ex}   // phase: never stray far from the road
  if(r.me&&state!=='roam'&&sess?.mode!=='arena'&&s.vx*T[bi].x+s.vz*T[bi].z<-4)toast('WRONG WAY',300,'#ff5a4a');
  }
  if(!racing||r.out)return;
  s.time+=dt;
  if(sess.mode==='arena'){if(r.me&&s.time>=ARENA.time&&!sess.online)arenaEnd();return}
  if(r.me){const cp=track.cps[s.nextCp];if(cp&&s.total>=cp.dist){cp.mark(true);s.nextCp++;audio.beep(1200,.1);toast(`CHECKPOINT ${s.nextCp}/${track.cps.length}   ${fmt(s.time)}`)}}
  else if(s.nextCp<3&&s.total>=track.cps[s.nextCp].dist)s.nextCp++;
  if(s.nextCp>=track.cps.length&&s.total>=track.L){r.fin=s.time;if(r.me)myFinish()}   // all checkpoints + full lap distance
}

// ================= Abilities + combat =================
const netRace=()=>sess?.online&&sess.kind!=='solo'&&sess.kind!=='roam';
const dist=(a,b)=>Math.hypot(a.mesh.position.x-b.mesh.position.x,a.mesh.position.z-b.mesh.position.z);
const prog=r=>r.remote?r.t.tot:r.s.total;
const cloaked=o=>o.remote?!!(o.t.f&4):o.s.cloak>0;
function actions(r,inp){if(inp.ability)useChar(r);for(const k of['emp','shk','shd','rep'])if(inp[k])useCombat(r,k)}
const cdK=()=>sess?.mode==='arena'?.5:1,foe=(a,b)=>a!==b&&!b.out&&!(sess?.mode==='team'&&a.team===b.team);
function useChar(r){const s=r.s,A=s.ab,C=CHARS[r.char];if(A.cd>0||A.t>0||s.emp>0)return;A.t=C.dur;A.cd=C.cd*cdK();
  if(r.char==='titan')s.shield=Math.max(s.shield,C.dur);
  if(r.char==='shadow')s.cloak=C.dur;
  if(r.char==='volt')area(r,'overload',C.range,C.eff);
  fxAt(r,r.char);if(r.me){audio.sfx('ability');toast(C.ab+'!',900,C.col);if(netRace())net.s.emit('abl')}}
function useCombat(r,k){const s=r.s,C=COMBAT[k];if(s.cd[k]>0||s.emp>0)return;
  let tgt=null;
  if(k==='emp'){tgt=racers.filter(o=>foe(r,o)&&o.fin==null&&!cloaked(o)&&(sess.mode==='arena'||prog(o)>prog(r)-5)&&dist(o,r)<C.range).sort((a,b)=>dist(a,r)-dist(b,r))[0];
    if(!tgt){if(r.me&&!(r.nt>performance.now()))toast('EMP: NO RIVAL AHEAD IN RANGE',700,'#ffb347');r.nt=performance.now()+800;return}}
  s.cd[k]=C.cd*cdK();
  if(k==='shd')s.shield=Math.max(s.shield,C.dur);
  if(k==='rep')s.hp=Math.min(100,s.hp+C.amt);
  if(k==='shk')area(r,'slow',C.range,C.dur);
  if(k==='emp'&&!tgt.remote)applyHit(tgt,'emp',C.dur,r.name,r);
  fxAt(r,k);if(r.me){audio.sfx(k);if(netRace())net.s.emit('atk',k)}}
function area(r,type,range,dur){for(const o of racers)if(foe(r,o)&&!o.remote&&o.fin==null&&dist(o,r)<range)applyHit(o,type,dur,r.name,r)}   // remote players: the server decides
function applyHit(o,type,dur,from,by){const s=o.s;if(s.cloak>0)return;
  if(s.shield>0){fxAt(o,'blocked');if(o.me){toast('BLOCKED!',800,'#9fd8ff');audio.sfx('blocked')}return}
  if(type==='slow')s.slow=Math.max(s.slow,dur);else{s.emp=Math.max(s.emp,dur);if(type==='overload')s.slow=Math.max(s.slow,1.2)}
  if(by){by.hits++;by.score=by.kos*ARENA.ko+by.hits}
  if(o.me)hitMe(type,from);
  if(sess?.mode==='arena'){s.hp-=ARENA.dmg[type];if(s.hp<=0){if(by){by.kos++;by.score=by.kos*ARENA.ko+by.hits;if(by.me){toast('KO! +'+ARENA.ko,1200,'#ffd23f');audio.sfx('record')}}respawn(o,from)}}}
function respawn(o,by){const s=o.s,i=Math.floor(Math.random()*N),p=P[i],t=T[i];Object.assign(s,{x:p.x,z:p.z,h:Math.atan2(t.x,t.z),vx:0,vz:0,last:i,hp:100,shield:2});
  ring(p.x,p.y,p.z,0xffffff,8,.6);if(o.me){flash('#ff2a1a');toast('WRECKED by '+by+' — respawning',1600,'#ff5a4a');shake=1}}
function hitMe(type,from){ctl.rumble(220,.8);flash(type==='slow'?'#ff6a00':'#22d3ee');toast(({slow:'SHOCKWAVE',emp:'EMP',overload:'OVERLOAD'})[type]+' — hit by '+from,1400,'#ff8a5a');audio.sfx('hit');shake=.6}

// ================= AI drivers =================
function aiInput(r,dt){
  r.lane??=0;r.laneT??=0;r.skill??=.95;
  const s=r.s,sp=Math.hypot(s.vx,s.vz),look=Math.max(3,Math.round((10+sp*.55)/seg)),i=(s.last+look)%N;
  if(Math.random()<dt*.15)r.laneT=(Math.random()-.5)*track.Wd[i]*.45;r.lane+=(r.laneT-r.lane)*Math.min(1,dt*.8);
  const tx=P[i].x+R[i].x*r.lane,tz=P[i].z+R[i].z*r.lane,d=ANG(Math.atan2(tx-s.x,tz-s.z)-s.h);
  const far=(s.last+Math.round(55/seg))%N,curv=1-(T[s.last].x*T[far].x+T[s.last].z*T[far].z);
  let skill=r.skill;if(meR&&!meR.remote){const gap=prog(r)-prog(meR);if(gap>150)skill*=.95;else if(gap<-150)skill*=1.05}   // light catch-up so races stay close
  const target=r.cfg.vmax*skill*(1-Math.min(.6,curv*2.4));
  const inp={steer:clamp(-d*2.6,-1,1),thr:sp<target*(sess?.mode==='arena'?.75:1)?1:0,brake:sp>target+5?1:0,nitro:curv<.02&&s.nit>45&&skill>.86,drift:false};
  if(sp<2&&state==='racing'){s.stuck+=dt;if(s.stuck>3){const p=P[s.last],t=T[s.last];Object.assign(s,{x:p.x,z:p.z,h:Math.atan2(t.x,t.z),vx:0,vz:0,stuck:0})}}else s.stuck=0;
  for(const c of traffic){const dx=c.x-s.x,dz=c.z-s.z,ah=dx*Math.sin(s.h)+dz*Math.cos(s.h),side=dx*-Math.cos(s.h)+dz*Math.sin(s.h);if(ah>0&&ah<40&&Math.abs(side)<3.2){r.laneT=(side>0?-1:1)*track.Wd[i]*.32;if(ah<9&&Math.abs(side)<2.4)inp.thr=0}}
  if(combatOn()){const q=Math.random(),near=racers.some(o=>foe(r,o)&&dist(o,r)<14);
    inp.ability=q<.004;inp.emp=q<.008;inp.shk=near&&q<.03;inp.shd=(s.slow>0||s.emp>0)&&q<.05;inp.rep=s.hp<55&&q<.02}
  return inp;
}
function collide(){
  for(const c of traffic)for(const r of racers){if(r.remote||r.out)continue;const s=r.s,dx=s.x-c.x,dz=s.z-c.z,d=Math.hypot(dx,dz);if(d<4&&d>.01){s.x+=dx/d*(4-d);s.z+=dz/d*(4-d);s.vx*=.75;s.vz*=.75;
    if(s.hit<=0){s.hit=.5;if(s.shield<=0)s.hp=Math.max(0,s.hp-6*r.cfg.dmg);if(r.me){shake=.8;audio.crash();ctl.rumble(200,.9);toast('TRAFFIC!',600,'#ffb347')}}}}
  for(let i=0;i<racers.length;i++)for(let j=i+1;j<racers.length;j++){const a=racers[i],b=racers[j];if(a.remote&&b.remote||a.out||b.out)continue;
    const pa=a.remote?a.mesh.position:a.s,pb=b.remote?b.mesh.position:b.s,dx=pa.x-pb.x,dz=pa.z-pb.z,d=Math.hypot(dx,dz);
    if(!(d<3.6&&d>.01))continue;   // also skips NaN
    const push=(3.6-d)/(a.remote||b.remote?1:2),nx=dx/d,nz=dz/d;
    for(const[r,sg]of[[a,1],[b,-1]]){if(r.remote)continue;const s=r.s;s.x+=nx*push*sg;s.z+=nz*push*sg;s.vx*=.97;s.vz*=.97;
      if(s.hit<=0){s.hit=.4;if(s.shield<=0)s.hp=Math.max(0,s.hp-3*r.cfg.dmg);if(r.me){shake=.5;audio.crash()}}}}
}

// ================= Minimap =================
const mm=$('mini'),mx=mm.getContext('2d'),bg=document.createElement('canvas');bg.width=bg.height=200;let M=()=>[0,0];
function mini(){let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;P.forEach(p=>{x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)});
  const sc=165/Math.max(x1-x0,z1-z0);M=(x,z)=>[100+(x-(x0+x1)/2)*sc,100+(z-(z0+z1)/2)*sc];
  const g=bg.getContext('2d');g.clearRect(0,0,200,200);g.lineJoin='round';g.beginPath();P.forEach((p,i)=>{const[a,b]=M(p.x,p.z);i?g.lineTo(a,b):g.moveTo(a,b)});g.closePath();
  g.strokeStyle='#000';g.lineWidth=11;g.stroke();g.strokeStyle='#8b8f9c';g.lineWidth=7;g.stroke();
  const tick=(i,col)=>{const p=P[i],r=R[i],[a,b]=M(p.x,p.z);g.strokeStyle=col;g.lineWidth=4;g.beginPath();g.moveTo(a-r.x*8,b-r.z*8);g.lineTo(a+r.x*8,b+r.z*8);g.stroke()};
  track.cps.forEach(c=>tick(c.idx,'#ff7a1a'));tick(0,'#fff')}
function drawMini(){mx.clearRect(0,0,200,200);mx.drawImage(bg,0,0);
  for(const r of racers){if(r===meR)continue;const[a,b]=M(r.mesh.position.x,r.mesh.position.z);mx.fillStyle=CHARS[r.char].col;mx.strokeStyle='#000';mx.lineWidth=1.5;mx.beginPath();mx.arc(a,b,5,0,7);mx.fill();mx.stroke()}
  const[a,b]=M(S.x,S.z);mx.strokeStyle='#ffd23f';mx.lineWidth=3;mx.beginPath();mx.moveTo(a,b);mx.lineTo(a+Math.sin(S.h)*12,b+Math.cos(S.h)*12);mx.stroke();
  mx.fillStyle='#ff3b1a';mx.strokeStyle='#fff';mx.lineWidth=2;mx.beginPath();mx.arc(a,b,6,0,7);mx.fill();mx.stroke()}

// ================= Screens =================
let state='menu',sess=null,cd=0,lastN=0,prev=performance.now(),camH=0,shake=0,lastSend=0,paused=false,resTimer=null,again=null;
const show=(...ids)=>{document.querySelectorAll('.screen').forEach(e=>e.classList.toggle('on',ids.includes(e.id)));
  document.body.classList.toggle('racing',ids.length==1&&ids[0]==='hud');document.body.classList.toggle('overlay',ids.includes('result')||ids.includes('pause'));$('chip').style.display=ids[0]==='menu'?'block':'none';
  if(ids[0]==='boards')loadBoard();if(ids[0]==='profile')renderProfile();if(ids[0]==='play'||ids[0]==='menu')sel();
  if(ctl.padId&&ids.some(i=>i!=='hud'))setTimeout(()=>{const sc=document.querySelector('.screen.on:not(#hud)'),f=sc&&[...sc.querySelectorAll('.btn.big,.card.sel,.btn,.card')].find(e=>e.offsetParent&&!e.disabled&&e.matches('.btn.big'))||sc?.querySelector('.card.sel,.btn,.card');f?.focus()},60);   // gamepad: focus something
  if(ids[0]==='career')renderCareer();if(ids[0]==='chal')renderChal();if(ids[0]==='keys')renderKeys();if(ids[0]==='qm'&&!mmOn)setRanked(false)};
const menuOpen=()=>!!document.querySelector('.screen.on:not(#hud)');
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{audio.init();audio.sfx('ui');show(b.dataset.go)}));
document.querySelectorAll('.quit').forEach(b=>b.onclick=toMenu);
function toMenu(){if(net.s&&sess?.online)net.s.emit('leave');clearTimeout(resTimer);sess=null;paused=false;state='menu';net.code=null;menuScene();show('menu')}
function sel(){const m=MAPS[prefs.map],lo=myLoadout();
  const t=`${prefs.mode==='arena'?'BATTLE ARENA':m.name+' · '+m.km+' km'} · ${CARS[lo.car].name} · ${CHARS[lo.char].name} · ${MODES[prefs.mode]}`;$('sel').textContent=t;$('playsel').textContent=t}
$('chip').onclick=()=>show('profile');
const updChip=()=>{$('chip').innerHTML=profile?`<b>${profile.name}</b> LV ${profile.level}`:`<b>${myName()==='YOU'?'GUEST':myName()}</b> LOG IN`};

// Play setup
Object.entries({classic:'Pure racing. No abilities or weapons. Times count for world records.',combat:'Character abilities + EMP, Shockwave, Shield and Repair.',trial:'Just you and the clock. Beat your best and the world record.',arena:'150 s in the stadium. Hits deal damage; wreck rivals for KO points.',team:'Red vs Blue. Points by finishing place, abilities on, no friendly fire.',survival:'Last place is eliminated every 20 s and the weather keeps getting worse.'}).forEach(([id,d])=>
  card($('modes'),`<b>${MODES[id]}</b>${d}`,()=>{prefs.mode=id;save();sel()},prefs.mode===id));
$('bots').value=prefs.bots;$('bots').onchange=e=>{prefs.bots=+e.target.value;save()};
$('diff').value=prefs.diff;$('diff').onchange=e=>{prefs.diff=e.target.value;save()};
$('wx').value=prefs.wx;$('tod').value=prefs.tod;
$('wx').onchange=e=>{prefs.wx=e.target.value;save();if(state==='menu')setEnv(prefs.wx,prefs.tod)};
$('tod').onchange=e=>{prefs.tod=e.target.value;save();if(state==='menu'){setEnv(prefs.wx,prefs.tod);lampOn()}};
$('startsolo').onclick=()=>startSolo();

function card(box,html,fn,selected,locked){const b=document.createElement('button');b.className='card'+(selected?' sel':'')+(locked?' locked':'');b.innerHTML=html;
  b.onclick=()=>{audio.init();if(b.classList.contains('locked'))return lockedClick(b);box.querySelectorAll('.card').forEach(x=>x.classList.toggle('sel',x===b));audio.sfx('ui');fn()};box.append(b);return b}
function toastMenu(s){news(`<b>LOCKED</b> ${s}`)}
// ---- Rewarded "test drive": watch an ad to use one locked car / driver / helmet for the next race ----
const TRIAL_SET={car:CARS,char:CHARS,helmet:HELMETS},trialName=t=>TRIAL_SET[t.kind]?.[t.id]?.name||t.id;
const trialOk=()=>ads.canReward&&(!online()||pgMode());   // online races are checked by the server, which only allows unlocked items
function lockedClick(b){const [kind,id]=(b.dataset.trial||'').split(':');if(!kind||!trialOk())return toastMenu(b.dataset.lock);offerTrial({kind,id},b.dataset.lock)}
function offerTrial(t,why=''){document.getElementById('trialbox')?.remove();
  const d=document.createElement('div');d.id='trialbox';
  d.innerHTML=`<div class="panel"><h3>🔒 ${esc(trialName(t))}</h3><p class="tag">${esc(why)}</p>
    <p class="tag">Watch a short ad to use it for your <b>next race</b>.</p>
    <div class="row"><button class="btn big" id="trialyes">📺 WATCH AD &amp; TRY IT</button><button class="btn big" id="trialno">NO THANKS</button></div></div>`;
  document.body.append(d);d.querySelector('#trialno').onclick=()=>d.remove();
  d.querySelector('#trialyes').onclick=async e=>{e.target.disabled=true;e.target.textContent='LOADING AD…';
    const ok=await ads.rewarded('test_drive_'+t.kind);d.remove();
    if(ok){trial=t;refreshMe();news(`<b>UNLOCKED FOR 1 RACE</b> ${esc(trialName(t))} — start a race to try it!`);audio.sfx('record')}
    else news('<b>NO AD AVAILABLE</b> Try again in a minute.')}}
// The best locked car for the "try it next race" button on the results screen
const nextLockedCar=()=>Object.entries(CARS).filter(([,c])=>c.lvl>level()).sort((a,b)=>a[1].lvl-b[1].lvl)[0]?.[0];
const bar=(l,v)=>`<div class="stat"><span>${l}</span><i style="width:${v*20}%"></i></div>`;
function buildGarage(){$('cars').innerHTML='';
  Object.entries(CARS).forEach(([id,c])=>{const lk=c.lvl>level(),b=card($('cars'),`<b>${c.name}</b><small>${c.cls}${lk?' · 🔒 LV '+c.lvl:''}</small>${bar('Top speed',c.s)}${bar('Acceleration',c.a)}${bar('Handling',c.h)}${bar('Braking',c.b)}${bar('Drifting',c.d)}${bar('Durability',c.u)}`,
    ()=>{prefs.car=id;prefs.paint=null;save();refreshMe();$('paint').value=hex(CARS[id].color)},prefs.car===id,lk);b.dataset.lock=`Reach level ${c.lvl} to drive the ${c.name}.${earnTip()}`;b.dataset.trial='car:'+id})}
function buildHelmets(){$('helmets').innerHTML='';
  Object.entries(HELMETS).forEach(([id,h])=>{const lk=h.lvl>level(),b=card($('helmets'),`<canvas width="120" height="90"></canvas><b>${h.name}${lk?' 🔒':''}</b><small>${lk?'Level '+h.lvl:'Unlocked'}</small>`,()=>{prefs.helmet=id;save();refreshMe();buildChars()},prefs.helmet===id,lk);
    b.dataset.lock=`Reach level ${h.lvl} to unlock the ${h.name} helmet.${earnTip()}`;b.dataset.trial='helmet:'+id;drawPortrait(b.querySelector('canvas'),CHARS[prefs.char]||CHARS.blaze,h.col)})}
function buildChars(){$('charlist').innerHTML='';buildHelmets();
  Object.entries(CHARS).forEach(([id,c])=>{const lk=c.lvl>level(),b=card($('charlist'),`<canvas width="200" height="150"></canvas><b style="color:${c.col}">${c.name}${lk?' 🔒':''}</b><small>${c.bio}</small><p><em>${c.ab}</em> · ${c.cd}s cooldown<br>${c.desc}</p>`,
    ()=>{prefs.char=id;save();refreshMe()},prefs.char===id,lk);b.dataset.lock=`Reach level ${c.lvl} to unlock ${c.name}.${earnTip()}`;b.dataset.trial='char:'+id;drawPortrait(b.querySelector('canvas'),c,HELMETS[prefs.helmet]?.col)})}
Object.entries(MAPS).filter(([,m])=>!m.arena).forEach(([id,m])=>{
  card($('maplist'),`<b>${m.name}</b>${m.km} km · ${m.diff}<br><small>Default weather: ${WX[m.th.wx||'clear'].name}${m.tn?.length?' · tunnels':''}${m.br?.length?' · bridges':''}</small>`,()=>{prefs.map=id;save();menuScene();sel()},prefs.map===id);
  $('lmap').add(new Option(`${m.name} (${m.km} km)`,id));$('bmap').add(new Option(m.name,id))});
Object.entries(CARS).forEach(([id,c])=>$('bcar').add(new Option(c.name,id)));{const o=new Option('BATTLE ARENA','arena');o.hidden=true;$('lmap').add(o)}
const hex=n=>'#'+n.toString(16).padStart(6,'0');
$('paint').value=hex(prefs.paint??CARS[prefs.car].color);$('rim').value=hex(prefs.rim);$('wing').checked=prefs.wing;
$('paint').oninput=e=>{prefs.paint=parseInt(e.target.value.slice(1),16);save();refreshMe()};
$('paintreset').onclick=()=>{prefs.paint=null;save();$('paint').value=hex(CARS[prefs.car].color);refreshMe()};
$('rim').oninput=e=>{prefs.rim=parseInt(e.target.value.slice(1),16);save();refreshMe()};
$('wing').onchange=e=>{prefs.wing=e.target.checked;save();refreshMe()};
function refreshMe(){if(state==='menu'){clearRacers();addMe({id:'me',slot:0});camH=S.h}sel();if(net.s&&sess?.online&&sess.kind!=='solo')net.s.emit('loadout',myLoadout())}

// Settings
$('gfx').value=prefs.gfx;$('gfx').onchange=e=>{prefs.gfx=e.target.value;save();setQuality(prefs.gfx);if(state==='menu'){curMap=null;menuScene()}};
$('trafsel').value=prefs.traffic;$('trafsel').onchange=e=>{prefs.traffic=e.target.value;save()};
$('camsel').value=prefs.cam;$('camsel').onchange=e=>{prefs.cam=e.target.value;save()};
$('assistsel').value=prefs.assist;$('assistsel').onchange=e=>{prefs.assist=e.target.value;save();easyUI()};
$('gassel').value=prefs.autogas;$('gassel').onchange=e=>{prefs.autogas=e.target.value;save();easyUI()};
// ---- Easy controls: steering assist keeps the car on the road, auto accelerate holds the gas (brake still works).
// 'auto' means: touch screens get both (strong assist), keyboard and controller get light assist and normal gas.
const isTouch=()=>matchMedia('(pointer:coarse)').matches||document.body.classList.contains('touchui');
const assistLvl=()=>{const a=prefs.assist||'auto';return a==='off'?0:a==='light'?.45:a==='strong'?1:isTouch()?1:.45};
const autoGas=()=>{const g=prefs.autogas||'auto';return g==='on'||(g==='auto'&&isTouch())};
function easyUI(){document.body.classList.toggle('autogas',autoGas())}
function easyInput(r,inp){const k=assistLvl(),gas=autoGas();if(!k&&!gas)return inp;
  const o={...inp},s=r.s;
  if(gas&&!o.brake)o.thr=1;
  if(k&&sess?.mode!=='arena'){const sp=Math.hypot(s.vx,s.vz),look=Math.max(3,Math.round((9+sp*.5)/seg)),i=(s.last+look)%N,
      d=ANG(Math.atan2(P[i].x-s.x,P[i].z-s.z)-s.h),help=clamp(-d*2.4,-1,1),free=Math.abs(inp.steer)<.15;
    o.steer=clamp(free?help*k:inp.steer+help*k*.3,-1,1);   // no steering input: follow the road; steering: a gentle nudge only
    if(k>=1&&!o.nitro){const far=(s.last+Math.round(50/seg))%N,curv=1-(T[s.last].x*T[far].x+T[s.last].z*T[far].z),safe=r.cfg.vmax*(1-Math.min(.6,curv*2.6));
      if(sp>safe+6){o.thr=0;if(sp>safe+14)o.brake=Math.max(o.brake,.5)}}}   // strong: eases off before sharp corners
  return o}
ctl.onCam=()=>{prefs.cam=prefs.cam==='chase'?'hood':'chase';$('camsel').value=prefs.cam;save()};
$('mus').value=prefs.mus;$('vol').value=prefs.vol;audio.setMusic(prefs.mus);audio.setVol(prefs.vol);
$('mus').oninput=e=>{prefs.mus=+e.target.value;audio.setMusic(prefs.mus);save()};$('vol').oninput=e=>{prefs.vol=+e.target.value;audio.setVol(prefs.vol);save()};
$('fs').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();

// Pause
function pause(){
  if(state==='menu')return;
  if($('pause').classList.contains('on'))return resume();
  if($('result').classList.contains('on'))return;
  paused=!sess?.online;$('pnote').textContent=sess?.online?'Online: the race keeps running while this menu is open.':'';
  $('restart').style.display=sess?.kind==='solo'?'':'none';show('hud','pause');
}
function resume(){paused=false;show('hud')}
ctl.onPause=pause;$('resume').onclick=resume;$('restart').onclick=()=>{paused=false;startSolo(sess?.career)};
addEventListener('blur',()=>{if((state==='racing'||state==='roam')&&!sess?.online&&!paused)pause()});

// ================= Starting races =================
function ensureNet(){if(!online())return null;if(!net.s)connect(H);return net.s}
function setupRace(map,opt,players,bots=0){
  loadMap(map);setEnv(opt.wx||'map',opt.tod||'map');sess.mode=opt.mode||'classic';elimN=0;
  for(const p of players){if(p.id===net.id||p.id==='me')addMe(p);else racers.push(makeRacer({...p,remote:true}))}
  if(bots)addBots(bots,players.length);
  if(MAPS[map].th.traffic&&prefs.traffic!=='off'&&!['trial','arena'].includes(sess.mode)&&sess.kind!=='roam'||(sess.kind==='roam'&&MAPS[map].th.traffic)){
    const cols=[0x9aa0a8,0x1d2a44,0xe8e8e8,0x2a2a2a,0x7a1a1a,0x3a5a7a,0xc9b78a];
    trafficAt(track,MAPS[map],0).forEach((c,k)=>{const m=makeCar(CARS[k%3?'comet':'rhino'],{paint:cols[k%cols.length],rim:0x888888,model:TRAFFIC_GLB[k%TRAFFIC_GLB.length]});scene.add(m);trafficM.push(m)})}
  lampOn();camH=S.h;cam.position.set(S.x-Math.sin(S.h)*10,4.6+S.y,S.z-Math.cos(S.h)*10);
  track.cps.forEach(c=>c.mark(false));$('count').textContent='';buildAbil();
  document.body.classList.toggle('combat',combatOn());document.body.classList.toggle('roam',sess.kind==='roam');
  state='loading';paused=false;show('hud');
}
function startSolo(ev){
  audio.init();clearTimeout(resTimer);if(!ev||!ev.id)ev=null;
  const mode=ev?ev.mode:prefs.mode,map=ev?ev.map:mode==='arena'?'arena':prefs.map;
  let bots=ev?ev.bots:mode==='trial'?0:+prefs.bots;if(['arena','team','survival'].includes(mode))bots=Math.max(bots,mode==='team'?3:2);
  sess={kind:'solo',mode,bots,online:!!ensureNet()&&!pgMode(),career:ev};again=()=>startSolo(ev);
  const lo={...myLoadout(),...(ev?.car?{car:ev.car}:{})};
  if(sess.online){state='menu';show('hud');toast('LOADING…',4000);
    net.s.emit('solo',{map,mode,wx:ev?'map':prefs.wx,tod:ev?.tod||(ev?'map':prefs.tod),loadout:lo,career:ev?.id},r=>{if(r?.err){toast(r.err,3000,'#ff8a5a');setTimeout(toMenu,1500);return}net.id=r.id;net.key=r.key;net.code=null})}
  else{setupRace(map,{wx:ev?'map':prefs.wx,tod:ev?.tod||(ev?'map':prefs.tod),mode},[{id:'me',slot:0,...lo}],bots);state='countdown';cd=3}
}
$('roambtn').onclick=()=>{audio.init();sess={kind:'roam',mode:'classic',online:!!ensureNet()&&!pgMode()};
  if(sess.online)net.s.emit('roam',{map:prefs.map,loadout:myLoadout()},r=>{if(r?.err)return toast(r.err);net.id=r.id;net.key=r.key;net.code=r.room.code;
    setupRace(r.room.map,{wx:prefs.wx,tod:prefs.tod},r.room.players);state='roam';net.s.emit('loaded');toast('FREE ROAM · '+r.room.players.length+' online here',2500)});
  else{setupRace(prefs.map,{wx:prefs.wx,tod:prefs.tod},[{id:'me',slot:0}]);state='roam';toast('FREE ROAM (offline)',2000)}};

// Quick match
let mmOn=false;
$('qgo').onclick=()=>{audio.init();if(!ensureNet())return $('qstat').textContent=(pgMode()?'Online play is not available right now.':'Online play needs the game server (npm start).');
  const rk=ranked;mmOn=true;$('qstat').textContent='Searching for players…';$('qgo').disabled=true;sess={kind:rk?'ranked':'quick',mode:rk?'classic':$('qmode').value,online:true};again=()=>{show('qm');setRanked(rk);$('qgo').click()};
  net.s.emit('quick',{mode:$('qmode').value,ranked:rk,loadout:myLoadout()},r=>{if(r?.ok){net.id=r.id;net.key=r.key;net.code=r.code}else{mmOn=false;$('qgo').disabled=false;$('qstat').textContent=r?.err||'Could not join'}})};
let ranked=false;
function setRanked(v){ranked=v;$('qmhead').textContent=v?'RANKED MATCH':'QUICK MATCH';$('qmoderow').style.display=v?'none':'';
  $('qmtxt').textContent=v?`Classic racing against other logged-in players. Your rating changes with every result.${profile?` Your rating: ${profile.rating} (${profile.tier}).`:' Log in first (Profile).'}`:'Finds other online players. 1 to 6 players per race. The race starts when 6 join or the timer ends.'}
$('rankedbtn').onclick=()=>{audio.init();show('qm');setRanked(true)};
$('qcancel').onclick=()=>{if(mmOn){net.s.emit('leave');mmOn=false}$('qgo').disabled=false;$('qstat').textContent='';sess=null;show('menu')};
// Private rooms
let inLobby=false;
$('create').onclick=()=>{audio.init();if(!ensureNet())return $('jerr').textContent=(pgMode()?'Online play is not available right now.':'Online play needs the game server (npm start).');
  net.s.emit('create',myLoadout(),r=>{if(r.ok){net.id=r.id;net.key=r.key;net.code=r.code;sess={kind:'private',online:true};inLobby=true;again=()=>show('lobby');show('lobby')}})};
$('joinbtn').onclick=()=>{audio.init();if(!ensureNet())return $('jerr').textContent=(pgMode()?'Online play is not available right now.':'Online play needs the game server (npm start).');
  net.s.emit('join',$('code').value,myLoadout(),r=>{if(r.ok){net.id=r.id;net.key=r.key;net.code=r.code;sess={kind:'private',online:true};inLobby=true;again=()=>show('lobby');$('jerr').textContent='';show('lobby')}else $('jerr').textContent=r.err})};
$('rdy').onclick=()=>{const me=net.lobby?.players.find(p=>p.id===net.id);net.s.emit('ready',!me?.ready)};
$('lmap').onchange=e=>net.s.emit('map',e.target.value);$('lmode').onchange=e=>net.s.emit('opt','mode',e.target.value);
$('lwx').onchange=e=>net.s.emit('opt','wx',e.target.value);$('ltod').onchange=e=>net.s.emit('opt','tod',e.target.value);
$('go').onclick=()=>net.s.emit('start');$('leave').onclick=()=>{inLobby=false;toMenu()};

// ================= Server events =================
const H={
  connect(){net.s.emit('hello',{token,name:prefs.name,lvl:level()},r=>{netName=r.name;if(token&&r.badToken){token=null;profile=null;LS.set('token',null)}updChip();
    if(sess?.online&&net.code&&net.key&&['loading','countdown','racing','finished','roam'].includes(state))net.s.emit('rejoin',{code:net.code,key:net.key},x=>toast(x?.ok?'RECONNECTED':'Connection lost — race ended',2000))})},
  disconnect(){if(sess?.online&&state!=='menu')toast('CONNECTION LOST — reconnecting…',4000,'#ff8a5a')},
  lobby(d){net.lobby=d;if(!inLobby)return;const me=d.players.find(p=>p.id===net.id),host=d.host===net.id;
    $('rcode').textContent=d.code;$('lmap').value=d.map;$('lmode').value=d.opt.mode;$('lwx').value=d.opt.wx;$('ltod').value=d.opt.tod;
    ['lmap','lmode','lwx','ltod'].forEach(id=>$(id).disabled=!host);if(d.opt.mode==='arena')$('lmap').disabled=true;
    $('plist').innerHTML=Array.from({length:d.max},(_,i)=>{const p=d.players[i];return p?`<div class="slot ${p.ready?'ok':''}"><i style="background:${CHARS[p.char].col}"></i><b>${p.id===net.id?'YOU':esc(p.name)}${p.id===d.host?' ★':''}</b><span>${CARS[p.car].name} · ${CHARS[p.char].name}</span><em>${p.ready?'READY':'not ready'}</em></div>`:`<div class="slot empty">Open slot</div>`}).join('');
    $('rdy').textContent=me?.ready?'UNREADY':'READY';const all=d.players.every(p=>p.ready);
    $('go').style.display=host&&all?'inline-block':'none';$('lhint').textContent=host?(all?'Everyone is ready — start when you like (1 player = solo online race).':'Waiting for everyone to press READY.'):'The host (★) picks the map, mode and weather.'},
  mm(d){if(!mmOn)return;$('qstat').innerHTML=`<b>${d.players.length}/${d.max||6} players</b> · ${MODES[d.mode]} · ${MAPS[d.map].name}<br>Race starts in <b>${d.left}s</b> (or when 6 join)<br>`+
    d.players.map(p=>`<span class="pl"><i style="background:${CHARS[p.char].col}"></i>${p.id===net.id?'YOU':esc(p.name)} · ${CARS[p.car].name}</span>`).join('')},
  alone(){mmOn=false;$('qgo').disabled=false;$('qstat').innerHTML='Nobody else is searching right now.<br><button class="btn" id="qai">RACE AI INSTEAD</button>';
    $('qai').onclick=()=>{prefs.mode=$('qmode').value==='combat'?'combat':'classic';startSolo()}},
  load(d){mmOn=false;$('qgo').disabled=false;inLobby=false;if(!sess)return;sess.kind=d.kind;
    setupRace(d.map,d.opt,d.players,d.kind==='solo'?sess.bots:0);toast(d.kind==='solo'?'':'WAITING FOR ALL PLAYERS…',2500);
    setTimeout(()=>net.s.emit('loaded'),50)},
  go(d){if(state==='loading'){state='countdown';cd=d.delay/1000}},
  opp(d){const r=racers.find(x=>x.id===d.id);if(r?.remote)r.t=d},
  roster(list){if(!sess||state==='menu')return;
    for(const p of list)if(p.id!==net.id&&!racers.some(r=>r.id===p.id)){racers.push(makeRacer({...p,remote:true}));if(state==='roam')toast(esc(p.name)+' joined',1500)}
    for(const r of racers)if(r.remote){const p=list.find(x=>x.id===r.id);r.mesh.visible=!!p&&!p.dc}},
  left(d){const r=racers.find(x=>x.id===d.id);if(r){drop(r.mesh);racers=racers.filter(x=>x!==r)}if(state!=='menu')toast(esc(d.name)+' left',2000,'#ffb347')},
  hit(d){if(!meR)return;if(d.blocked){toast('BLOCKED '+d.type.toUpperCase()+'!',900,'#9fd8ff');audio.sfx('blocked');fxAt(meR,'blocked');return}
    const s=meR.s;if(d.type==='slow')s.slow=Math.max(s.slow,d.dur);else{s.emp=Math.max(s.emp,d.dur);if(d.type==='overload')s.slow=Math.max(s.slow,1.2)}if(d.hp!=null&&!d.ko)s.hp=d.hp;hitMe(d.type,esc(d.from))},
  fx(d){if(d.id===net.id)return;const r=racers.find(x=>x.id===d.id);if(r)fxAt(r,d.k)},
  atkres(d){toast(`${COMBAT[d.k]?.name||'OVERLOAD'}: ${d.hit} hit${d.blocked?` · ${d.blocked} blocked`:''}`,1100,'#ffd23f')},
  results(d){clearTimeout(resTimer);if(PORTAL&&!profile)portalXP(d);showResults(d)},
  hostgone(d){if(!sess?.online&&!inLobby&&!mmOn)return;mmOn=false;inLobby=false;$('qgo').disabled=false;toast((d?.msg||'The room was closed.')+' Back to the menu.',3500,'#ffb347');toMenu()},
  elim(d){const r=racers.find(x=>x.id===d.id);if(r)eliminate(r)},
  ko(d){const v=racers.find(x=>x.id===d.id),b=racers.find(x=>x.id===d.by);if(b){b.kos++}if(v?.me)respawn(v,esc(d.byName));else if(b?.me){toast('KO! +'+ARENA.ko,1200,'#ffd23f');audio.sfx('record')}if(v&&!v.me)ring(v.mesh.position.x,v.mesh.position.y,v.mesh.position.z,0xff2a1a,10,.6)},
  score(list){for(const x of list){const r=racers.find(y=>y.id===x.id);if(r){r.score=x.s;r.kos=x.kos}}},
  news(d){if(d.name!==myName())news(`<b>NEW WORLD RECORD</b> ${esc(d.name)} · ${d.map} · ${fmt(d.time)} (${d.car}, ${d.char})${d.prev?` — beat ${esc(d.prev.name)}'s ${fmt(d.prev.time)}`:''}`)}
};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

// ================= Survival + Arena helpers =================
const WX_UP=['clear','cloudy','rain','heavy','fog'];
function eliminate(r){r.out=true;elimN++;r.outN=elimN;fxAt(r,'shk');
  wxCur=WX_UP[Math.min(WX_UP.length-1,Math.max(WX_UP.indexOf(wxCur)+1,elimN))];   // conditions get harder after every elimination
  if(r.me){toast('ELIMINATED!',2500,'#ff5a4a');flash('#ff2a1a');state='finished';if(!sess.online)setTimeout(()=>localResults('Offline — results are not saved online.'),1500);else if(sess.kind==='solo'){net.s.emit('forfeit');resTimer=setTimeout(()=>localResults(''),6000)}}
  else toast(esc(r.name)+' ELIMINATED · '+WX[wxCur].name.toUpperCase()+' ROLLS IN',1800,'#ffb347')}
function arenaEnd(){if(state!=='racing')return;state='finished';toast('TIME!',2000,'#ffd23f');audio.sfx('record');
  if(!sess.online)setTimeout(()=>localResults('Offline — results are not saved online.'),1200)}

// ================= Finish + results =================
function myFinish(){state='finished';audio.sfx('record');toast('FINISH!  '+fmt(S.time),2500,'#ffd23f');
  if(sess.online)resTimer=setTimeout(()=>localResults('Server did not answer — result not saved.'),sess.kind==='solo'?6000:45000);
  else setTimeout(()=>localResults('Offline — results are not saved online.'),1500)}
function localResults(note){
  let best=null;try{best=+store.getItem('fr_best_'+curMap)||null}catch{}
  const pb=['classic','trial'].includes(sess.mode)&&S.time>0&&meR.fin!=null&&(!best||S.time<best);if(pb)try{store.setItem('fr_best_'+curMap,S.time)}catch{}
  if(PORTAL&&!profile){   // no server on web portals: award XP locally (same idea as the server, smaller numbers)
    const fin=meR.fin!=null,won=fin&&sess.bots>0&&!racers.some(r=>r!==meR&&r.fin!=null&&r.fin<meR.fin);
    const xp=(fin?40:10)+(won?30:0)+(pb?20:0)+(sess.mode==='arena'?30:0),l0=level();LS.set('oxp',LS.get('oxp',0)+xp);
    note=`+${xp} XP · Level ${level()}${level()>l0?' — <b>LEVEL UP!</b> New cars, drivers or helmets may be unlocked.':''}`;if(level()>l0){buildGarage();buildChars()}}
  showResults({res:null,mine:{xp:0,pb},note,local:true})}
// Portals keep XP in this browser: an online race there earns it the same way as an AI race
function portalXP(d){const me=d.res?.find(x=>x.id===net.id);if(!me)return;
  const fin=me.time!=null,won=me.place===1&&d.res.length>1&&(sess?.mode!=='survival'||!me.out),xp=(fin?40:10)+(won?30:0)+(sess?.mode==='arena'?30:0)+15,l0=level();
  LS.set('oxp',LS.get('oxp',0)+xp);d.guest=false;d.mine={...d.mine,xp,level:level(),levelUp:level()>l0};if(level()>l0){buildGarage();buildChars()}}
let adWait=false;
async function showResults(d){
  if(!sess||!meR||adWait)return;
  if(ads.on&&!d.adDone){adWait=true;state='finished';const s0=sess;await ads.interstitial('race_end');adWait=false;if(sess!==s0)return;d.adDone=true}
  renderResults(d)}
function renderResults(d){
  if(!sess||!meR)return;state='finished';const md=sess.mode,arena=md==='arena',m=d.mine||{};
  let rows;
  if(d.solo||d.local){const myT=d.res?.[0]?.time??meR.fin;
    const key=r=>arena?-r.score:(r===meR?myT:r.fin)??(r.out?2e9-(r.outN||0):1e9+(-prog(r)));
    rows=[...racers].sort((a,b)=>key(a)-key(b)).map((r,i)=>({place:i+1,name:r===meR?myName():r.name,car:r.car,char:r.char,time:r===meR?myT:r.fin,me:r===meR,bot:r.bot,team:r.team,score:r.score,kos:r.kos,out:r.out}))}
  else rows=d.res.map(x=>({...x,me:x.id===net.id}));
  const me=rows.find(r=>r.me);let teams=d.teams;
  if(md==='team'&&!teams){const pts=[0,0];rows.forEach((r,i)=>pts[r.team]+=TEAM_PTS[i]||0);teams={pts,win:pts[0]===pts[1]?-1:pts[0]>pts[1]?0:1}}
  $('rhead').textContent=md==='team'?(teams.win<0?'DRAW!':teams.win===me.team?'YOUR TEAM WINS!':'YOUR TEAM LOST'):arena?(me.place===1?'ARENA CHAMPION!':ord(me.place)+' PLACE'):
    md==='trial'?'TIME TRIAL':me?.out?'ELIMINATED':md==='survival'&&me?.place===1&&rows.length>1?'LAST ONE STANDING — YOU WIN!':me?.time==null?'DID NOT FINISH':me.place===1&&rows.length>1?'YOU WIN!':rows.length>1?ord(me.place)+' PLACE':'FINISH!';
  $('rtime').innerHTML=arena?`${me.score} pts · ${me.kos} KO`:md==='team'?`<span class="team0">RED ${teams.pts[0]}</span> — <span class="team1">BLUE ${teams.pts[1]}</span>`:fmt(me?.time);
  let rec=m.wr?`<div class="wr">NEW WORLD RECORD!<small>${m.wr.prev?`Previous: ${fmt(m.wr.prev.time)} by ${esc(m.wr.prev.name)} → New: ${fmt(m.wr.time)}`:'First record on this map!'}</small></div>`:m.pb?'<div class="pb">NEW PERSONAL BEST</div>':'';
  const cev=sess.career,cres=m.career||(cev&&d.local?{ok:me?.time!=null&&me.time<=cev.time,time:me?.time,target:cev.time}:null);
  if(cev&&cres){rec+=cres.ok?`<div class="pb">EVENT COMPLETE: ${cev.name}${cres.first?` · +${cev.xp} XP`:''}</div>`:`<div class="tag err">Target ${fmt(cev.time)} — your time ${fmt(cres.time)}. Try again!</div>`;
    if(cres.ok&&!profile){const done=LS.get('career',[]);if(!done.includes(cev.id)){done.push(cev.id);LS.set('career',done)}}}
  if(m.rating)rec+=`<div class="pb">RATING ${m.rating.old} → ${m.rating.now} (${m.rating.tier})</div>`;
  $('rrec').innerHTML=rec;if(m.wr)audio.sfx('record');
  const extra=arena?['Score','KOs']:md==='team'?['Team']:[];
  $('rtable').innerHTML=`<tr><th>#</th><th>Driver</th><th>Car</th><th>Character</th>${extra.map(x=>`<th>${x}</th>`).join('')}<th>${arena?'':'Time'}</th></tr>`+rows.map(r=>`<tr class="${r.me?'me':''}"><td>${r.place}</td><td>${r.me?'YOU':esc(r.name)}${r.bot?' <small>AI</small>':''}</td><td>${CARS[r.car]?.name||''}</td><td>${CHARS[r.char]?.name||''}</td>`+
    (arena?`<td>${r.score??0}</td><td>${r.kos??0}</td>`:md==='team'?`<td class="team${r.team}">${r.team?'BLUE':'RED'}</td>`:'')+`<td>${arena?'':r.out?'OUT':r.time==null?(r.bot?'racing…':md==='survival'?'SURVIVED':'DNF'):fmt(r.time)}</td></tr>`).join('');
  const lines=[];
  if(d.guest)lines.push('Playing as guest — <b>log in</b> (Profile) to earn XP, unlock content and appear on the leaderboards.');
  else if(d.local)lines.push(PORTAL?d.note||'':esc(d.note||''));
  else{lines.push(`+${m.xp||0} XP · Level ${m.level||'?'}${m.levelUp?' — <b>LEVEL UP!</b>':''}`);if(m.ach?.length)lines.push('Achievement: '+m.ach.join(', '));if(m.challenges?.length)lines.push('Challenge complete: '+m.challenges.join(', '));if(d.note)lines.push('<small>'+esc(d.note)+'</small>')}
  if(m.drift>0)lines.push(`Drift score (server): <b>${m.drift.toLocaleString()}</b>`);
  if(COMBAT_MODES.includes(md)&&!d.local)lines.push('<small>Combat modes count for combat rankings, not time records.</small>');
  $('rxp').innerHTML=lines.join('<br>');
  $('again').style.display=again?'':'none';
  if(trial){trial=null;buildGarage();buildChars()}   // a test drive lasts one race
  if(me?.place===1&&rows.length>1||m.wr||m.pb)ads.happy();
  const nl=trialOk()&&nextLockedCar();$('adtrial').style.display=nl?'':'none';
  if(nl)$('adtrial').innerHTML=`📺 TRY THE ${esc(CARS[nl].name).toUpperCase()} NEXT RACE`,$('adtrial').onclick=()=>offerTrial({kind:'car',id:nl},`Reach level ${CARS[nl].lvl} to drive it.`);
  show('hud','result');
  if(token)refreshProfile();
}
$('again').onclick=()=>{if(sess?.kind==='private'){state='menu';inLobby=true;show('lobby');if(net.lobby){H.lobby(net.lobby)}}else again?.()};

// ================= Account, profile, leaderboards =================
// Stay logged in: the saved token is only dropped when the server says it is no longer valid (401), never when the server is
// waking up, busy or unreachable; then we just try again a little later.
async function refreshProfile(tries=0){if(!token||PORTAL){profile=null;updChip();return}const r=await api('me',{token});
  if(r.profile){profile=r.profile;applyAccountPrefs(r.prefs)}else if(r.status===401){token=null;LS.set('token',null);profile=null}
  else if(tries<6)setTimeout(()=>refreshProfile(tries+1),5000*(tries+1));
  updChip();buildGarage();buildChars()}
// Account settings win over this device's; a brand-new account takes this device's settings
function applyAccountPrefs(p){if(!p){pushPrefs();return}const {name,...q}=p;Object.assign(prefs,q);LS.set('prefs',prefs);
  $('gfx').value=prefs.gfx;setQuality(prefs.gfx);$('trafsel').value=prefs.traffic;$('assistsel').value=prefs.assist||'auto';$('gassel').value=prefs.autogas||'auto';easyUI();$('camsel').value=prefs.cam;$('mus').value=prefs.mus;$('vol').value=prefs.vol;
  audio.setMusic(prefs.mus);audio.setVol(prefs.vol);if(prefs.keys&&Object.keys(prefs.keys).length)ctl.binds={...ctl.binds,...prefs.keys};
  if(state==='menu'){curMap=null;menuScene()}}
async function auth(kind){$('aerr').textContent='';const r=await api(kind,{method:'POST',body:{name:$('uname').value,pass:$('upass').value}});
  if(r.err)return $('aerr').textContent=r.err;token=r.token;LS.set('token',token);profile=r.profile;$('upass').value='';applyAccountPrefs(r.prefs);
  if(net.s)net.s.emit('hello',{token},x=>{netName=x.name});updChip();buildGarage();buildChars();renderProfile();news(`<b>WELCOME</b> ${esc(profile.name)}`)}
$('login').onclick=()=>auth('login');$('register').onclick=()=>auth('register');
$('logout').onclick=async()=>{await api('logout',{method:'POST',token});token=null;LS.set('token',null);profile=null;if(net.s)net.s.emit('hello',{name:prefs.name},x=>{netName=x.name});updChip();buildGarage();buildChars();renderProfile()};
$('gname').value=prefs.name;$('gname').onchange=e=>{prefs.name=e.target.value.replace(/[^A-Za-z0-9_ ]/g,'').slice(0,14);save();if(net.s&&!token)net.s.emit('hello',{name:prefs.name},x=>{netName=x.name;updChip()})};
function renderProfile(){
  $('auth').style.display=profile?'none':'';$('logout').style.display=profile?'':'none';$('fview').style.display=profile?'':'none';
  if(profile){$('flist').innerHTML=profile.friends.length?profile.friends.map(f=>`<span>${esc(f)} <a href="#" data-rm="${esc(f)}">✖</a></span>`).join(''):'<span class="off">No friends yet — add one by username.</span>';
    $('flist').querySelectorAll('[data-rm]').forEach(a=>a.onclick=e=>{e.preventDefault();friend(a.dataset.rm,true)})}
  if(!profile)return $('pview').innerHTML=online()?'':'<p class="tag">Accounts need the game server (npm start).</p>';
  const p=profile,pct=Math.round((p.xp-p.levelXp)/Math.max(1,p.nextXp-p.levelXp)*100);
  const cars=Object.values(CARS).map(c=>`<span class="${c.lvl<=p.level?'':'off'}">${c.name}</span>`).join(''),chars=Object.values(CHARS).map(c=>`<span class="${c.lvl<=p.level?'':'off'}">${c.name}</span>`).join('');
  $('pview').innerHTML=`<div class="phead"><b>${esc(p.name)}</b><span>LEVEL ${p.level}</span></div><div class="xpbar"><i style="width:${pct}%"></i></div><small>${p.xp} XP · ${p.nextXp-p.xp} to level ${p.level+1}</small>
   <div class="stats"><div><b>${p.races}</b>Races</div><div><b>${p.wins}</b>Online wins</div><div><b>${p.winRate}%</b>Win rate</div><div><b>${p.combatWins}</b>Combat wins</div><div><b>${p.hits}</b>Combat hits</div><div><b>${p.favCar||'—'}</b>Favourite car</div><div><b>${p.rating}</b>${p.tier} rating</div><div><b>${p.kos}</b>Arena KOs</div><div><b>${p.career.length}/${CAREER.length}</b>Career</div></div>
   <h3>Best times</h3><div class="besties">${Object.entries(MAPS).filter(([,m])=>!m.arena).map(([id,m])=>`<span>${m.name}<b>${fmt(p.best[id]?.time)}</b></span>`).join('')}</div>
   <h3>Unlocked</h3><div class="tags">${cars}</div><div class="tags">${chars}</div>
   <h3>Achievements</h3><div class="tags">${p.ach.length?p.ach.map(a=>`<span>${a}</span>`).join(''):'<span class="off">None yet — finish a race!</span>'}</div>`;
}
let bpage=1;
async function loadBoard(){
  const ty=$('btype').value,q={global:{type:'global'},combat:{type:'combat'},recent:{type:'recent'},champions:{type:'champions'},week:{type:'champions',period:'week'},month:{type:'champions',period:'month'},map:{type:'map',map:$('bmap').value},car:{type:'map',map:$('bmap').value,car:$('bcar').value},
    ranked:{type:'ranked'},drift:{type:'drift',map:$('bmap').value},friends:{type:'friends',map:$('bmap').value}}[ty];
  $('bmap').style.display=['map','car','drift','friends'].includes(ty)?'':'none';$('bcar').style.display=ty==='car'?'':'none';
  if(!online()){$('btable').innerHTML='<tr><td>Leaderboards need the game server (npm start).</td></tr>';return}
  const r=await api('board?'+new URLSearchParams({...q,page:bpage}),{token});if(r.err&&!r.rows?.length){$('btable').innerHTML=`<tr><td>${esc(r.err)}</td></tr>`;return}if(r.err){$('btable').innerHTML=`<tr><td>${esc(r.err)}</td></tr>`;return}
  bpage=r.page;$('bpage').textContent=`Page ${r.page} / ${r.pages}`;
  const d=t=>new Date(t).toLocaleDateString(),C=c=>CARS[c]?.name||c,Ch=c=>CHARS[c]?.name||c;
  const cols={global:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Level',x=>x.level],['XP',x=>x.xp],['Wins',x=>x.wins],['Races',x=>x.races]],
    combat:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Combat wins',x=>x.combatWins],['Arena KOs',x=>x.kos],['Hits',x=>x.hits]],
    ranked:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Rating',x=>x.rating],['Tier',x=>x.tier],['Ranked races',x=>x.games]],
    drift:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Drift score',x=>x.score.toLocaleString()],['Car',x=>C(x.car)],['Date',x=>d(x.at)]],
    friends:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Best time (map)',x=>fmt(x.time)],['Level',x=>x.level],['XP',x=>x.xp],['Rating',x=>x.rating]],
    map:[['#',x=>x.rank],['Player',x=>esc(x.name)],['Time',x=>fmt(x.time)],['Car',x=>C(x.car)],['Character',x=>Ch(x.char)],['Date',x=>d(x.at)]],
    champions:[['Map',x=>x.mapName],['Champion',x=>esc(x.name)],['Time',x=>fmt(x.time)],['Car',x=>C(x.car)],['Character',x=>Ch(x.char)],['Date',x=>d(x.at)]],
    recent:[['When',x=>new Date(x.at).toLocaleString()],['Record',x=>`<b class="rt">${x.type}</b>`],['Player',x=>esc(x.name)],['Map',x=>x.mapName],['Car',x=>C(x.car)],['Character',x=>Ch(x.char)],['Result',x=>x.score!=null?x.score.toLocaleString()+' pts':fmt(x.time)],['Previous',x=>x.prev?fmt(x.prev):x.prevScore?x.prevScore.toLocaleString():'—']]}[q.type];
  $('btable').innerHTML=`<tr>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr>`+(r.rows.length?r.rows.map(x=>`<tr class="${profile&&x.name===profile.name?'me':''}">${cols.map(c=>`<td>${c[1](x)}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${cols.length}">No entries yet. Log in and set the first one!</td></tr>`);
}
['btype','bmap','bcar'].forEach(id=>$(id).onchange=()=>{bpage=1;loadBoard()});
$('bprev').onclick=()=>{bpage=Math.max(1,bpage-1);loadBoard()};$('bnext').onclick=()=>{bpage++;loadBoard()};

// ================= Career, challenges, key bindings, friends =================
function careerDone(){return profile?profile.career||[]:LS.get('career',[])}
function renderCareer(){const done=careerDone();$('clist').innerHTML='';
  CAREER.forEach((ev,i)=>{const ok=done.includes(ev.id),open=i===0||done.includes(CAREER[i-1].id),m=MAPS[ev.map];
    const b=card($('clist'),`<b>${i+1}. ${ev.name}${ok?' ✔':open?'':' 🔒'}</b><small>${m.name} · ${MODES[ev.mode]}${ev.car?' · car: '+CARS[ev.car].name:''}${ev.bots?' · '+ev.bots+' AI':''}</small><p>${ev.desc}<br><span class="goal">Target: ${fmt(ev.time)}</span> · +${ev.xp} XP</p>`,
      ()=>startSolo(ev),false,!open);if(ok)b.classList.add('done');b.dataset.lock='Complete the previous event first.'})}
async function renderChal(){if(!token){$('chview').innerHTML='<p class="tag">Log in on the Profile screen to track daily and weekly challenges. Progress is counted by the server.</p>';return}
  const r=await api('challenges',{token});if(r.err){$('chview').innerHTML=`<p class="tag">${esc(r.err)}</p>`;return}
  const row=c=>`<div class="chrow ${c.done?'done':''}"><span>${c.txt} <small>+${c.xp} XP</small></span><div class="xpbar"><i style="width:${c.prog/c.goal*100}%"></i></div><span>${c.done?'<b>DONE</b>':c.prog.toLocaleString()+'/'+c.goal.toLocaleString()}</span></div>`;
  $('chview').innerHTML=`<h3 class="sub">DAILY</h3>${r.daily.map(row).join('')}<h3 class="sub">WEEKLY</h3>${r.weekly.map(row).join('')}<p class="tag small">Daily reset in ${Math.ceil(r.resetsIn.day/36e5)} h</p>`}
const keyName=c=>c?c.replace(/^Key|^Digit/,'').replace('Arrow','↑').replace('ShiftLeft','L-Shift').replace('ShiftRight','R-Shift'):'—';
function renderKeys(){$('keylist').innerHTML='';
  for(const[a,nm]of Object.entries(KEY_NAMES)){const l=document.createElement('span');l.className='tag';l.textContent=nm;const b=document.createElement('button');b.className='btn';b.textContent=(ctl.binds[a]||[]).map(keyName).join(' / ');
    b.onclick=()=>{b.textContent='Press a key…';ctl.capture=code=>{if(code!=='Escape'||a==='pause'){for(const k in ctl.binds)if(k!==a)ctl.binds[k]=ctl.binds[k].filter(x=>x!==code);ctl.binds[a]=[code];prefs.keys={...ctl.binds};save()}renderKeys()}};
    $('keylist').append(l,b)}}
$('keyreset').onclick=()=>{ctl.binds={...DEFAULT_KEYS};prefs.keys={};save();renderKeys()};
async function friend(name,remove){const r=await api('friends',{method:'POST',token,body:{name,remove}});$('ferr').textContent=r.err||'';if(r.profile){profile=r.profile;renderProfile()}}
$('fadd').onclick=()=>{friend($('fname').value.trim());$('fname').value=''};

// ================= HUD =================
const ABK=['ability','emp','shk','shd','rep'];
function buildAbil(){const c=CHARS[meR.char];$('abil').innerHTML=sess.mode==='combat'?ABK.map(k=>`<div class="ab" id="ab_${k}"><b>${k==='ability'?'E':COMBAT[k].key}</b><span>${k==='ability'?c.ab:COMBAT[k].name}</span><i></i></div>`).join(''):''}
function hud(){
  const sp=Math.hypot(S.vx,S.vz),fw=S.vx*Math.sin(S.h)+S.vz*Math.cos(S.h),c=meR.cfg,f=clamp(fw/c.vmax,0,1.3),g=fw<-1?'R':Math.min(6,1+Math.floor(f*5.5));
  $('spd').textContent=Math.round(sp*3.6);$('gear').textContent=g;$('rpm').style.width=(g==='R'?40:g===6?Math.min(100,60+f*40):((f*5.5)%1)*70+30)+'%';
  $('nit').style.width=S.nit+'%';$('hp').style.width=S.hp+'%';$('hp').style.background=S.hp<35?'#ff3b1a':S.hp<65?'#ffb347':'#4ade80';
  $('drift').style.opacity=S.drift?1:0;
  $('speedlines').style.opacity=Math.min(1,Math.max(0,sp/c.vmax-.75)*(S.boost?4:2.5));
  if(state==='roam'){$('time').textContent='FREE ROAM';$('cp').textContent=`${racers.length} driver${racers.length>1?'s':''} here · Esc for menu`;drawMini();return}
  const md=sess.mode,arena=md==='arena';
  $('time').textContent=arena?fmt(Math.max(0,ARENA.time-S.time)):fmt(S.time);$('cp').textContent=arena?`SCORE ${meR.score} · KOs ${meR.kos}`:`CP ${S.nextCp}/${track.cps.length}`;
  $('dist').textContent=arena?'—':Math.max(0,Math.ceil(track.L-S.total));
  const st=arena?[...racers].sort((a,b)=>b.score-a.score):[...racers].sort((a,b)=>(a.fin??1e9)-(b.fin??1e9)||(a.out?1:0)-(b.out?1:0)||prog(b)-prog(a)),myPos=st.indexOf(meR)+1;
  $('rank').textContent=racers.length>1?`${myPos}/${racers.length}`:'';
  $('plist2').innerHTML=racers.length>1?st.map((r,i)=>`<div class="${r===meR?'me':''}${r.out?' out':''}"><i style="background:${md==='team'?TEAMC[r.team]:CHARS[r.char].col}"></i>${i+1}. ${r===meR?'YOU':esc(r.name)}${arena?' · '+r.score:''}${r.out?' ✖':''}</div>`).join(''):'';
  let ban='';
  if(md==='team'){const pts=[0,0];st.forEach((r,i)=>pts[r.team]+=TEAM_PTS[i]||0);ban=`<span class="team0">RED ${pts[0]}</span> — <span class="team1">BLUE ${pts[1]}</span> · you are ${meR.team?'<span class=team1>BLUE</span>':'<span class=team0>RED</span>'}`}
  if(md==='survival'&&state==='racing'&&!meR.out){const act=racers.filter(r=>r.fin==null&&!r.out).length;if(act>1)ban=`NEXT ELIMINATION IN ${Math.max(0,Math.ceil(SURVIVAL.first+elimN*SURVIVAL.every-S.time))} s · ${act} left`}
  if(trafficM.length&&!ban&&state==='racing'&&S.time<6)ban='Watch out for traffic!';
  if(track.sc&&!ban&&state==='racing'&&S.time<6)ban='This map has a dirt SHORTCUT — look for the yellow sign';
  $('banner').innerHTML=ban;$('dpts').textContent=Math.round(S.dp).toLocaleString();
  if(sess.mode==='combat'){const s=S;for(const k of ABK){const el=$('ab_'+k);if(!el)continue;const left=k==='ability'?s.ab.cd:s.cd[k],act=k==='ability'?s.ab.t>0:k==='shd'?s.shield>0:false;
    el.className='ab'+(s.emp>0?' off':act?' act':left>0?' cd':' ready');el.querySelector('i').textContent=s.emp>0?'EMP':act?'ON':left>0?Math.ceil(left)+'s':'READY'
    const tb=document.querySelectorAll('#touch .cmb button');if(tb.length){const map={q:'emp',f:'shk',s:'shd',c:'rep',a:'ability'},lab={emp:'EMP',shk:'SHK',shd:'SHD',rep:'REP',ability:'ABL'};
      tb.forEach(b=>{const k=map[b.dataset.k],left=k==='ability'?s.ab.cd:s.cd[k],act=k==='ability'?s.ab.t>0:k==='shd'&&s.shield>0;b.className=s.emp>0?'cd':act?'act':left>0?'cd':'ready';
        const t=lab[k]+(left>0&&!act?'\n'+Math.ceil(left):'');if(b.textContent!==t)b.textContent=t})}}}
  drawMini();
}

// ================= Main loop =================
window.fgwfPlayState = () => ['racing','roam'].includes(state)?paused?'hold':'on':'off';
function loop(now){
  requestAnimationFrame(loop);
  const dtAll=Math.min((now-prev)/1000,.2),steps=Math.ceil(dtAll/.034)||1;let dt=dtAll/steps;prev=now;const inp=ctl.read(menuOpen());   // small fixed steps keep game time = real time on slow devices
  if(!track||!meR){post.render(scene,cam,dtAll);return}
  const act=!paused&&['countdown','racing','roam'].includes(state);if(act!==wasActive){wasActive=act;act?ads.gameplayStart():ads.gameplayStop()}
  if(state==='countdown'&&!paused){cd-=dtAll;const n=Math.ceil(cd);if(n!==lastN){lastN=n;audio.beep(n>0?440:880,.25)}$('count').textContent=n>0?n:'GO!';
    if(cd<=0){state='racing';setTimeout(()=>{if(state!=='countdown')$('count').textContent=''},800)}}
  const sim=!paused&&['racing','roam','finished','countdown'].includes(state);
  for(let stp=0;stp<steps;stp++)if(sim){
    for(const r of racers){if(r.remote)continue;let i=IDLE;
      if((state==='racing'||state==='roam')&&r.fin==null&&!r.out)i=r.me?(window.__ad?.auto===true?aiInput(r,dt):easyInput(r,inp)):r.bot?aiInput(r,dt):IDLE;
      r.lastInp=i;drive(r,i,dt)}
    collide();
    if(state==='racing'&&sess.mode==='survival'&&!(sess.online&&sess.kind!=='solo')){   // offline / solo survival: eliminate the last driver every 20 s
      const next=SURVIVAL.first+elimN*SURVIVAL.every;if(S.time>=next){const act=racers.filter(r=>r.fin==null&&!r.out);if(act.length>1){const last=act.sort((a,b)=>prog(a)-prog(b))[0];eliminate(last)}else elimN++}}
  }
  // Traffic: deterministic positions from the race clock
  if(trafficM.length){const tc=state==='racing'||state==='finished'?S.time+3:now/1000;traffic=trafficAt(track,MAPS[curMap],tc,traffic);
    traffic.forEach((c,k)=>{const m=trafficM[k];m.position.set(c.x,c.y,c.z);m.rotation.y=c.h;m.userData.wheels.forEach(w=>w.rotation.x+=dt*25)})}
  dt=dtAll;
  // Move car models
  const q=Math.min(1,dt*12);
  for(const r of racers){const m=r.mesh,u=m.userData;
    if(r.remote){const t=r.t;m.position.x+=(t.x-m.position.x)*q;m.position.z+=(t.z-m.position.z)*q;
      m.position.y+=(P[((Math.round(t.tot/seg)%N)+N)%N].y-m.position.y)*q;m.rotation.y+=ANG(t.h-m.rotation.y)*q;
      u.flames.forEach(f=>{f.visible=!!(t.f&1);f.scale.set(1,.7+Math.random()*.6,1)});u.shield.visible=!!(t.f&6);u.shield.material.color.set(t.f&4?0x8b5cf6:0x66ccff);
      u.wheels.forEach(w=>w.rotation.x+=dt*20);if(u.tag){const dd=cam.position.distanceTo(m.position),k=clamp(dd*.045,.55,2.2);u.tag.scale.set(4*k,k,1)}continue}
    const s=r.s;s.y+=((s.inSc?s.scY:P[s.last].y)-s.y)*Math.min(1,dt*10);m.position.set(s.x,s.y,s.z);m.rotation.y=s.h;if(r.out){m.visible=false;continue}
    u.body.rotation.z+=(clamp(-s.lat*.012,-.09,.09)-u.body.rotation.z)*Math.min(1,dt*8);u.body.rotation.x+=(clamp(-s.ax*.0035,-.06,.06)-u.body.rotation.x)*Math.min(1,dt*8);   // suspension feel
    const fw=s.vx*Math.sin(s.h)+s.vz*Math.cos(s.h);u.wheels.forEach(w=>w.rotation.x+=fw*dt/.48);
    const blz=r.s.ab.t>0&&r.char==='blaze';u.flames.forEach(f=>{f.visible=(s.boost||blz)&&state!=='countdown';f.scale.set(1,.7+Math.random()*.6,1)});
    u.shield.visible=s.shield>0||s.cloak>0;u.shield.material.color.set(s.cloak>0?0x8b5cf6:0x66ccff);
    u.tl.emissiveIntensity=r.lastInp.brake>0.6?4:.8;if(u.tag){const dd=cam.position.distanceTo(m.position),k=clamp(dd*.045,.55,2.2);u.tag.scale.set(4*k,k,1)}
    const sp=Math.hypot(s.vx,s.vz);r.pt+=dt;
    if(r.pt>.05&&dist(r,meR)<90&&sp>8){r.pt=0;const bx=s.x-Math.sin(s.h)*2.2,bz=s.z-Math.cos(s.h)*2.2;
      if(s.drift)puff(bx,s.y+.4,bz,0xdddddd,(Math.random()-.5)*2,1.2,(Math.random()-.5)*2,.9,1.6,.4);            // tyre smoke
      if(wp.wet>.3&&sp>20)puff(bx,s.y+.3,bz,partType==='snow'?0xffffff:0xb9d4ff,(Math.random()-.5)*3,2,(Math.random()-.5)*3,.5,1.1,.35);   // spray
      if(partType==='sand'&&sp>15)puff(bx,s.y+.3,bz,0xd9a066,(Math.random()-.5)*3,1,(Math.random()-.5)*3,.7,1.4,.3)}}   // dust
  if(sim&&meR.s.drift&&Math.hypot(S.vx,S.vz)>8&&state==='racing'&&Math.random()<.01)audio.beep(80,.05,'square',.02);
  audio.engine(Math.hypot(S.vx,S.vz)/meR.cfg.vmax||0,state!=='menu'&&state!=='loading',S.drift);
  updateWeather(dt);updateFx(dt);track.follow(S.x,S.z);track.tick(now/1000);track.real?.update(cam.position,now);WIND.uTime.value+=dt;
  post.mirror.y=(S.inSc?S.scY:P[S.last].y)+.03;   // reflection plane follows the road height under the player
  if(sess?.online&&(state==='racing'||state==='roam'||state==='finished')&&now-lastSend>66){lastSend=now;
    net.s.emit('st',{x:S.x,z:S.z,h:S.h,f:(S.boost||(S.ab.t>0&&meR.char==='blaze')?1:0)|(S.shield>0?2:0)|(S.cloak>0?4:0)})}
  // Camera
  const sp=Math.hypot(S.vx,S.vz);
  if(state==='menu'){const a=now/4500,rad=['garage','chars'].some(id=>$(id).classList.contains('on'))?6.5:9;cam.position.set(S.x+Math.cos(a)*rad,2.6+S.y,S.z+Math.sin(a)*rad);cam.lookAt(S.x,1+S.y,S.z);cam.fov=62}
  else if(prefs.cam==='hood'){const fx=Math.sin(S.h),fz=Math.cos(S.h);cam.position.set(S.x+fx*.4,S.y+1.45,S.z+fz*.4);cam.lookAt(S.x+fx*30,S.y+1.2,S.z+fz*30);cam.fov+=((68+sp/meR.cfg.vmax*12+(S.boost?8:0))-cam.fov)*Math.min(1,dt*4)}
  else{camH+=ANG(S.h-camH)*Math.min(1,dt*4);
    cam.position.lerp(new THREE.Vector3(S.x-Math.sin(camH)*10,4.6+S.y,S.z-Math.cos(camH)*10),Math.min(1,dt*8));
    shake=Math.max(0,shake-dt*2.5);cam.position.x+=(Math.random()-.5)*shake;cam.position.y+=(Math.random()-.5)*shake*.6;
    cam.lookAt(S.x+Math.sin(S.h)*7,1.4+S.y,S.z+Math.cos(S.h)*7);
    cam.fov+=((60+sp/meR.cfg.vmax*16+(S.boost?10:0))-cam.fov)*Math.min(1,dt*4)}
  cam.updateProjectionMatrix();
  if(state!=='menu'&&state!=='loading')hud();else $('speedlines').style.opacity=0;
  post.render(scene,cam,dt);
}
const padMsg=()=>{$('pad').textContent=ctl.padId?'🎮 Controller connected: '+ctl.padId.slice(0,40)+' — D-pad/stick to move, A select, B back':'';if(ctl.padId&&state==='menu')document.querySelector('#menu .btn.big')?.focus()};
addEventListener('gamepadconnected',()=>setTimeout(padMsg,100));addEventListener('gamepaddisconnected',()=>$('pad').textContent='');
if(new URLSearchParams(location.search).has('autotest'))api('config').then(c=>{if(c.test)window.__ad=makeTestHook()});   // only on a server started with ACHOTA_TEST=1
const makeTestHook=()=>({auto:false,post,VOL,cam,get track(){return track},net,get state(){return state},get me(){return meR&&{total:S.total,time:S.time,fin:meR.fin,hp:S.hp}},racers:()=>racers.map(r=>({name:r.name,bot:!!r.bot,remote:!!r.remote,fin:r.fin,out:r.out,score:r.score,tot:Math.round(prog(r))})),ctl});

let wasActive=false;
ads.hooks.mute=on=>audio.mute(on);
ads.init().then(()=>{if(pgMode()&&pgSupported())document.body.classList.add('pgmp');   // Playgama: quick match + private rooms through Bridge Multiplayer
  if(ads.device){document.body.classList.add('sdkdev');document.body.classList.toggle('touchui',ads.device!=='desktop')}});
if(PORTAL){const pb=document.querySelector('#menu [data-go=play]');pb.removeAttribute('data-go');pb.textContent='RACE NOW';
  pb.onclick=()=>{audio.init();audio.sfx('ui');startSolo()};
  const setup=document.createElement('button');setup.className='btn';setup.dataset.go='play';setup.textContent='RACE SETUP';pb.after(setup);
  setup.addEventListener('click',()=>{audio.init();audio.sfx('ui');show('play')})}
setQuality(prefs.gfx);buildGarage();buildChars();menuScene();updChip();sel();ensureNet();refreshProfile();easyUI();
requestAnimationFrame(t=>{loop(t);ads.loadingStop()});
