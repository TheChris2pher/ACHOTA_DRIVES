// Socket.IO connection to the game server + small helper for the HTTP API.
export const net={s:null,id:null,key:null,code:null};
export const online=()=>typeof io!=='undefined';   // `io` comes from /socket.io/socket.io.js served by the Node server
const EVENTS=['lobby','mm','load','go','opp','results','left','hit','fx','roster','news','alone','atkres','elim','ko','score'];
export function connect(h){
  if(!net.s){net.s=io({reconnectionDelay:500,reconnectionDelayMax:3000});
    EVENTS.forEach(e=>net.s.on(e,d=>h[e]?.(d)));net.s.on('connect',()=>h.connect?.());net.s.on('disconnect',()=>h.disconnect?.())}
  return net.s;
}
export async function api(path,{method='GET',body,token}={}){
  try{const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({err:'Server not reachable'}));return{...j,status:r.status}}catch{return{err:'Server not reachable',status:0}}
}
