// ACHOTA DRIVES server: serves the game files, the account/leaderboard API, and runs every online race.
// The SERVER decides progress, checkpoints, finish times, combat hits, KOs, eliminations, drift scores and records.
// Clients only send their position and button presses, so a modified browser cannot simply submit a fake result.
import http from 'http';import fs from 'fs';import path from 'path';import crypto from 'crypto';import {fileURLToPath} from 'url';import {Server} from 'socket.io';
import {MAPS,computeTrack,gridPos,scProject,nearestIdx} from './trackdata.js';import {CARS,carCfg} from './cars.js';
import {CHARS,COMBAT,MODES,COMBAT_MODES,ARENA,SURVIVAL,TEAM_PTS,HELMETS,CAREER,levelOf} from './characters.js';
import * as DB from './db.js';

const root=path.dirname(fileURLToPath(import.meta.url)),port=process.env.PORT||3000;
const OPT={wx:['map','clear','cloudy','rain','heavy','fog','snow','sand','auto'],tod:['map','morning','day','sunset','night'],mode:['classic','combat','arena','team','survival']};
const MAXP=5,QUICK_WAIT=(+process.env.QUICK_WAIT_SECONDS||25)*1000,RECONNECT_GRACE=20000;
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.json':'application/json'};
const BINARY=new Set(['.glb']);   // 3D models: no charset, cache for a day
const HIDDEN=new Set(['server.js','db.js']);
const RACE_MAPS=Object.keys(MAPS).filter(m=>!MAPS[m].arena);
const ANG=a=>Math.atan2(Math.sin(a),Math.cos(a));

// ---------- HTTP: static files + JSON API ----------
const tries=new Map();   // simple login/register rate limit: 20 per minute per IP
const limited=ip=>{const now=Date.now(),t=(tries.get(ip)||[]).filter(x=>now-x<60000);t.push(now);tries.set(ip,t);return t.length>20};
const json=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
const readBody=req=>new Promise(ok=>{let d='';req.on('data',c=>{d+=c;if(d.length>1e4)req.destroy()});req.on('end',()=>{try{ok(JSON.parse(d||'{}'))}catch{ok({})}});req.on('error',()=>ok({}))});
const bearer=req=>(req.headers.authorization||'').replace(/^Bearer\s+/,'');
async function api(req,res,url){
  {res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}}   // portal builds call the API from another domain (tokens, no cookies)
  const ip=(req.headers['x-forwarded-for']||'').split(',')[0]||req.socket.remoteAddress,q=url.searchParams,me=DB.userByToken(bearer(req));
  if(req.method==='POST'&&(url.pathname==='/api/register'||url.pathname==='/api/login')){
    if(limited(ip))return json(res,429,{err:'Too many attempts. Wait a minute.'});
    const b=await readBody(req),r=url.pathname==='/api/register'?DB.register(b.name,b.pass):DB.login(b.name,b.pass);
    return json(res,r.err?400:200,r);
  }
  if(req.method==='POST'&&url.pathname==='/api/logout'){DB.logout(bearer(req));return json(res,200,{ok:1})}
  if(req.method==='POST'&&url.pathname==='/api/friends'){if(!me)return json(res,401,{err:'Log in first'});const b=await readBody(req),r=DB.setFriend(me,b.name,!!b.remove);return json(res,r.err?400:200,{...r,profile:DB.profile(me.name)})}
  if(url.pathname==='/api/health')return json(res,200,{ok:1,rooms:rooms.size,players:io.engine.clientsCount,storage:DB.storageKind()});
  if(req.method==='POST'&&url.pathname==='/api/prefs'){if(!me)return json(res,401,{err:'Not logged in'});const b=await readBody(req),r=DB.setPrefs(me,b.prefs);return json(res,r.err?400:200,r)}
  if(url.pathname==='/api/config')return json(res,200,{test:process.env.ACHOTA_TEST==='1'});   // test tools only when the server owner enables them
  if(url.pathname==='/api/me')return me?json(res,200,{profile:DB.profile(me.name),prefs:DB.getPrefs(me)}):json(res,401,{err:'Not logged in'});
  if(url.pathname==='/api/challenges')return me?json(res,200,DB.challenges(me)):json(res,401,{err:'Log in to track challenges'});
  if(url.pathname==='/api/profile'){const p=DB.profile(q.get('name'));return p?json(res,200,{profile:p}):json(res,404,{err:'No such player'})}
  if(url.pathname==='/api/board')return json(res,200,DB.board({type:q.get('type'),map:q.get('map'),car:q.get('car')||null,period:q.get('period'),p:+q.get('page')||1,me}));
  json(res,404,{err:'Unknown API'});
}
const srv=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname.startsWith('/api/'))return api(req,res,url).catch(e=>{console.error(e);json(res,500,{err:'Server error'})});
  let p=decodeURIComponent(url.pathname);if(p.endsWith('/'))p+='index.html';
  const f=path.normalize(path.join(root,p));
  if(!f.startsWith(root+path.sep)||!types[path.extname(f)]||HIDDEN.has(path.basename(f))){res.writeHead(404);return res.end('Not found')}
  fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}
    const ext=path.extname(f);res.writeHead(200,BINARY.has(ext)?{'Content-Type':types[ext],'Cache-Control':'public, max-age=86400','Access-Control-Allow-Origin':'*'}:{'Content-Type':types[ext]+'; charset=utf-8'});res.end(d)});
});

