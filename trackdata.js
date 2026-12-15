// Shared by browser and server (no DOM): map data + deterministic track sampling used for server-side validation.
import * as THREE from 'three';
export const MAPS={
 sunset:{name:'SUNSET COAST',km:1,diff:'Easy',W:14,el:[3,2],br:[[.52,.58,4]],tn:[],wd:[[.05,.13,19],[.78,.86,10]],
  pts:[[0,0],[100,0],[190,0],[255,2],[298,22],[300,55],[262,70],[200,62],[150,70],[120,100],[150,130],[120,165],[70,170],[40,140],[-10,150],[-40,110],[-35,50],[-15,15]],
  th:{tod:'sunset',sky:['1.,.72,.45','.95,.35,.45','.18,.12,.4'],fog:0xffa070,ground:0xf1cf8c,sea:1,deco:'palm',dc:0x8a5a2b,mt:0x5a3d8a,sunc:0xffb070,si:2.4,hemi:1.1,exp:1,wx:'clear'}},
 canyon:{name:'CANYON RUN',km:3,diff:'Medium',W:10,el:[12,3],br:[[.2,.27,7]],tn:[],
  t:'S120 ch80 S100 R35:180 S60 sw70 S80 L35:180 S300 CH70 S95 L60:90 S150 SW90 S80 L60:90 S375 L60:90 S300 L60:90 S60',wd:[[.3,.38,7],[.62,.68,14]],
  th:{tod:'day',sky:['.98,.75,.5','.9,.5,.3','.25,.2,.45'],fog:0xe0a070,ground:0xc9763f,deco:'rock',dc:0xa8542a,mt:0x8a4524,sunc:0xffc890,si:2.6,hemi:1,exp:1,wx:'clear'}},
 neon:{name:'NEON CITY',km:5,diff:'Hard',W:12,el:[3,2],br:[[.35,.42,6]],tn:[[.6,.7]],
  t:'S150 CH70 S150 L50:90 S200 SW80 S150 R35:180 S450 ch70 S100 sw70 S120 L35:180 S663 CH70 S282 L60:90 S300 sw90 S230 L60:90 S250 ch80 S250 L60:90 S190',wd:[[.2,.26,9],[.45,.5,17]],
  th:{tod:'night',sky:['.1,.05,.25','.05,.02,.15','.02,0.,.08'],fog:0x1a0d3a,ground:0x1c1930,deco:'bld',dc:0xff2fd0,city:1,traffic:10,mt:0x2a1a5a,sunc:0x7a8cff,si:.9,hemi:.55,exp:1.15,wx:'rain'}},
 mountain:{name:'MOUNTAIN RUSH',km:10,diff:'Expert',W:12,el:[25,4],br:[[.15,.2,10],[.7,.76,12]],tn:[[.4,.47],[.85,.9]],
  t:'S500 sw200 S400 R50:180 S80 L50:180 S400 CH220 S400 L50:180 S80 R50:180 S300 L240:180 S800 SW200 S400 R50:180 S80 L50:180 S545 ch200 S300 L50:180 S80 R50:180 S300 L240:180 S300',wd:[[.05,.1,17],[.3,.38,8],[.72,.78,9]],
  th:{tod:'morning',sky:['.75,.85,1.','.45,.65,.95','.2,.35,.7'],fog:0xbcd4f0,ground:0x5d8a4a,deco:'rock',dc:0x2f7a3a,mt:0x7a8aa0,sunc:0xfff0d0,si:2.6,hemi:1.1,exp:1,wx:'cloudy'}},
 coastal:{name:'COASTAL RUN',km:2,diff:'Easy',W:13,el:[4,2],br:[[.4,.48,6]],tn:[],
  t:'S150 L50:90 S100 sw60 S80 L40:90 S120 R40:90 S100 L40:180 S200 L50:90 S90',wd:[[.1,.18,17],[.7,.76,10]],
  th:{tod:'day',sky:['1.,.6,.4','.85,.4,.5','.2,.15,.45'],fog:0xff9a70,ground:0xe6c98f,sea:1,traffic:5,deco:'palm',dc:0x7a4f25,mt:0x4a3a7a,sunc:0xffa060,si:2.3,hemi:1,exp:1,wx:'clear'}},
 snow:{name:'SNOW VALLEY',km:3,diff:'Medium',W:12,el:[10,3],br:[[.55,.6,6]],tn:[[.25,.31]],
  t:'S200 R50:90 S100 L40:180 S150 CH60 S150 L50:90 S200 L60:90 S120 R40:90 S150 L50:180 S100',wd:[[.05,.12,16],[.7,.76,9]],
  th:{tod:'day',sky:['.85,.9,1.','.65,.75,.9','.4,.5,.7'],fog:0xdfe8f2,ground:0xeef3f8,deco:'rock',dc:0x2f5d3a,mt:0xc8d4e2,sunc:0xfff6ea,si:2.2,hemi:1.2,exp:1,wx:'snow'}},
 desert:{name:'DESERT STORM',km:4,diff:'Medium',W:13,el:[8,2],br:[[.3,.36,7]],tn:[],
  t:'S300 L80:90 S200 sw80 S150 R60:90 S120 L60:180 S400 CH80 S200 L80:90 S250 R70:90 S150 L70:90 S300 L60:90',wd:[[.12,.2,18],[.55,.6,9]],
  th:{tod:'day',sky:['1.,.8,.55','.95,.62,.35','.45,.35,.5'],fog:0xd9a066,ground:0xd9b26f,deco:'rock',dc:0xb5651d,mt:0x9a5b2e,sunc:0xffd8a0,si:2.6,hemi:1,exp:1,wx:'sand'}},
 industrial:{name:'INDUSTRIAL ZONE',km:7,diff:'Hard',W:15,el:[6,3],br:[[.2,.25,8],[.62,.67,8]],tn:[[.42,.5]],
  t:'S500 L60:90 S300 ch80 S300 R60:90 S200 L60:90 S400 L80:90 S600 SW90 S300 L60:90 S200 R60:90 S200 L60:90 S500 sw90 S300 L60:90 S200',wd:[[.08,.15,20],[.8,.86,11]],
  th:{tod:'night',sky:['.25,.22,.25','.15,.13,.17','.06,.05,.08'],fog:0x2a2628,ground:0x3a3836,deco:'bld',dc:0xff7a1a,city:1,traffic:7,mt:0x3d3a3f,sunc:0xffd0a0,si:.8,hemi:.5,exp:1.15,wx:'fog'}},
 arena:{name:'BATTLE ARENA',km:.8,diff:'Combat',W:34,arena:true,el:[0,1],br:[],tn:[],t:'S150 L60:180 S150 L60:180',
  th:{tod:'night',sky:['.1,.1,.15','.05,.05,.1','.02,.02,.05'],fog:0x15161c,ground:0x2c2f36,deco:'bld',dc:0x9aa3b5,mt:0x30333a,sunc:0xdde6ff,si:1,hemi:.6,exp:1.1,wx:'clear',city:1}}
};
// Tiny track language (metres): Sxxx straight, Lr:deg / Rr:deg arc, ch/CH chicane, sw/SW S-curve (radius = number).
// Net turning must be +360 deg; any leftover position error is spread evenly along the lap.
function turtle(spec){
  let x=0,z=0,h=0;const pts=[[0,0]];
  const arc=(s,r,deg)=>{const n=Math.max(2,Math.ceil(deg/10)),da=s*deg*Math.PI/180/n,c=2*r*Math.sin(Math.abs(da)/2);
    for(let i=0;i<n;i++){const hm=h+da/2;x+=Math.sin(hm)*c;z+=Math.cos(hm)*c;h+=da;pts.push([x,z])}};
  const M={ch:[[-1,25],[1,50],[-1,25]],CH:[[1,25],[-1,50],[1,25]],sw:[[1,40],[-1,80],[1,40]],SW:[[-1,40],[1,80],[-1,40]]};
  for(const t of spec.split(/\s+/)){const m=t.match(/^([A-Za-z]+)([\d.]+)(?::([\d.]+))?$/),k=m[1],v=+m[2];
    if(k==='S'){const n=Math.ceil(v/40);for(let i=0;i<n;i++){x+=Math.sin(h)*v/n;z+=Math.cos(h)*v/n;pts.push([x,z])}}
    else if(k==='L'||k==='R')arc(k==='L'?1:-1,v,+m[3]);else M[k].forEach(([s,d])=>arc(s,v,d))}
  const n=pts.length-1,[ex,ez]=pts[n];pts.pop();
  return pts.map(([a,b],i)=>[a-ex*i/n,b-ez*i/n]);
}
export function computeTrack(map){
  const L=map.km*1000,N=L/2,V=THREE.Vector3;
  let pts=(map.t?turtle(map.t):map.pts).map(([x,z])=>new V(x,0,z)),c=new THREE.CatmullRomCurve3(pts,true,'centripetal');c.arcLengthDivisions=4000;
  const k=L/c.getLength();pts=pts.map(p=>p.multiplyScalar(k));
  c=new THREE.CatmullRomCurve3(pts,true,'centripetal');c.arcLengthDivisions=4000;
  const P=c.getSpacedPoints(N).slice(0,N),T=P.map((_,i)=>P[(i+1)%N].clone().sub(P[(i-1+N)%N]).setY(0).normalize()),R=T.map(t=>new V(-t.z,0,t.x));
  const sm=x=>x*x*(3-2*x);   // vertical profile: rolling hills + smooth bridge ramps (x/z geometry untouched)
  P.forEach((p,i)=>{const f=i/N;let y=map.el?map.el[0]*Math.sin(Math.PI*map.el[1]*f)**2:0;
    p.yb=y;for(const[a,b,h]of map.br||[])y+=h*sm(Math.max(0,Math.min(1,(f-a)/.02,(b-f)/.02)));p.y=y});   // yb = ground level (without bridges)
  const Wd=P.map((_,i)=>{const f=i/N;let w=map.W;for(const[a,b,v]of map.wd||[])w+=(v-map.W)*sm(Math.max(0,Math.min(1,(f-a)/.015,(b-f)/.015)));return w});   // wide/narrow sections
  const t={P,T,R,N,seg:L/N,L,W:map.W,Wd};t.sc=map.arena||map.km<2?null:findShortcut(t,map);return t;
}

