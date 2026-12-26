import * as THREE from 'three';
import {loadModel,instanceModel} from './assets.js';
import {WIND} from './pbr.js';
// ================= Real scenery near the road (Poly Haven CC0 scans + Mint CC0 models) =================
// planReal() picks every spot synchronously (so procedural scenery can avoid them), spawnReal() loads the models and
// adds them as instanced meshes when they arrive. Far scenery stays procedural, which keeps the frame rate up.
// Spec: f file, n count, e [min,max] metres from the road edge, h [min,max] target height, wind sway, face = turn the
// model's front (+Z) to the road, along = long side along the road, block = keep-clear radius for other scenery,
// bare = winter tree (leaves left out), small = left out of reflections, snug = placed exactly beside the road (props), stack = 2-3 copies on top of each other.
const BIOMES={   // n = copies per km of track (scaled by the graphics preset), cap = most copies on one map
  palm:[{f:'coconut_palm_tree',n:22,cap:320,e:[6,40],h:[7,11],wind:.22},{f:'date_palm_tree',n:16,cap:240,e:[6,40],h:[5,8],wind:.2},
    {f:'wild_grass_clump',n:90,cap:1400,e:[2.5,24],h:[.6,1.1],small:1,wind:.08},{f:'shrub_02',n:30,cap:500,e:[3,35],h:[.8,1.5],small:1,wind:.06},
    {f:'namaqualand_boulder_04',n:12,cap:200,e:[5,45],h:[.8,2.5]},{f:'coast_rocks_05',n:6,cap:100,e:[7,45],h:[.6,1.4]},
    {f:'family_house',n:1.5,cap:12,e:[22,38],h:[7.6,8.4],face:1,block:9}],
  forest:[{f:'island_tree_01',n:35,cap:500,e:[6,42],h:[7,11],wind:.12},{f:'island_tree_02',n:35,cap:500,e:[6,42],h:[6,9],wind:.12},
    {f:'tree_small_02',n:40,cap:600,e:[5,38],h:[6,10],wind:.12},{f:'fern_02',n:70,cap:1100,e:[2.5,22],h:[.4,.7],small:1,wind:.05},
    {f:'rock_moss_set_01',n:12,cap:200,e:[4,35],h:[.6,1.4]},{f:'namaqualand_boulder_02',n:8,cap:130,e:[5,40],h:[1,2.4]},{f:'dead_tree_trunk_02',n:8,cap:130,e:[4,30],h:[.7,1.1]}],
  snowpine:[{f:'island_tree_01',n:30,cap:450,e:[6,45],h:[7,11],wind:.05,snow:1,bare:1},{f:'tree_small_02',n:40,cap:600,e:[5,40],h:[6,10],wind:.05,snow:1,bare:1},
    {f:'island_tree_02',n:25,cap:400,e:[6,45],h:[6,9],wind:.05,snow:1,bare:1},{f:'namaqualand_boulder_02',n:12,cap:180,e:[5,40],h:[1,2.6],snow:1}],
  desert:[{f:'saguaro_cactus',n:40,cap:600,e:[5,50],h:[3,6]},{f:'quiver_tree_01',n:12,cap:200,e:[7,50],h:[3.5,6],wind:.05},{f:'dead_tree_trunk_02',n:8,cap:130,e:[4,35],h:[.7,1.1]},
    {f:'shrub_02',n:45,cap:700,e:[3,40],h:[.7,1.3],small:1,dry:1},{f:'namaqualand_boulder_04',n:25,cap:400,e:[5,55],h:[1,4.5]},{f:'namaqualand_boulder_02',n:20,cap:320,e:[4,50],h:[1,3]}],
  city:[{f:'brick_apartment_building',n:5,cap:40,e:[15,24],h:[18,22],face:1,block:13},{f:'fire_hydrant',n:10,cap:80,snug:[2.8,3.6],h:[.8,.85]},
    {f:'traffic_cone',n:8,cap:70,snug:[1.4,2.2],h:[.7,.72]},{f:'concrete_road_barrier',n:5,cap:50,snug:[1.6,2.4],h:[.8,.84],along:1}],
  industry:[{f:'modular_factory_facade',n:2.5,cap:16,e:[22,40],h:[28,30],face:1,block:30},{f:'Barrel_01',n:20,cap:160,snug:[3,16],h:[.88,.9],stack:0},
    {f:'old_tyre',n:16,cap:130,snug:[2.5,14],h:[.6,.6],stack:1},{f:'concrete_road_barrier',n:8,cap:70,snug:[1.7,2.6],h:[.8,.84],along:1},{f:'traffic_cone',n:8,cap:70,snug:[1.4,2.2],h:[.7,.72]}],
  arena:[{f:'old_tyre',n:40,cap:120,snug:[1.3,2.6],h:[.6,.6],stack:1},{f:'traffic_cone',n:16,cap:50,snug:[1.2,2],h:[.7,.72]},{f:'Barrel_01',n:8,cap:30,snug:[2,4],h:[.88,.9]}]
};
export const realBiome=fl=>!!BIOMES[fl];
export const REAL_NEAR=60;   // procedural trees stay beyond this distance when real ones are used

