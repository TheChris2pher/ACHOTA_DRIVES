// Persistent storage for accounts, profiles, race times, records, ratings, career, challenges and friends.
// Stored as one JSON file (default ./data/db.json, or DATA_DIR from the environment).
// Writes go to a temp file first and are then renamed, so a crash cannot leave a half-written database.
import fs from 'fs';import path from 'path';import crypto from 'crypto';import {fileURLToPath} from 'url';
import {MAPS} from './trackdata.js';import {levelOf,xpFor,ACH,RECORD_MODES,COMBAT_MODES,CAREER,activeChallenges,tierOf} from './characters.js';import {CARS} from './cars.js';

const DIR=process.env.DATA_DIR||path.join(path.dirname(fileURLToPath(import.meta.url)),'data'),FILE=path.join(DIR,'db.json');
let db={users:{},tokens:{},times:[],records:[],drifts:[]},dirty=false,pool=null,saving=false;
// Storage: PostgreSQL when DATABASE_URL is set (free Neon / Supabase / Render database - survives restarts), otherwise a local JSON file.
export const ready=(async()=>{
  if(process.env.DATABASE_URL){
    const pg=globalThis.__PG||(await import('pg')).default;
    pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='off'?false:{rejectUnauthorized:false},max:3});
    await pool.query('CREATE TABLE IF NOT EXISTS achota_state (id INT PRIMARY KEY, data TEXT NOT NULL, updated BIGINT)');
    const r=await pool.query('SELECT data FROM achota_state WHERE id=1');if(r.rows[0])db={...db,...JSON.parse(r.rows[0].data)};
    console.log('Database: PostgreSQL ('+Object.keys(db.users).length+' players)');
  }else{
    try{db={...db,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch{}fs.mkdirSync(DIR,{recursive:true});
    console.log('Database: file '+FILE+(process.env.RENDER?'  (WARNING: Render wipes this file on restart - set DATABASE_URL)':''));
  }
})();
export async function flush(){if(!dirty||saving)return;dirty=false;saving=true;const data=JSON.stringify(db);
  try{if(pool)await pool.query('INSERT INTO achota_state (id,data,updated) VALUES (1,$1,$2) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated=EXCLUDED.updated',[data,Date.now()]);
    else{const tmp=FILE+'.tmp';fs.writeFileSync(tmp,data);fs.renameSync(tmp,FILE)}}
  catch(e){dirty=true;throw e}finally{saving=false}}
setInterval(()=>flush().catch(e=>console.error('DB save failed',e.message)),3000).unref();
const touch=()=>dirty=true,sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const hashPw=(pw,salt)=>crypto.scryptSync(pw,salt,64).toString('hex');
const RACE_MAPS=()=>Object.keys(MAPS).filter(m=>!MAPS[m].arena);
const fix=u=>{u.rating??=1000;u.ranked??=0;u.career??=[];u.friends??=[];u.driftBest??={};u.ch??={};u.best??={};u.carUse??={};u.ach??=[];u.hits??=0;u.combatWins??=0;u.kos??=0;return u};

