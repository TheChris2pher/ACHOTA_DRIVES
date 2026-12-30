// Socket.IO connection to the game server + small helper for the HTTP API.
import {createPGSocket} from './pgnet.js';
export const net={s:null,id:null,key:null,code:null};
// On our own site the server is the page's origin. A portal build can point at it with window.ACHOTA_SERVER (full https URL).
const SERVER=(window.ACHOTA_SERVER||'').replace(/\/$/,'');
// Playgama: online races run in Playgama Bridge Multiplayer rooms (pgnet.js), no game server of ours is involved.
export const pgMode=()=>window.ACHOTA_PORTAL==='playgama'&&!SERVER;
export const online=()=>typeof io!=='undefined'||pgMode();   // `io` comes from socket.io.js served by the Node server
const EVENTS=['lobby','mm','load','go','opp','results','left','hit','fx','roster','news','alone','atkres','elim','ko','score','hostgone'];
export function connect(h){
  if(!net.s){const o={reconnectionDelay:500,reconnectionDelayMax:3000};net.s=pgMode()?createPGSocket():SERVER?io(SERVER,o):io(o);
    EVENTS.forEach(e=>net.s.on(e,d=>h[e]?.(d)));net.s.on('connect',()=>h.connect?.());net.s.on('disconnect',()=>h.disconnect?.())}
  return net.s;
}
export async function api(path,{method='GET',body,token}={}){
  try{const r=await fetch(SERVER+'/api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({err:'Server not reachable'}));return{...j,status:r.status}}catch{return{err:'Server not reachable',status:0}}
}