// Starting grid: slot 0/1 on the first row, 2/3 seven metres behind, etc. Shared by browser and server.
export function gridPos(t,slot){
  const row=Math.floor(slot/2),back=Math.round(row*7/t.seg),i=(t.N-back)%t.N,side=slot%2?1:-1,p=t.P[i],r=t.R[i],d=t.T[i];
  return{x:p.x+r.x*side*3,z:p.z+r.z*side*3,h:Math.atan2(d.x,d.z),i,total:-back*t.seg};
}

// ---------- Shortcuts: a dirt road that cuts across a hairpin. Found automatically, same result on browser and server.
function findShortcut(t,map){
  const{P,N,seg,L,Wd}=t,inTn=i=>(map.tn||[]).some(([a,b])=>i/N>a-.02&&i/N<b+.02)||(map.br||[]).some(([a,b])=>i/N>a-.03&&i/N<b+.03);
  let best=null;
  for(let i=0;i<N;i+=6)for(let j=i+Math.ceil(220/seg);j<N&&(j-i)*seg<L*.38;j+=6){
    if(inTn(i)||inTn(j))continue;
    const g=Math.hypot(P[i].x-P[j].x,P[i].z-P[j].z),save=(j-i)*seg-g;
    if(g<40||g>160||save<90||save>Math.min(320,L*.1)||[1,2,3].some(c=>Math.round(N*c/4)>i-10&&Math.round(N*c/4)<j+10)||Math.abs(P[i].yb-P[j].yb)>4||(best&&save<=best.save))continue;
    let ok=true;   // the dirt road must not touch any other part of the track
    for(let u=.12;u<=.88&&ok;u+=.04){const x=P[i].x+(P[j].x-P[i].x)*u,z=P[i].z+(P[j].z-P[i].z)*u;
      for(let k=0;k<N;k+=2){const di=Math.min(Math.abs(k-i),N-Math.abs(k-i)),dj=Math.min(Math.abs(k-j),N-Math.abs(k-j));if(di<25||dj<25)continue;const d=Math.hypot(P[k].x-x,P[k].z-z);if(d<Wd[k]/2+12){ok=false;break}}}
    if(ok)best={i,j,save,ax:P[i].x,az:P[i].z,bx:P[j].x,bz:P[j].z,ya:P[i].yb,yb:P[j].yb,len:g,w:9};
  }
  return best;
}
// Where is (x,z) relative to the shortcut? u = 0..1 along it, d = sideways distance.
export function scProject(sc,x,z){const dx=sc.bx-sc.ax,dz=sc.bz-sc.az,u=((x-sc.ax)*dx+(z-sc.az)*dz)/(sc.len*sc.len),d=Math.abs((x-sc.ax)*dz-(z-sc.az)*dx)/sc.len;return{u,d,in:u>-.02&&u<1.02&&d<sc.w/2}}
export function nearestIdx(t,x,z,center,win){let best=1e9,bi=center;for(let k=-win;k<=win;k++){const i=(center+k+t.N)%t.N,q=t.P[i],e=(q.x-x)**2+(q.z-z)**2;if(e<best){best=e;bi=i}}return bi}
// ---------- Traffic: positions are a pure function of time, so every player sees the same cars without extra network data.
export function trafficAt(t,map,time,out=[]){
  const n=map.th.traffic||0;out.length=n;
  for(let k=0;k<n;k++){const sp=11+(k*7919%7),d=((k/n)*t.L+sp*time)%t.L,i=Math.floor(d/t.seg)%t.N,lane=(k%2?1:-1)*t.Wd[i]*.22,p=t.P[i],r=t.R[i],dir=t.T[i];
    out[k]={x:p.x+r.x*lane,z:p.z+r.z*lane,y:p.y,h:Math.atan2(dir.x,dir.z),k}}
  return out;
}