export function register(name,pass){
  name=String(name||'').trim();pass=String(pass||'');
  if(!/^[A-Za-z0-9_]{3,16}$/.test(name))return{err:'Username: 3-16 letters, numbers or _'};
  if(pass.length<6||pass.length>64)return{err:'Password: 6-64 characters'};
  const k=name.toLowerCase();if(db.users[k])return{err:'That username is taken'};
  const salt=crypto.randomBytes(16).toString('hex');
  db.users[k]=fix({name,salt,hash:hashPw(pass,salt),created:Date.now(),xp:0,races:0,wins:0});touch();
  return login(name,pass);
}
export function login(name,pass){
  const u=db.users[String(name||'').trim().toLowerCase()];
  if(!u)return{err:'Wrong username or password'};
  const a=Buffer.from(hashPw(String(pass||''),u.salt),'hex'),b=Buffer.from(u.hash,'hex');
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return{err:'Wrong username or password'};
  const token=crypto.randomBytes(24).toString('hex');db.tokens[sha(token)]={u:u.name.toLowerCase(),at:Date.now()};touch();
  return{token,profile:profile(u.name),prefs:u.prefs||null};
}
// Garage choices and settings saved with the account, so they follow the player to any device. Only known keys, small values.
const PREF_KEYS=['car','char','paint','rim','wing','helmet','cam','gfx','vol','mus','traffic','keys','map','mode','bots','diff','wx','tod','assist','autogas'];
export function getPrefs(u){return u.prefs||null}
export function setPrefs(u,p){if(!p||typeof p!=='object')return{err:'Bad settings'};const o={};
  for(const k of PREF_KEYS)if(k in p){const v=p[k];if(v===null||['string','number','boolean'].includes(typeof v))o[k]=typeof v==='string'?v.slice(0,40):v;else if(k==='keys'&&typeof v==='object')o.keys=JSON.parse(JSON.stringify(v).slice(0,3000)||'{}')}
  u.prefs={...(u.prefs||{}),...o};u.prefsAt=Date.now();touch();return{ok:1}}
export const storageKind=()=>pool?'postgres':'file';
export function logout(token){if(token&&db.tokens[sha(token)]){delete db.tokens[sha(token)];touch()}}
export function userByName(n){const u=db.users[String(n||'').toLowerCase()];return u?fix(u):null}
export function userByToken(token){const t=token&&db.tokens[sha(String(token))];return t&&db.users[t.u]?fix(db.users[t.u]):null}

export function profile(name){
  const u=userByName(name);if(!u)return null;
  const lvl=levelOf(u.xp),fav=Object.entries(u.carUse).sort((a,b)=>b[1]-a[1])[0];
  return{name:u.name,level:lvl,xp:u.xp,levelXp:xpFor(lvl),nextXp:xpFor(lvl+1),races:u.races,wins:u.wins,
    winRate:u.races?Math.round(u.wins/u.races*100):0,combatWins:u.combatWins,hits:u.hits,kos:u.kos,best:u.best,driftBest:u.driftBest,
    rating:Math.round(u.rating),tier:tierOf(u.rating),ranked:u.ranked,career:u.career,friends:u.friends.map(f=>db.users[f]?.name).filter(Boolean),
    favCar:fav?CARS[fav[0]]?.name:null,ach:u.ach.map(a=>ACH[a]||a),created:u.created};
}

// ---------- Challenges ----------
function chState(u){const a=activeChallenges();if(u.ch.dayKey!==a.dayKey)u.ch={...u.ch,dayKey:a.dayKey,d:{},dDone:[]};if(u.ch.weekKey!==a.weekKey)Object.assign(u.ch,{weekKey:a.weekKey,w:{},wDone:[]});return a}
export function challenges(u){const a=chState(u),row=(c,prog,done)=>({id:c.id,txt:c.txt,goal:c.goal,xp:c.xp,prog:Math.min(c.goal,Math.round(prog[c.stat]||0)),done:done.includes(c.id)});
  return{daily:a.daily.map(c=>row(c,u.ch.d,u.ch.dDone)),weekly:a.weekly.map(c=>row(c,u.ch.w,u.ch.wDone)),resetsIn:{day:864e5-Date.now()%864e5}}}
function addChallenge(u,stats,out){const a=chState(u);
  for(const[list,prog,done]of[[a.daily,u.ch.d,u.ch.dDone],[a.weekly,u.ch.w,u.ch.wDone]]){
    for(const k in stats)prog[k]=(prog[k]||0)+stats[k];
    for(const c of list)if(!done.includes(c.id)&&(prog[c.stat]||0)>=c.goal){done.push(c.id);out.xp+=c.xp;out.challenges.push(c.txt)}}}