// c: {fl, seed, density, L (track length m), P,T,R,Wd,N, near, heightAt, inSc, sea}. Returns {items, blocked(x,z,r)}.
export function planReal(c){
  let s=c.seed>>>0||1;const rnd=()=>((s=Math.imul(s^s>>>15,s|1)+0x6D2B79F5|0)>>>0)/4294967296;
  const G=new Map(),cell=10,key=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
  const blocked=(x,z,r=0)=>{for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){const l=G.get((Math.floor(x/cell)+i)+','+(Math.floor(z/cell)+j));if(l)for(const b of l)if(Math.hypot(b.x-x,b.z-z)<b.r+r)return true}return false};
  const block=(x,z,r)=>{const k=key(x,z);(G.get(k)||G.set(k,[]).get(k)).push({x,z,r})};
  const items=[];
  for(const sp of BIOMES[c.fl]||[]){const want=Math.round(Math.min(sp.cap,sp.n*c.L/1000)*c.density),list=[];let tries=0;
    while(list.length<want&&tries++<want*30){const i=Math.floor(rnd()*c.N),side=rnd()<.5?-1:1,p=c.P[i],r=c.R[i],t=c.T[i];
      const off=sp.snug?sp.snug[0]+rnd()*(sp.snug[1]-sp.snug[0]):sp.e[0]+rnd()**1.3*(sp.e[1]-sp.e[0]);
      const along=(rnd()-.5)*8,x=p.x+r.x*side*(c.Wd[i]/2+off)+t.x*along,z=p.z+r.z*side*(c.Wd[i]/2+off)+t.z*along;
      const nn=c.near(x,z),minE=sp.snug?sp.snug[0]-1.2:sp.e[0];if(nn.e<minE-(sp.snug?0:4)||c.inSc(x,z)||(c.sea&&z<-25))continue;   // too close to another stretch of road
      const rad=sp.block||(sp.snug?.6:1.2);if(blocked(x,z,rad))continue;
      if(sp.snug&&p.y-(c.P[i].yb??p.y)>1.5)continue;   // no props on bridges
      const y=c.heightAt(x,z)+(nn.e<2.5?.3:0);
      let ry=rnd()*Math.PI*2;if(sp.face)ry=Math.atan2(-side*r.x,-side*r.z);if(sp.along)ry=Math.atan2(t.x,t.z)+Math.PI/2+(rnd()-.5)*.1;
      const h=sp.h[0]+rnd()*(sp.h[1]-sp.h[0]),n=sp.stack!=null&&rnd()<.6?2+Math.floor(rnd()*2):1;
      for(let k=0;k<n;k++)list.push({x,y:y+(sp.stack?k*h*1.0:0)-(sp.face?.4:.05),z,ry:ry+(sp.stack?k*.7:0),h,lay:sp.stack?k:0});
      block(x,z,sp.block||(sp.snug?.5:sp.h[1]*.18))}
    items.push({sp,list})}
  return{items,blocked}}

// Loads the models and adds them to the scene. Snow and dry-grass looks, and wind, are added to copies of the materials.
export function spawnReal(scene,plan,o={}){
  const dummy=new THREE.Object3D(),alive={on:true},meshes=[];
  for(const {sp,list} of plan.items){if(!list.length)continue;
    loadModel('env/'+sp.f+'.glb').then(m=>{if(!m||!alive.on)return;
      const H=Math.max(.01,m.box.max.y-m.box.min.y),mats=list.map(q=>{const k=q.h/H;dummy.position.set(q.x,q.y-m.box.min.y*k,q.z);dummy.rotation.set(0,q.ry,0);dummy.scale.setScalar(k);dummy.updateMatrix();return dummy.matrix.clone()});
      if(sp.bare)m={...m,parts:m.parts.filter(p=>!/lea[fv]/i.test(p.mat.name||''))};
      meshes.push(...instanceModel(scene,m,mats,{layer:sp.small?1:0,shadow:!sp.small&&!sp.snug,material:src=>look(src,sp,H)}))})}
  // Only chunks near the camera are drawn (o.range metres); the rest of the road keeps its procedural scenery
  const R2=(o.range||450)**2;let last=-1;
  const update=(cam,now)=>{if(now-last<200)return;last=now;for(const x of meshes){const c=x.boundingSphere.center,dx=c.x-cam.x,dz=c.z-cam.z;x.visible=dx*dx+dz*dz<R2+x.boundingSphere.radius**2}};
  return{dispose(){alive.on=false;meshes.forEach(x=>{x.parent?.remove(x);x.dispose()})},meshes,update}}

// Material tweaks: wind sway (height-weighted), snow on upward faces, sun-bleached look for desert scrub
function look(src,sp,H){if(!sp.wind&&!sp.snow&&!sp.dry)return src;
  const m=src.clone(),wind=sp.wind||0;
  m.onBeforeCompile=sh=>{sh.uniforms.uTime=WIND.uTime;sh.uniforms.uWind=WIND.uWind;
    if(wind)sh.vertexShader='uniform float uTime,uWind;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      {vec3 ip=vec3(0.);
      #ifdef USE_INSTANCING
      ip=instanceMatrix[3].xyz;
      #endif
      float k=clamp(transformed.y/${H.toFixed(2)},0.,1.);k*=k;float ph=uTime*1.6+ip.x*.07+ip.z*.05;
      transformed.x+=(sin(ph)+.4*sin(ph*2.6+1.))*${(wind*H).toFixed(3)}*k*uWind*.25;transformed.z+=cos(ph*.8)*${(wind*H*.6).toFixed(3)}*k*uWind*.25;}`);
    if(sp.snow||sp.dry)sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      ${sp.snow?'{vec3 wn=inverseTransformDirection(normalize(vNormal),viewMatrix);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.95,.99),smoothstep(.35,.75,wn.y)*.85);}':''}
      ${sp.dry?'{float l=dot(diffuseColor.rgb,vec3(.3,.6,.1));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l*1.25,l*1.05,l*.7),.75);}':''}`)};
  m.customProgramCacheKey=()=>'real'+wind+(sp.snow?'s':'')+(sp.dry?'d':'')+H.toFixed(1);return m}
