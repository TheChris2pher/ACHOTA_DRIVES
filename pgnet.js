// Online play on Playgama, through Playgama Bridge Multiplayer (rooms on Playgama's own servers).
// One player in each room is the host. The host's browser runs the same room logic as our Node server (rooms.js);
// every other player's game talks to it with Bridge messages. To main.js this looks like the Socket.IO connection
// it uses on our own site: on(event, fn) and emit(event, ...args, callback).
import {attachRooms,MAXP} from './rooms.js';
import {ads} from './ads.js';

const V=1;   // protocol version: only games of the same version meet in quick match
const MP=()=>window.bridge?.multiplayer;
export const pgSupported=()=>{try{return window.ACHOTA_PORTAL==='playgama'&&!!MP()?.isSupported}catch{return false}};

// Rooms without accounts: every player is a guest, results are kept in each player's own browser.
const GuestDB={userByToken:()=>null,userByName:()=>null,applyRanked:()=>[],recordRace:()=>({}),flush:async()=>{}};

export function createPGSocket(){
  const h={},fire=(e,...a)=>{for(const f of h[e]||[])try{f(...a)}catch(err){console.warn('[pgnet]',e,err)}};
  const later=(e,...a)=>queueMicrotask(()=>fire(e,...a));
  let name='Guest',lvl=1,acks=new Map(),ackN=0,core=null,hostOf=null,leaving=false,listening=false,open=null;

  // ---------- Host side: a small stand-in for the Socket.IO server ----------
  function startCore(){
    const conn=[],socks=new Map();let batch=[],timer=null;
    const flush=()=>{timer=null;if(!batch.length)return;const m=batch;batch=[];try{MP().send('s',{m},{to:'others'})}catch(e){console.warn('[pgnet] send',e)}};
    const queue=(to,e,a)=>{batch.push([to,e,a]);if(!timer)timer=setTimeout(flush,45)};   // one message per ~45 ms keeps under Bridge's send rate
    const out=(ids,e,a)=>{const remote=ids.filter(id=>id!==me());if(ids.includes(me()))deliver(e,a);if(remote.length)queue(remote,e,a)};
    const inRoom=r=>[...socks.values()].filter(s=>s.rooms.has(r)).map(s=>s.id);
    class VSock{constructor(id){this.id=id;this.data={};this.rooms=new Set();this.h={}}
      on(e,f){this.h[e]=f}join(r){this.rooms.add(r)}leave(r){this.rooms.delete(r)}
      emit(e,...a){out([this.id],e,a)}
      to(r){return{emit:(e,...a)=>out(inRoom(r).filter(id=>id!==this.id),e,a)}}
      fire(e,a,cb){const f=this.h[e];if(f)try{f(...a,cb)}catch(err){console.warn('[pgnet] host',e,err)}}}
    const io={sockets:{sockets:socks},on(e,f){if(e==='connection')conn.push(f)},
      to(r){return{emit:(e,...a)=>out(inRoom(r),e,a)}},emit(e,...a){out([...socks.keys()],e,a)}};
    const sock=id=>{let s=socks.get(id);if(!s){s=new VSock(id);socks.set(id,s);conn.forEach(f=>f(s))}return s};
    const R=attachRooms(io,GuestDB,{trustLvl:true,quickWait:25000});
    return{
      sock,R,
      fromPlayer(id,e,a,n){
        const s=sock(id);
        if(e==='join'&&id!==me()){const mine=socks.get(me())?.data.room;a=[mine,a[1]]}   // a friend joins the host's room
        if(e==='quick'&&id!==me()){const r=R.rooms.get(socks.get(me())?.data.room);if(r&&r.state!=='lobby')return reply(id,n,{err:'busy'})}
        s.fire(e,a,n==null?undefined:r=>reply(id,n,r))},
      gone(id){const s=socks.get(id);if(s){s.fire('disconnect',[]);socks.delete(id)}},
      roomState(){return R.rooms.get(socks.get(me())?.data.room)},
      close(){clearTimeout(timer);flush();R.close();socks.clear()}};
    function reply(id,n,r){if(n==null)return;if(id===me())return resolveAck(n,r);queue([id],'__ack',[n,r])}
  }
  const me=()=>MP()?.playerId;
  const isHost=()=>!!MP()?.isHost;

  // ---------- Every player: events from the room logic ----------
  function deliver(e,a){
    if(e==='__ack')return resolveAck(...a);
    let d=a[0];
    if(e==='lobby'&&d){d={...d,code:MP()?.roomId||d.code};if(isHost())setOpen(d.state==='lobby'&&d.players.length<MAXP)}
    if(e==='load'&&isHost())setOpen(false);
    if(e==='results'&&d&&d.kind!=='private')setTimeout(()=>leaveBridge(),isHost()?2500:800);
    if(e==='alone')setTimeout(leaveBridge,300);
    later(e,d)}
  function setOpen(v){if(open===v)return;open=v;try{MP().setRoomOpen(v)}catch(e){console.warn('[pgnet] setRoomOpen',e)}}
  function resolveAck(n,r){const f=acks.get(n);if(f){acks.delete(n);f(r)}}
  function toHost(e,a,cb){
    let n=null;if(cb){n=++ackN;acks.set(n,cb)}
    if(isHost()&&core)return core.fromPlayer(me(),e,a,n);
    if(!MP()?.isInRoom)return cb?.({err:'Not in a room'});
    MP().send('c',{e,a,n},{to:'host'})}

  function listen(){if(listening)return;listening=true;const B=window.bridge,E=B.EVENT_NAME,M=MP();
    M.on(E.MULTIPLAYER_MESSAGE_RECEIVED,msg=>{
      if(msg.type==='c'&&isHost()&&core){const d=msg.data||{};core.fromPlayer(msg.from,String(d.e),Array.isArray(d.a)?d.a:[],d.n??null);return}
      if(msg.type==='s'&&msg.from===M.hostId&&!isHost()){for(const [to,e,a] of msg.data?.m||[])if(!to||to.includes(me()))deliver(e,a)}});
    M.on(E.MULTIPLAYER_PLAYER_LEFT,p=>{if(isHost()&&core)core.gone(p.id)});
    M.on(E.MULTIPLAYER_HOST_CHANGED,p=>{if(!hostOf||leaving)return;if(p?.id!==hostOf){lost('The host left the room.')}});
    M.on(E.MULTIPLAYER_ROOM_LEFT,reason=>{if(leaving||!hostOf)return;lost(reason==='connection_lost'?'Connection lost.':'The room was closed.')})}
  function lost(msg){const was=hostOf;hostOf=null;if(core){core.close();core=null}try{if(MP().isInRoom){leaving=true;MP().leaveRoom()}}catch{}leaving=false;if(was)later('hostgone',{msg})}
  function leaveBridge(){hostOf=null;open=null;if(core){core.close();core=null}leaving=true;try{if(MP()?.isInRoom)MP().leaveRoom()}catch{}setTimeout(()=>leaving=false,500)}

  // After entering a Bridge room: wait for its host, start the room logic if that is us, say hello.
  async function entered(){
    const M=MP(),t0=Date.now();while(!M.hostId&&Date.now()-t0<8000)await new Promise(r=>setTimeout(r,100));
    if(!M.hostId)throw new Error('No host');hostOf=M.hostId;
    if(isHost()&&!core){core=startCore()}
    toHost('hello',[{name,lvl}])}
  const errText=e=>{const c=String(e?.code||e?.message||e);return /FULL/.test(c)?'Room is full (6 players)':/NOT_FOUND|CLOSED/.test(c)?'Room not found':/NOT_SUPPORTED/.test(c)?'Online play is not available here':'Could not connect. Try again.'};
  const player=()=>({name:name.slice(0,32)});
  async function ready(){await ads.ready;if(!MP()?.isSupported)throw new Error('NOT_SUPPORTED');listen()}

  const s={connected:true,pg:true,
    on(e,f){(h[e]||(h[e]=[])).push(f);if(e==='connect')later('connect')},
    emit(e,...a){const cb=typeof a[a.length-1]==='function'?a.pop():null;
      switch(e){
        case 'hello':{const o=a[0]||{};if(o.name)name=String(o.name);if(o.lvl)lvl=o.lvl|0;cb&&queueMicrotask(()=>cb({name,lvl,user:false,badToken:false}));if(hostOf)toHost('hello',[{name,lvl}]);return}
        case 'create':(async()=>{try{await ready();leaveBridge();await new Promise(r=>setTimeout(r,300));
            await MP().createRoom({maxPlayers:MAXP,isVisible:false,filter:{g:'achota',v:V,k:'private'},playerProperties:player()});await entered();
            toHost('create',[a[0]],r=>cb?.(r?.ok?{...r,code:MP().roomId}:r))}catch(err){leaveBridge();cb?.({err:errText(err)})}})();return
        case 'join':(async()=>{try{await ready();leaveBridge();await new Promise(r=>setTimeout(r,300));
            await MP().joinRoom(String(a[0]||'').trim().toUpperCase(),{playerProperties:player()});await entered();
            if(isHost()){leaveBridge();return cb?.({err:'Room not found'})}   // nobody else was there any more
            toHost('join',[null,a[1]],r=>{if(!r?.ok)leaveBridge();cb?.(r?.ok?{...r,code:MP().roomId}:r)})}catch(err){leaveBridge();cb?.({err:errText(err)})}})();return
        case 'quick':(async()=>{const o=a[0]||{};if(o.ranked)return cb?.({err:'Ranked matches are only on achota-drives.chris2pr.com'});
          try{await ready();for(let i=0;i<3;i++){leaveBridge();await new Promise(r=>setTimeout(r,300));
              await MP().joinOrCreateRoom({maxPlayers:MAXP,filter:{g:'achota',v:V,k:'quick',m:String(o.mode||'classic')},playerProperties:player()});await entered();
              const r=await new Promise(ok=>toHost('quick',[{mode:o.mode,loadout:o.loadout}],ok));
              if(r?.ok)return cb?.({...r,code:MP().roomId});if(r?.err!=='busy')return cb?.(r)}   // that room had just started: look again
            leaveBridge();cb?.({err:'Could not find a room. Try again.'})}catch(err){leaveBridge();cb?.({err:errText(err)})}})();return
        case 'leave':if(hostOf)toHost('leave',[]);setTimeout(leaveBridge,150);return
        case 'rejoin':cb?.({err:'Could not rejoin'});return
        case 'solo':case 'roam':cb?.({err:'offline'});return
        default:if(hostOf)toHost(e,a,cb);else cb?.({err:'Not in a room'})}}};
  return s;
}