// Called by the server with SERVER-MEASURED results only. Returns what changed for the player.
export function recordRace({user,map,car,char,mode,time,place,players,hits=0,kos=0,solo,won,total=0,drift=0,career=null}){
  const u=user,out={xp:0,levelUp:false,wr:null,pb:false,ach:[],challenges:[],drift:Math.round(drift),career:null};
  if(career){out.career={id:career.id,ok:time!=null&&time<=career.time,time,target:career.time}}
  if(!u)return out;
  const lvl0=levelOf(u.xp),now=Date.now(),give=a=>{if(!u.ach.includes(a)){u.ach.push(a);out.ach.push(ACH[a])}};
  u.races++;u.carUse[car]=(u.carUse[car]||0)+1;u.hits+=hits;u.kos+=kos;out.xp+=hits*3+kos*10;
  if(mode==='arena')out.xp+=30;
  if(time!=null){
    out.xp+=40;give('first_finish');
    if(won&&!solo&&players>1){out.xp+=60;u.wins++;give('first_win');if(COMBAT_MODES.includes(mode))u.combatWins++}
    if(!solo&&players>1)out.xp+=(players-place)*25;
    if(RECORD_MODES.includes(mode)){   // time records only count for races without combat abilities
      db.times.push({name:u.name,map,car,char,mode,time,at:now});if(db.times.length>50000)db.times.splice(0,db.times.length-50000);
      const prevWR=fastest(map,null,true);
      if(!u.best[map]||time<u.best[map].time){u.best[map]={time,car,char,at:now};out.pb=true;out.xp+=20}
      if(!prevWR||time<prevWR.time){
        out.wr={prev:prevWR?{name:prevWR.name,time:prevWR.time}:null,time};out.xp+=150;give('world_record');
        db.records.unshift({type:'WORLD RECORD',name:u.name,map,car,char,time,prev:prevWR?.time??null,at:now});
      }else{const cb=fastest(map,car,true);
        if(!cb||time<cb.time)db.records.unshift({type:'CAR RECORD',name:u.name,map,car,char,time,prev:cb?.time??null,at:now});
        else if(out.pb)db.records.unshift({type:'PERSONAL BEST',name:u.name,map,car,char,time,prev:null,at:now})}
      if(db.records.length>500)db.records.length=500;
    }
    if(career&&out.career.ok&&!u.career.includes(career.id)){u.career.push(career.id);out.xp+=career.xp;out.career.first=true}
  }
  if(drift>0&&!MAPS[map]?.arena){const d=Math.round(drift);
    if(!u.driftBest[map]||d>u.driftBest[map]){
      const prev=driftTop(map);u.driftBest[map]=d;db.drifts.push({name:u.name,map,car,char,score:d,at:now});if(db.drifts.length>20000)db.drifts.splice(0,db.drifts.length-20000);
      if(!prev||d>prev.score)db.records.unshift({type:'DRIFT RECORD',name:u.name,map,car,char,score:d,prevScore:prev?.score??null,at:now})}}
  addChallenge(u,{finish:time!=null?1:0,hits,km:Math.max(0,total)/1000,online:!solo&&players>1&&time!=null?1:0,win:won&&!solo&&players>1?1:0,drift,combat:time!=null&&COMBAT_MODES.includes(mode)?1:0},out);
  if(u.races>=10)give('races10');if(u.hits>=25)give('combat_ace');
  if(RACE_MAPS().every(m=>u.best[m]))give('globetrotter');
  u.xp+=out.xp;if(levelOf(u.xp)>=5)give('level5');out.levelUp=levelOf(u.xp)>lvl0;out.level=levelOf(u.xp);touch();
  return out;
}
// Ranked rating (Elo, every pair of players compared by finishing order). list = users in finishing order.
export function applyRanked(list){
  const n=list.length;if(n<2)return list.map(()=>null);const K=32/(n-1),old=list.map(u=>u?u.rating:1000),delta=old.map(()=>0);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const e=1/(1+10**((old[j]-old[i])/400));delta[i]+=K*(1-e);delta[j]-=K*(1-e)}
  return list.map((u,i)=>{if(!u)return null;u.rating=old[i]+delta[i];u.ranked++;touch();return{old:Math.round(old[i]),now:Math.round(u.rating),tier:tierOf(u.rating)}});
}
export function setFriend(u,name,remove){const k=String(name||'').toLowerCase();
  if(remove){u.friends=u.friends.filter(f=>f!==k);touch();return{ok:1}}
  if(!db.users[k])return{err:'No player with that name'};if(k===u.name.toLowerCase())return{err:'That is you!'};
  if(!u.friends.includes(k)){if(u.friends.length>=100)return{err:'Friend list is full'};u.friends.push(k);touch()}return{ok:1}}
