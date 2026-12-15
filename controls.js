// Keyboard + gamepad + touch input. read() returns one unified state each frame.
// Gamepad also drives the menus: D-pad / stick to move, A to press, B to go back.
export const DEFAULT_KEYS={up:['KeyW','ArrowUp'],down:['KeyS','ArrowDown'],left:['KeyA','ArrowLeft'],right:['KeyD','ArrowRight'],nitro:['Space'],drift:['ShiftLeft','ShiftRight'],
  ability:['KeyE'],emp:['KeyQ','Digit1'],shk:['KeyF','Digit2'],shd:['KeyR','Digit3'],rep:['KeyC','Digit4'],cam:['KeyV'],pause:['Escape']};
export const KEY_NAMES={up:'Accelerate',down:'Brake / reverse',left:'Steer left',right:'Steer right',nitro:'Nitro',drift:'Drift',ability:'Character ability',emp:'EMP Pulse',shk:'Shockwave',shd:'Energy Shield',rep:'Repair',cam:'Camera',pause:'Pause'};
export class Controls{
  constructor(binds){
    this.binds={...DEFAULT_KEYS,...(binds||{})};this.capture=null;
    this.keys=new Set();this.tk={};this.onPause=null;this.onCam=null;this.padId=null;this.prev={};this.nav=0;
    document.querySelectorAll('#touch button').forEach(b=>{const k=b.dataset.k,on=v=>e=>{e.preventDefault();this.tk[k]=v};
      b.addEventListener('pointerdown',on(1));['pointerup','pointercancel','pointerleave'].forEach(t=>b.addEventListener(t,on(0)))});
    addEventListener('keydown',e=>{
      if(this.capture){e.preventDefault();const f=this.capture;this.capture=null;f(e.code);return}   // key rebinding
      if(e.target.tagName==='INPUT')return;
      if(document.body.classList.contains('racing')&&(e.code.startsWith('Arrow')||e.code==='Space'||Object.values(this.binds).flat().includes(e.code)))e.preventDefault();
      if(e.repeat)return;this.keys.add(e.code);if(this.binds.pause.includes(e.code))this.onPause?.();if(this.binds.cam.includes(e.code))this.onCam?.();
    });
    addEventListener('keyup',e=>this.keys.delete(e.code));
    addEventListener('blur',()=>this.keys.clear());
  }
  edge(name,v){const was=this.prev[name];this.prev[name]=v;return v&&!was}
  read(menu){
    const B=this.binds,has=a=>(B[a]||[]).some(x=>this.keys.has(x)),k=this.tk;
    let steer=(has('right')?1:0)-(has('left')?1:0),thr=has('up')?1:0,brake=has('down')?1:0,
      nitro=has('nitro'),drift=has('drift'),ability=has('ability'),emp=has('emp'),shk=has('shk'),shd=has('shd'),rep=has('rep');
    steer=Math.max(-1,Math.min(1,steer+(k.r?1:0)-(k.l?1:0)));thr=Math.max(thr,k.g?1:0);brake=Math.max(brake,k.b?1:0);
    nitro||=!!k.n;drift||=!!k.d;ability||=!!k.a;emp||=!!k.q;shk||=!!k.f;shd||=!!k.s;rep||=!!k.c;
    const gp=[...(navigator.getGamepads?.()||[])].find(g=>g&&g.connected);this.padId=gp?gp.id:null;
    if(gp){
      const ax=gp.axes[0]||0,ay=gp.axes[1]||0,b=i=>gp.buttons[i]?gp.buttons[i].value:0,p=i=>!!gp.buttons[i]?.pressed;
      if(Math.abs(ax)>.12)steer=ax;
      thr=Math.max(thr,b(7));brake=Math.max(brake,b(6));
      nitro||=b(0)>.5;drift||=b(1)>.5;ability||=b(2)>.5;emp||=b(3)>.5;shd||=b(4)>.5;shk||=b(5)>.5;rep||=p(12)&&!menu;
      if(this.edge('start',p(9)))this.onPause?.();if(this.edge('back',p(8)))this.onCam?.();
      if(menu)this.menuNav(p(12)||ay<-.6,p(13)||ay>.6,p(14)||ax<-.6,p(15)||ax>.6,p(0),p(1));
    }
    return{steer,thr,brake,nitro,drift,ability,emp,shk,shd,rep};
  }
  menuNav(up,down,left,right,a,b){
    if(this.vk)return this.vkNav(up,down,left,right,a,b);
    const scr=document.querySelector('.screen.on:not(#hud)');if(!scr)return;
    const items=[...scr.querySelectorAll('button,select,input')].filter(e=>e.offsetParent&&!e.disabled);if(!items.length)return;
    let i=items.indexOf(document.activeElement);
    const mv=d=>{i=i<0?0:(i+d+items.length)%items.length;items[i].focus();items[i].scrollIntoView({block:'nearest'})};
    if(this.edge('nu',up))mv(-1);if(this.edge('nd',down))mv(1);
    const el=document.activeElement,L=this.edge('nl',left),R=this.edge('nr',right);
    if(el?.tagName==='SELECT'){if(L||R){el.selectedIndex=Math.max(0,Math.min(el.options.length-1,el.selectedIndex+(R?1:-1)));el.dispatchEvent(new Event('change'))}}
    else if(el?.type==='range'){if(L||R){el.value=+el.value+(R?1:-1)*(+el.step||.05);el.dispatchEvent(new Event('input'))}}
    else if(el?.type==='color'){if(L||R){const n=parseInt(el.value.slice(1),16),r=n>>16,g=n>>8&255,bb=n&255,mx=Math.max(r,g,bb),mn=Math.min(r,g,bb);   // D-pad shifts the hue
      let h=mx===mn?0:mx===r?((g-bb)/(mx-mn))%6:mx===g?(bb-r)/(mx-mn)+2:(r-g)/(mx-mn)+4;h=((h*60+(R?30:-30))%360+360)%360;
      const c=(f)=>{const k=(f+h/60)%6;return Math.round(255*(1-Math.max(0,Math.min(1,Math.min(k,4-k)))*.85))};el.value='#'+[c(5),c(3),c(1)].map(v=>v.toString(16).padStart(2,'0')).join('');el.dispatchEvent(new Event('input'))}}
    else{if(L)mv(-1);if(R)mv(1)}
    if(this.edge('na',a)){const t=items.includes(el)?el:items[0];if(t.tagName==='INPUT'&&/text|password/.test(t.type))this.openVK(t);else t.click()}
    if(this.edge('nb',b))scr.querySelector('.back')?.click();
  }
  // On-screen keyboard for gamepad players (room codes, usernames, passwords)
  openVK(input){
    const rows=['ABCDEFGHIJ','KLMNOPQRST','UVWXYZ_123','4567890⌫✔'],box=document.createElement('div');box.id='vk';
    box.innerHTML=`<div class="vkv"></div>`+rows.map(r=>`<div>${[...r].map(c=>`<button>${c}</button>`).join('')}</div>`).join('')+'<p>D-pad: move · A: type · B: done</p>';
    document.body.append(box);this.vk={input,box,r:0,c:0,keys:rows.map(r=>[...r])};this.vkDraw();
    box.querySelectorAll('button').forEach(b=>b.onclick=()=>this.vkPress(b.textContent));
  }
  vkDraw(){const v=this.vk;if(!v)return;v.box.querySelector('.vkv').textContent=(v.input.type==='password'?'•'.repeat(v.input.value.length):v.input.value)||' ';
    v.box.querySelectorAll('button').forEach((b,k)=>{const r=Math.floor(k/10),c=k%10;b.classList.toggle('on',r===v.r&&c===v.c)})}
  vkPress(ch){const v=this.vk,i=v.input,max=+i.maxLength>0?+i.maxLength:30;
    if(ch==='✔')return this.closeVK();if(ch==='⌫')i.value=i.value.slice(0,-1);else if(i.value.length<max)i.value+=ch;
    i.dispatchEvent(new Event('input'));this.vkDraw()}
  closeVK(){const v=this.vk;if(!v)return;v.box.remove();this.vk=null;v.input.dispatchEvent(new Event('change'));v.input.focus()}
  vkNav(up,down,left,right,a,b){const v=this.vk;
    if(this.edge('nu',up))v.r=(v.r+3)%4;if(this.edge('nd',down))v.r=(v.r+1)%4;if(this.edge('nl',left))v.c=(v.c+9)%10;if(this.edge('nr',right))v.c=(v.c+1)%10;
    if(this.edge('na',a))this.vkPress(v.keys[v.r][v.c]);if(this.vk&&this.edge('nb',b))this.closeVK();if(this.vk)this.vkDraw()}
  // Controller vibration (where the browser and pad support it)
  rumble(ms=150,strong=.6){const gp=[...(navigator.getGamepads?.()||[])].find(g=>g&&g.connected);try{gp?.vibrationActuator?.playEffect('dual-rumble',{duration:ms,strongMagnitude:strong,weakMagnitude:strong*.6})}catch{}}
}
