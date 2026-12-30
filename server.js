// ACHOTA DRIVES server: serves the game files, the account/leaderboard API, and runs every online race.
// The SERVER decides progress, checkpoints, finish times, combat hits, KOs, eliminations, drift scores and records.
// Clients only send their position and button presses, so a modified browser cannot simply submit a fake result.
import http from 'http';import fs from 'fs';import path from 'path';import crypto from 'crypto';import {fileURLToPath} from 'url';import {Server} from 'socket.io';
import {attachRooms} from './rooms.js';
import * as DB from './db.js';

const root=path.dirname(fileURLToPath(import.meta.url)),port=process.env.PORT||3000;
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.json':'application/json'};
const BINARY=new Set(['.glb']);   // 3D models: no charset, cache for a day
const HIDDEN=new Set(['server.js','db.js']);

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


// ---------- Rooms (shared with the Playgama build, see rooms.js) ----------
const io=new Server(srv,{cors:{origin:'*'}});   // portal builds connect from their own domain
const {rooms}=attachRooms(io,DB,{quickWait:(+process.env.QUICK_WAIT_SECONDS||25)*1000,debug:!!process.env.DEBUG});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{try{await DB.flush()}catch{}process.exit(0)});
DB.ready.then(()=>srv.listen(port,()=>console.log(`ACHOTA DRIVES running at http://localhost:${port}`))).catch(e=>{console.error('Could not open the database:',e.message);process.exit(1)});