// "excludeLast" ignores the time that was just pushed, so we compare against the PREVIOUS record.
function fastest(map,car,excludeLast){let b=null;const n=db.times.length-(excludeLast?1:0);for(let i=0;i<n;i++){const t=db.times[i];if(t.map===map&&(!car||t.car===car)&&(!b||t.time<b.time))b=t}return b}
function driftTop(map){let b=null;for(const d of db.drifts)if(d.map===map&&(!b||d.score>b.score))b=d;return b}

const PER=20,page=(rows,p)=>{const pages=Math.max(1,Math.ceil(rows.length/PER));p=Math.min(pages,Math.max(1,p|0||1));return{rows:rows.slice((p-1)*PER,p*PER).map((r,i)=>({rank:(p-1)*PER+i+1,...r})),page:p,pages}};
const since=period=>period==='week'?Date.now()-7*864e5:period==='month'?Date.now()-30*864e5:0;
const users=()=>Object.values(db.users).map(fix);
export function board({type,map,car,period,p,me}){
  const t0=since(period),nm=r=>({...r,mapName:MAPS[r.map]?.name,carName:CARS[r.car]?.name});
  if(type==='global')return page(users().filter(u=>u.races).sort((a,b)=>b.xp-a.xp).map(u=>({name:u.name,level:levelOf(u.xp),xp:u.xp,wins:u.wins,races:u.races})),p);
  if(type==='ranked')return page(users().filter(u=>u.ranked).sort((a,b)=>b.rating-a.rating).map(u=>({name:u.name,rating:Math.round(u.rating),tier:tierOf(u.rating),games:u.ranked})),p);
  if(type==='combat')return page(users().filter(u=>u.hits||u.combatWins).sort((a,b)=>b.combatWins-a.combatWins||b.kos-a.kos||b.hits-a.hits).map(u=>({name:u.name,combatWins:u.combatWins,kos:u.kos,hits:u.hits})),p);
  if(type==='recent')return page(db.records.map(nm),p);
  if(type==='drift'){if(!MAPS[map])return page([],1);const best={};for(const d of db.drifts)if(d.map===map&&d.at>=t0&&(!best[d.name]||d.score>best[d.name].score))best[d.name]=d;
    return page(Object.values(best).sort((a,b)=>b.score-a.score).map(nm),p)}
  if(type==='champions'){const rows=[];for(const m of RACE_MAPS()){let b=null;for(const t of db.times)if(t.map===m&&t.at>=t0&&(!b||t.time<b.time))b=t;if(b)rows.push(nm(b))}return page(rows,p)}
  if(type==='map'){if(!MAPS[map])return page([],1);const best={};
    for(const t of db.times)if(t.map===map&&t.at>=t0&&(!car||t.car===car)&&(!best[t.name]||t.time<best[t.name].time))best[t.name]=t;
    return page(Object.values(best).sort((a,b)=>a.time-b.time).map(nm),p)}
  if(type==='friends'){if(!me)return{rows:[],page:1,pages:1,err:'Log in to see your friends leaderboard'};
    const list=[me,...me.friends.map(f=>db.users[f]).filter(Boolean)].map(fix);
    return page(list.map(u=>({name:u.name,level:levelOf(u.xp),xp:u.xp,time:u.best[map]?.time??null,car:u.best[map]?.car,rating:Math.round(u.rating)}))
      .sort((a,b)=>(a.time??1e9)-(b.time??1e9)||b.xp-a.xp).map(nm),p)}
  return{rows:[],page:1,pages:1};
}
export {CAREER};