// ---------- Rooms ----------
const io=new Server(srv,{cors:{origin:'*'}}),   // portal builds (e.g. Playgama) connect from their own domain
  rooms=new Map(),tracks={},tr=id=>tracks[id]??=computeTrack(MAPS[id]);
const rid=()=>crypto.randomBytes(9).toString('base64url');
const newCode=()=>{let c;do c=Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');while(rooms.has(c));return c};
const col=v=>Number.isInteger(v)&&v>=0&&v<=0xffffff?v:null;
function loadout(l,lvl){l=l||{};
  const car=CARS[l.car]&&CARS[l.car].lvl<=lvl?l.car:'comet',char=CHARS[l.char]&&CHARS[l.char].lvl<=lvl?l.char:'blaze',helmet=HELMETS[l.helmet]&&HELMETS[l.helmet].lvl<=lvl?l.helmet:'std';
  return{car,char,helmet,paint:col(l.paint),rim:col(l.rim)??0xdddddd,wing:!!l.wing}}
const pubP=p=>({id:p.pid,name:p.name,guest:!p.user,car:p.car,char:p.char,helmet:p.helmet,paint:p.paint,rim:p.rim,wing:p.wing,ready:p.ready,slot:p.slot,team:p.team,dc:!!p.dc,out:!!p.out});
const pub=r=>({code:r.code,kind:r.kind,map:r.map,host:r.host,opt:r.opt,state:r.state,max:MAXP,players:[...r.players.values()].map(pubP)});
const sync=r=>io.to(r.code).emit('lobby',pub(r));
const sockOf=p=>p.sock&&io.sockets.sockets.get(p.sock);
const score=p=>p.kos*ARENA.ko+p.hits;

function joinRoom(s,r,lo){
  const d=s.data,p={pid:rid(),key:rid(),sock:s.id,name:d.name,user:d.user,...loadout(lo,d.lvl),ready:false,slot:r.players.size,team:r.players.size%2,loaded:false,dc:null,cd:{}};
  r.players.set(p.pid,p);s.join(r.code);d.room=r.code;d.pid=p.pid;if(!r.host)r.host=p.pid;
  if(r.kind==='roam'){p.slot=r.players.size-1;place(r,p)}
  return p;
}
function removePlayer(r,p){
  r.players.delete(p.pid);clearTimeout(p.dcT);const s=sockOf(p);if(s){s.leave(r.code);s.data.room=null;s.data.pid=null}
  if(!r.players.size){stopTimers(r);rooms.delete(r.code);return}
  if(r.host===p.pid)r.host=[...r.players.keys()][0];
  io.to(r.code).emit('left',{id:p.pid,name:p.name});
  if(r.kind==='roam')return io.to(r.code).emit('roster',pub(r).players);
  if(r.state==='lobby'){if(r.kind==='private'){r.players.forEach(x=>x.ready=false);sync(r)}else mmStatus(r)}
  else if(r.state==='loading')maybeCountdown(r);
  else if(r.state==='racing')checkEnd(r);
}
function stopTimers(r){clearTimeout(r.t);clearTimeout(r.tmax);clearInterval(r.mmI);clearInterval(r.elimI);clearTimeout(r.elimT)}
function leave(s){const r=rooms.get(s.data.room),p=r?.players.get(s.data.pid);if(r&&p)removePlayer(r,p);s.data.room=null;s.data.pid=null}
function place(r,p){const g=gridPos(tr(r.map),p.slot);
  Object.assign(p,{x:g.x,z:g.z,last:g.i,total:g.total,nextCp:0,fin:null,place:0,lt:Date.now(),hits:0,kos:0,hp:100,drift:0,out:false,outAt:0,inSc:false,cd:{},shieldU:0,cloakU:0,empU:0,team:p.slot%2})}

// Race flow: lobby -> loading (everyone loads the map) -> countdown (3 s) -> racing -> results
function beginLoading(r){
  clearInterval(r.mmI);r.state='loading';[...r.players.values()].forEach((p,i)=>{p.slot=i;p.loaded=false;place(r,p)});
  io.to(r.code).emit('load',pub(r));r.t=setTimeout(()=>countdown(r),15000);   // slow devices get 15 s, then the race starts anyway
}
function maybeCountdown(r){if(r.state==='loading'&&[...r.players.values()].every(p=>p.loaded||p.dc))countdown(r)}
function countdown(r){
  if(r.state!=='loading')return;clearTimeout(r.t);r.state='countdown';r.t0=Date.now()+3000;r.elims=0;
  r.players.forEach(p=>place(r,p));io.to(r.code).emit('go',{delay:3000});
  r.t=setTimeout(()=>{r.state='racing';r.players.forEach(p=>p.lt=r.t0)},3000);
  const limit=r.opt.mode==='arena'?ARENA.time*1000+3000:tr(r.map).L/6*1000+60000;   // arena: fixed time; races: safety limit
  r.tmax=setTimeout(()=>endRace(r,r.opt.mode==='arena'?null:'time limit'),limit);
  if(r.opt.mode==='survival'&&r.players.size>1){r.elimT=setTimeout(()=>{eliminate(r);r.elimI=setInterval(()=>eliminate(r),SURVIVAL.every*1000)},3000+SURVIVAL.first*1000)}
}
const active=r=>[...r.players.values()].filter(p=>p.fin==null&&!p.out&&!p.dc);
function eliminate(r){
  if(r.state!=='racing')return;const a=active(r);if(a.length<2)return checkEnd(r);
  const last=a.sort((x,y)=>x.total-y.total)[0];last.out=true;last.outAt=++r.elims;
  io.to(r.code).emit('elim',{id:last.pid,name:last.name,left:a.length-1,n:r.elims});checkEnd(r);
}
function checkEnd(r){
  if(r.state!=='racing')return;const all=[...r.players.values()];
  if(all.every(x=>x.fin!=null||x.dc||x.out))return endRace(r);
  if(r.opt.mode==='survival'&&all.length>1&&active(r).length===1&&!all.some(x=>x.fin!=null))return endRace(r,'last driver standing');
}
function endRace(r,note){
  if(r.state!=='racing'&&r.state!=='countdown')return;
  stopTimers(r);const mode=r.opt.mode,solo=r.kind==='solo';if(process.env.DEBUG)console.log('endRace',r.code,note,[...r.players.values()].map(p=>[p.name,p.fin,Math.round(p.total),p.nextCp]));
  let list=[...r.players.values()];
  if(mode==='arena')list.sort((a,b)=>score(b)-score(a)||b.kos-a.kos);
  else list.sort((a,b)=>(a.fin??1e9)-(b.fin??1e9)||(a.out?1:0)-(b.out?1:0)||(b.out&&a.out?b.outAt-a.outAt:0)||b.total-a.total);
  const n=list.length,teams=[0,0];
  if(mode==='team')list.forEach((p,i)=>teams[p.team]+=TEAM_PTS[i]||0);
  const winTeam=teams[0]===teams[1]?-1:teams[0]>teams[1]?0:1;
  const ranked=r.kind==='ranked'?DB.applyRanked(list.map(p=>p.user?DB.userByName(p.user):null)):[];
  const res=list.map((p,i)=>({id:p.pid,name:p.name,car:p.car,char:p.char,time:p.fin,place:i+1,team:p.team,score:score(p),kos:p.kos,hits:p.hits,out:p.out}));
  const career=r.opt.career?CAREER.find(c=>c.id===r.opt.career):null;
  for(const [i,p] of list.entries()){
    const u=p.user?DB.userByName(p.user):null,won=mode==='team'?p.team===winTeam:i===0&&(mode!=='survival'||!p.out);
    const mine=DB.recordRace({user:u,map:r.map,car:p.car,char:p.char,mode,time:mode==='arena'?0:p.fin,
      place:i+1,players:n,hits:p.hits,kos:p.kos,solo,won,total:p.total,drift:p.drift,career});
    if(ranked[i])mine.rating=ranked[i];
    if(mine.wr)io.emit('news',{name:p.name,map:MAPS[r.map].name,car:CARS[p.car].name,char:CHARS[p.char].name,time:p.fin,prev:mine.wr.prev});
    sockOf(p)?.emit('results',{res,note,solo,mine,guest:!u,mode,teams:mode==='team'?{pts:teams,win:winTeam}:null,kind:r.kind});
  }
  if(r.kind==='private'){r.state='lobby';r.players.forEach(p=>{p.ready=false;if(p.dc)removePlayer(r,p)});if(rooms.has(r.code))sync(r)}
  else{for(const p of [...r.players.values()]){const s=sockOf(p);if(s){s.leave(r.code);s.data.room=null}}rooms.delete(r.code)}
}
function mmStatus(r){io.to(r.code).emit('mm',{players:pub(r).players,left:Math.max(0,Math.ceil((r.deadline-Date.now())/1000)),mode:r.opt.mode,map:r.map,kind:r.kind})}

// ---------- Combat (server decides who gets hit) ----------
function attack(r,p,k){
  const now=Date.now(),C=k==='abl'?CHARS[p.char]:COMBAT[k],mode=r.opt.mode,arena=mode==='arena';
  if(!C||!COMBAT_MODES.includes(mode)||r.state!=='racing'||p.fin!=null||p.out)return;
  if(now<p.empU||now-(p.cd[k]||0)<C.cd*1000*(arena?.5:1)-400)return;   // disabled or still cooling down
  p.cd[k]=now;
  const others=[...r.players.values()].filter(o=>o!==p&&o.fin==null&&!o.dc&&!o.out&&!(mode==='team'&&o.team===p.team)),dist=o=>Math.hypot(o.x-p.x,o.z-p.z),fx={k,id:p.pid,x:p.x,z:p.z};
  let targets=[],type=null,dur=0;
  if(k==='abl'){
    if(p.char==='titan')p.shieldU=now+C.dur*1000;
    if(p.char==='shadow')p.cloakU=now+C.dur*1000;
    if(p.char==='volt'){targets=others.filter(o=>dist(o)<C.range&&now>=o.cloakU);type='overload';dur=C.eff}
    fx.k=p.char;
  }else if(k==='shd')p.shieldU=now+C.dur*1000;
  else if(k==='rep')p.hp=Math.min(100,p.hp+C.amt);
  else if(k==='shk'){targets=others.filter(o=>dist(o)<C.range&&now>=o.cloakU);type='slow';dur=C.dur}
  else if(k==='emp'){const t=others.filter(o=>(arena||o.total>p.total-5)&&dist(o)<C.range&&now>=o.cloakU).sort((a,b)=>dist(a)-dist(b))[0];if(t){targets=[t];type='emp';dur=C.dur}}
  io.to(r.code).emit('fx',fx);
  let hit=0,blocked=0;
  for(const o of targets){
    if(now<o.shieldU){blocked++;sockOf(o)?.emit('hit',{type,from:p.name,blocked:true});continue}
    hit++;if(type==='emp'||type==='overload')o.empU=now+dur*1000;
    let ko=false;if(arena){o.hp-=ARENA.dmg[type];if(o.hp<=0){ko=true;o.hp=100;p.kos++;o.shieldU=now+2000}}
    sockOf(o)?.emit('hit',{type,from:p.name,dur,hp:arena?o.hp:undefined,ko});
    if(ko)io.to(r.code).emit('ko',{id:o.pid,name:o.name,by:p.pid,byName:p.name});
  }
  p.hits+=hit;if(targets.length)sockOf(p)?.emit('atkres',{k,hit,blocked});
  if(arena&&hit)io.to(r.code).emit('score',[...r.players.values()].map(x=>({id:x.pid,s:score(x),kos:x.kos})));
}

// ---------- Socket events ----------
io.on('connection',s=>{
  s.data={name:'Guest'+crypto.randomInt(1000,9999),user:null,lvl:1,room:null,pid:null,lastSt:0};
  const room=()=>rooms.get(s.data.room),me=()=>room()?.players.get(s.data.pid);
  s.on('hello',(o,cb)=>{o=o||{};const u=DB.userByToken(o.token);
    if(u){s.data.user=u.name.toLowerCase();s.data.name=u.name;s.data.lvl=levelOf(u.xp)}
    else{s.data.user=null;s.data.lvl=1;const n=String(o.name||'').replace(/[^A-Za-z0-9_ ]/g,'').trim().slice(0,14);if(n)s.data.name=n}
    cb?.({name:s.data.name,lvl:s.data.lvl,user:!!u,badToken:!!o.token&&!u})});
  s.on('create',(lo,cb)=>{leave(s);const r={code:newCode(),kind:'private',map:'sunset',opt:{wx:'map',tod:'map',mode:'classic'},players:new Map(),host:null,state:'lobby'};
    rooms.set(r.code,r);const p=joinRoom(s,r,lo);cb?.({ok:1,code:r.code,id:p.pid,key:p.key});sync(r)});
  s.on('join',(c,lo,cb)=>{const r=rooms.get(String(c||'').toUpperCase().trim());
    if(!r||r.kind!=='private')return cb?.({err:'Room not found'});if(r.players.size>=MAXP)return cb?.({err:'Room is full (5 players)'});
    if(r.state!=='lobby')return cb?.({err:'Race in progress, try again shortly'});
    leave(s);const p=joinRoom(s,r,lo);cb?.({ok:1,code:r.code,id:p.pid,key:p.key});sync(r)});
  // Quick match + Ranked match share the same queue logic. Ranked: logged-in players only, classic racing, rating changes.
  s.on('quick',(o,cb)=>{o=o||{};const kind=o.ranked?'ranked':'quick';
    if(kind==='ranked'&&!s.data.user)return cb?.({err:'Ranked matches need an account. Log in on the Profile screen.'});
    leave(s);const mode=kind==='ranked'?'classic':OPT.mode.includes(o.mode)?o.mode:'classic';
    let r=[...rooms.values()].find(x=>x.kind===kind&&x.state==='lobby'&&x.opt.mode===mode&&x.players.size<MAXP);
    if(!r){r={code:newCode(),kind,map:mode==='arena'?'arena':RACE_MAPS[crypto.randomInt(RACE_MAPS.length)],opt:{wx:'map',tod:'map',mode},players:new Map(),host:null,state:'lobby',deadline:Date.now()+QUICK_WAIT};
      rooms.set(r.code,r);
      r.mmI=setInterval(()=>{if(!rooms.has(r.code))return clearInterval(r.mmI);mmStatus(r);
        if(Date.now()>=r.deadline){if(r.players.size>=2)beginLoading(r);
          else{clearInterval(r.mmI);for(const p of [...r.players.values()]){sockOf(p)?.emit('alone');removePlayer(r,p)}}}},1000)}
    const p=joinRoom(s,r,o.loadout);cb?.({ok:1,code:r.code,id:p.pid,key:p.key});mmStatus(r);if(r.players.size>=MAXP)beginLoading(r)});
  s.on('solo',(o,cb)=>{o=o||{};leave(s);let map=o.map,mode=MODES[o.mode]?o.mode:'classic',tod=OPT.tod.includes(o.tod)?o.tod:'map',lo={...o.loadout},career=null;
    if(o.career){career=CAREER.find(c=>c.id===o.career);if(!career)return cb?.({err:'Unknown event'});
      const u=s.data.user&&DB.userByName(s.data.user),i=CAREER.indexOf(career);
      if(u&&i>0&&!u.career.includes(CAREER[i-1].id))return cb?.({err:'Finish the previous event first'});
      map=career.map;mode=career.mode;tod=career.tod||'map';if(career.car)lo.car=career.car}
    if(mode==='arena')map='arena';if(!MAPS[map]||(MAPS[map].arena&&mode!=='arena'))return cb?.({err:'Unknown map'});
    const r={code:newCode(),kind:'solo',map,opt:{wx:OPT.wx.includes(o.wx)?o.wx:'map',tod,mode,career:career?.id},players:new Map(),host:null,state:'lobby'};
    rooms.set(r.code,r);const p=joinRoom(s,r,lo);if(career?.car)p.car=career.car;   // loaned car, even if not unlocked yet
    cb?.({ok:1,id:p.pid,key:p.key});beginLoading(r)});
  s.on('roam',(o,cb)=>{o=o||{};leave(s);if(!MAPS[o.map]||MAPS[o.map].arena)return cb?.({err:'Unknown map'});
    let r=[...rooms.values()].find(x=>x.kind==='roam'&&x.map===o.map&&x.players.size<MAXP);
    if(!r){r={code:newCode(),kind:'roam',map:o.map,opt:{wx:'map',tod:'map',mode:'classic'},players:new Map(),host:null,state:'roam'};rooms.set(r.code,r)}
    const p=joinRoom(s,r,o.loadout);cb?.({ok:1,id:p.pid,key:p.key,room:pub(r)});s.to(r.code).emit('roster',pub(r).players)});
  s.on('ready',v=>{const r=room(),p=me();if(r&&p&&r.state==='lobby'&&r.kind==='private'){p.ready=!!v;sync(r)}});
  s.on('loadout',lo=>{const r=room(),p=me();if(r&&p&&r.state==='lobby'){Object.assign(p,loadout(lo,s.data.lvl));r.kind==='private'?sync(r):mmStatus(r)}});
  s.on('map',m=>{const r=room();if(r&&r.host===s.data.pid&&r.state==='lobby'&&r.kind==='private'&&MAPS[m]&&!MAPS[m].arena&&r.opt.mode!=='arena'){r.map=m;r.players.forEach(p=>p.ready=false);sync(r)}});
  s.on('opt',(k,v)=>{const r=room();
    if(r&&r.host===s.data.pid&&r.state==='lobby'&&r.kind==='private'&&OPT[k]?.includes(v)){r.opt[k]=v;
      if(k==='mode'){r.players.forEach(p=>p.ready=false);if(v==='arena')r.map='arena';else if(MAPS[r.map].arena)r.map='sunset'}sync(r)}});
  s.on('start',()=>{const r=room();if(r&&r.host===s.data.pid&&r.state==='lobby'&&r.kind==='private'&&[...r.players.values()].every(p=>p.ready))beginLoading(r)});
  s.on('loaded',()=>{const r=room(),p=me();if(p){p.loaded=true;if(r.kind!=='roam')maybeCountdown(r)}});
  // Position report. The server recomputes progress from the shared track data and rejects impossible movement.
  s.on('st',d=>{
    const now=Date.now();if(now-s.data.lastSt<30)return;s.data.lastSt=now;   // at most ~33 updates per second
    const r=room(),p=me();
    if(!r||!p||!(r.state==='racing'||r.state==='roam')||p.fin!=null||p.out||!d||!Number.isFinite(d.x)||!Number.isFinite(d.z))return;
    const t=tr(r.map),dt=Math.min((now-p.lt)/1000,3),h=+d.h||0;
    const vlim=carCfg(CARS[p.car]).vmax*1.8;                    // this car's top speed with every boost stacked, plus margin
    if(p.resync){   // just reconnected: find the car anywhere on the track, accept only distance it could have covered while offline
      const bi=nearestIdx(t,d.x,d.z,0,Math.floor(t.N/2)),fwd=((bi-p.last+t.N)%t.N)*t.seg,Q=t.P[bi],R=t.R[bi];
      if(fwd>vlim*(p.resync/1000+dt)+40||Math.abs((d.x-Q.x)*R.x+(d.z-Q.z)*R.z)>t.Wd[bi]/2+8)return;
      p.total+=fwd;p.last=bi;p.x=d.x;p.z=d.z;p.lt=now;p.resync=0;return}
    if(Math.hypot(d.x-p.x,d.z-p.z)>vlim*dt+6){p.flags=(p.flags||0)+1;if(process.env.DEBUG)console.log('speed-reject',p.name,p.car,Math.round(Math.hypot(d.x-p.x,d.z-p.z)),'m in',dt.toFixed(3),'s lim',Math.round(vlim));return}   // faster than this car can go: ignore (and count it)
    const q=t.sc&&scProject(t.sc,d.x,d.z);
    if(q?.in){p.inSc=true}                                    // on the dirt shortcut: allowed, progress is credited when leaving it
    else{
      let bi;
      if(p.inSc){bi=nearestIdx(t,d.x,d.z,q.u>.5?t.sc.j:t.sc.i,40);p.inSc=false}else bi=nearestIdx(t,d.x,d.z,p.last,40);
      const Q=t.P[bi],R=t.R[bi],off=Math.abs((d.x-Q.x)*R.x+(d.z-Q.z)*R.z);
      if(off>t.Wd[bi]/2+8){if(process.env.DEBUG)console.log('road-reject',p.name,Math.round(off),'bi',bi,'last',p.last);return}                              // far outside the road: ignore (no shortcuts through scenery)
      p.total+=(((bi-p.last+t.N+t.N/2)%t.N)-t.N/2)*t.seg;p.last=bi;
    }
    // Drift score, measured by the server: sliding sideways (velocity direction differs from heading) at speed
    if(dt>0.02&&dt<.3){const vx=(d.x-p.x)/dt,vz=(d.z-p.z)/dt,sp=Math.hypot(vx,vz),a=Math.abs(ANG(Math.atan2(vx,vz)-h));if(sp>10&&a>.25&&a<1.4)p.drift+=sp*dt*a*10}
    p.lt=now;p.x=d.x;p.z=d.z;
    const out={id:p.pid,x:p.x,z:p.z,h,tot:p.total,f:(+d.f|0)&7};
    if(r.state==='racing'&&r.opt.mode!=='arena'){
      if(p.nextCp<3&&p.total>=Math.round(t.N*(p.nextCp+1)/4)*t.seg)p.nextCp++;
      if(p.nextCp>=3&&p.total>=t.L){
        p.fin=Math.round(now-r.t0)/1000;if(process.env.DEBUG)console.log('finish',p.name,p.fin);
        const done=[...r.players.values()].filter(x=>x.fin!=null).length;
        if(done===1&&r.players.size>1){clearTimeout(r.t);r.t=setTimeout(()=>endRace(r,'30 s after the winner'),30000)}
        checkEnd(r);if(r.state!=='racing')return;
      }
    }
    s.to(r.code).emit('opp',out);
  });
  s.on('abl',()=>{const r=room(),p=me();if(r&&p)attack(r,p,'abl')});
  s.on('atk',k=>{const r=room(),p=me();if(r&&p&&COMBAT[k])attack(r,p,k)});
  s.on('forfeit',()=>{const r=room(),p=me();if(r&&p&&r.kind==='solo'&&r.state==='racing'){p.out=true;endRace(r,'eliminated')}});   // solo survival: knocked out by the AI
  s.on('leave',()=>leave(s));
  s.on('rejoin',(o,cb)=>{o=o||{};const r=rooms.get(o.code),p=r&&[...r.players.values()].find(x=>x.key===o.key);
    if(!p||!p.dc)return cb?.({err:'Could not rejoin'});
    clearTimeout(p.dcT);p.resync=Date.now()-p.dc;p.dc=null;p.sock=s.id;p.lt=Date.now();s.join(r.code);Object.assign(s.data,{room:r.code,pid:p.pid,name:p.name,user:p.user});
    cb?.({ok:1});io.to(r.code).emit('roster',pub(r).players)});
  s.on('disconnect',()=>{
    const r=room(),p=me();if(!r||!p)return;
    if((r.state==='racing'||r.state==='countdown'||r.state==='loading')&&r.kind!=='solo'){   // keep the seat for 20 s
      p.dc=Date.now();p.sock=null;io.to(r.code).emit('roster',pub(r).players);
      p.dcT=setTimeout(()=>{if(rooms.get(r.code)?.players.get(p.pid)===p)removePlayer(r,p)},RECONNECT_GRACE);
      if(r.state==='loading')maybeCountdown(r);
    }else removePlayer(r,p);
  });
});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{try{await DB.flush()}catch{}process.exit(0)});
DB.ready.then(()=>srv.listen(port,()=>console.log(`ACHOTA DRIVES running at http://localhost:${port}`))).catch(e=>{console.error('Could not open the database:',e.message);process.exit(1)});
