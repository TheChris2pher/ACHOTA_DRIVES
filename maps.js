import * as THREE from 'three';
import {Sky} from './sky.js';
import {MAPS,computeTrack,scProject} from './trackdata.js';export {MAPS};
import {qOf,coneGeo,coneMat} from './fx.js';
import {planReal,spawnReal,realBiome,REAL_NEAR} from './scenery.js';
import {normalFrom,asphaltPBR,puddleTex,rockSet,concreteSet,waveNormal,addWind,tuftGeo} from './pbr.js';

// ---------- Small helpers: repeatable random numbers, smooth noise, canvas textures ----------
const rng=seed=>()=>((seed=Math.imul(seed^seed>>>15,seed|1)+0x6D2B79F5|0)>>>0)/4294967296;
const hash=(x,z)=>{const h=Math.sin(x*127.1+z*311.7)*43758.5453;return h-Math.floor(h)};
const vnoise=(x,z)=>{const xi=Math.floor(x),zi=Math.floor(z),xf=x-xi,zf=z-zi,u=xf*xf*(3-2*xf),v=zf*zf*(3-2*zf),a=hash(xi,zi),b=hash(xi+1,zi),c=hash(xi,zi+1),d=hash(xi+1,zi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
const fbm=(x,z,o=5)=>{let s=0,a=.5,f=1;for(let i=0;i<o;i++){s+=a*vnoise(x*f,z*f);a*=.5;f*=2.03}return s};
const sm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const tex=(w,h,draw,rep)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;if(rep){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep)}return t};
const speckle=(g,w,h,n,cols,sz=2,r=Math.random)=>{for(let i=0;i<n;i++){g.fillStyle=cols[i%cols.length];g.fillRect(r()*w,r()*h,sz*(.5+r()),sz*(.5+r()))}};

// Landscape style per map: hill height, mountain height, ground colours, what grows there.
const BIO={
 sunset:{amp:5,mt:260,g1:0xd8c08a,g2:0x7d8a3c,rock:0x8a7560,flora:'palm',rocks:.25},
 coastal:{amp:8,mt:320,g1:0xd6c391,g2:0x5f7d34,rock:0x7c7468,flora:'palm',rocks:.3},
 canyon:{amp:18,mt:380,g1:0xc06a35,g2:0x9b4f28,rock:0x8a3f22,flora:'desert',rocks:1},
 desert:{amp:10,mt:240,g1:0xdcb878,g2:0xc89b5a,rock:0xa0683a,flora:'desert',rocks:.6},
 neon:{amp:1,mt:150,g1:0x2a2a2e,g2:0x34362f,rock:0x444448,flora:'city'},
 industrial:{amp:1,mt:130,g1:0x3b3a37,g2:0x4a4940,rock:0x555555,flora:'industry'},
 mountain:{amp:32,mt:620,g1:0x4d6e32,g2:0x34521f,rock:0x6e6a64,flora:'forest',snow:300,rocks:.5},
 snow:{amp:24,mt:520,g1:0xeef2f6,g2:0xdde5ee,rock:0x6c6f75,flora:'snowpine',snow:-1e9,rocks:.4},
 arena:{amp:.5,mt:120,g1:0x2c2f36,g2:0x34373e,rock:0x555555,flora:'arena'}
};

export function buildTrack(scene,map,renderer,gfx='high',mirror=null){
  const LOW=gfx==='low',Q=LOW?.4:1,QP=qOf(gfx),vol=[];   // QP: graphics preset (grass density, etc.)   // low graphics: coarser terrain, less scenery
  const id=Object.keys(MAPS).find(k=>MAPS[k]===map)||'sunset',B=BIO[id]||BIO.sunset,th=map.th,t=computeTrack(map),{P,T,R,N,seg,Wd,L,sc}=t,rnd=rng(id.length*7919+N);
  const d=new THREE.Object3D(),std=(c,o={})=>new THREE.MeshStandardMaterial({color:c,...o});

  // ---------- Distance field: how far every ground point is from the road (and the road's height there) ----------
  const RS=P.map((p,i)=>({x:p.x,z:p.z,yb:p.yb,hw:Wd[i]/2}));
  if(sc)for(let u=0;u<=1;u+=2/sc.len)RS.push({x:sc.ax+(sc.bx-sc.ax)*u,z:sc.az+(sc.bz-sc.az)*u,yb:sc.ya+(sc.yb-sc.ya)*u,hw:sc.w/2});
  let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;P.forEach(p=>{x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)});
  const cx=(x0+x1)/2,cz=(z0+z1)/2,M=420,CELL=8,gx0=x0-M,gz0=z0-M,GW=Math.ceil((x1-x0+2*M)/CELL)+1,GH=Math.ceil((z1-z0+2*M)/CELL)+1;
  const gi=new Int32Array(GW*GH).fill(-1),gd=new Float32Array(GW*GH).fill(1e9);
  const cellD=(c,k)=>{const x=gx0+(c%GW)*CELL,z=gz0+Math.floor(c/GW)*CELL,s=RS[k];return Math.hypot(s.x-x,s.z-z)};
  RS.forEach((s,k)=>{const a=Math.round((s.x-gx0)/CELL),b=Math.round((s.z-gz0)/CELL);if(a<0||b<0||a>=GW||b>=GH)return;const c=b*GW+a,dd=cellD(c,k);if(dd<gd[c]){gd[c]=dd;gi[c]=k}});
  const relax=(c,n)=>{const k=gi[n];if(k<0)return;const dd=cellD(c,k);if(dd<gd[c]){gd[c]=dd;gi[c]=k}};
  for(let b=0;b<GH;b++)for(let a=0;a<GW;a++){const c=b*GW+a;if(a>0)relax(c,c-1);if(b>0){relax(c,c-GW);if(a>0)relax(c,c-GW-1);if(a<GW-1)relax(c,c-GW+1)}}
  for(let b=GH-1;b>=0;b--)for(let a=GW-1;a>=0;a--){const c=b*GW+a;if(a<GW-1)relax(c,c+1);if(b<GH-1){relax(c,c+GW);if(a<GW-1)relax(c,c+GW+1);if(a>0)relax(c,c+GW-1)}}
  const near=(x,z)=>{const a=Math.round((x-gx0)/CELL),b=Math.round((z-gz0)/CELL);
    if(a<0||b<0||a>=GW||b>=GH)return{e:600+Math.max(0,Math.max(gx0-x,x-(gx0+GW*CELL),gz0-z,z-(gz0+GH*CELL))),yb:0};
    const k=gi[b*GW+a];if(k<0)return{e:1e4,yb:0};const s=RS[k];return{e:Math.hypot(s.x-x,s.z-z)-s.hw,yb:s.yb}};
  const natural=(x,z,e)=>B.amp*(fbm(x/160+7,z/160)-.45)*2+B.mt*sm(300,1300,e)*(.35+fbm(x/700,z/700+3,4))**1.6;
  const heightAt=(x,z)=>{const n=near(x,z);if(n.e<2.5)return n.yb-.3;
    const base=n.yb*(1-sm(40,350,n.e)),far=base+natural(x,z,n.e);let y=n.yb-.3+(far-(n.yb-.3))*sm(2.5,48,n.e);
    if(n.e<70)y=Math.max(y,n.yb-6);
    if(th.sea&&z<-30)y=Math.min(y,-8*sm(-30,-140,z)+(1-sm(-30,-140,z))*y);
    return y};

  // ---------- Sky (physical atmosphere), stars, sun, ambient ----------
  scene.fog=new THREE.Fog(th.fog,150,950);
  const sky=new Sky();sky.scale.setScalar(3000);scene.add(sky);
  const su=sky.material.uniforms;
  const starsG=new THREE.BufferGeometry(),sa=new Float32Array(2400*3);for(let i=0;i<sa.length;i+=3){const u=rnd()*2-1,a=rnd()*6.283,r=Math.sqrt(1-u*u);sa[i]=r*Math.cos(a)*2800;sa[i+1]=Math.abs(u)*2800;sa[i+2]=r*Math.sin(a)*2800}
  starsG.setAttribute('position',new THREE.BufferAttribute(sa,3));
  const stars=new THREE.Points(starsG,new THREE.PointsMaterial({color:0xffffff,size:1.6,sizeAttenuation:false,fog:false,transparent:true,opacity:.9,depthWrite:false}));stars.frustumCulled=false;scene.add(stars);
  const hemi=new THREE.HemisphereLight(0xcfe2ff,0x5a4a3a,1);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffffff,2.4);sun.castShadow=true;sun.shadow.mapSize.set(LOW?1024:2048,LOW?1024:2048);
  Object.assign(sun.shadow.camera,{left:-80,right:80,top:80,bottom:-80,near:1,far:600});sun.shadow.bias=-.0004;sun.shadow.normalBias=.02;scene.add(sun,sun.target);
  const sunDir=new THREE.Vector3(0,1,0);

  // Clouds
  const cloudTex=tex(256,128,(g,w,h)=>{for(let i=0;i<26;i++){const x=40+rnd()*176,y=50+rnd()*40,r=18+rnd()*34,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'#ffffffcc');gr.addColorStop(1,'#ffffff00');g.fillStyle=gr;g.fillRect(0,0,w,h)}});
  const cloudMat=new THREE.SpriteMaterial({map:cloudTex,fog:false,transparent:true,depthWrite:false,opacity:.85}),clouds=new THREE.Group();
  for(let i=0;i<46;i++){const s=new THREE.Sprite(cloudMat),a=rnd()*6.283,r=500+rnd()*2200;s.position.set(Math.cos(a)*r,420+rnd()*500,Math.sin(a)*r);s.scale.set(380+rnd()*520,140+rnd()*140,1);clouds.add(s)}
  scene.add(clouds);

  // Environment map (reflections on paint, glass, water and wet roads) generated from the sky
  const pmrem=renderer?new THREE.PMREMGenerator(renderer):null,envScene=new THREE.Scene();let envRT=null;
  const winMats=[],glowMats=[];
  function setSky(p){   // p = time-of-day preset from main.js
    const el=THREE.MathUtils.degToRad(p.elev),az=THREE.MathUtils.degToRad(p.az);sunDir.setFromSphericalCoords(1,Math.PI/2-el,az);
    su.sunPosition.value.copy(sunDir);su.turbidity.value=p.turb;su.rayleigh.value=p.ray;su.mieCoefficient.value=.005;su.mieDirectionalG.value=.8;
    const night=p.elev<0;stars.visible=night;stars.material.opacity=night?.9:0;
    sun.color.set(p.sunc);hemi.color.set(p.sky||0xcfe2ff);hemi.groundColor.set(B.g1).multiplyScalar(.5);
    cloudMat.color.set(p.cloud||0xffffff);cloudMat.opacity=night?.25:.85;
    winMats.forEach(m=>m.emissiveIntensity=night?1.25:p.elev<8?.5:.04);glowMats.forEach(m=>m.emissiveIntensity=night?2.2:p.elev<8?1:.25);
    if(pmrem){const s2=new Sky();s2.scale.setScalar(1000);Object.assign(s2.material.uniforms.sunPosition.value,sunDir);
      ['turbidity','rayleigh','mieCoefficient','mieDirectionalG'].forEach(k=>s2.material.uniforms[k].value=su[k].value);
      if(night){s2.material.uniforms.sunPosition.value.set(0,.05,-1)}   // gentle twilight reflections at night
      envScene.clear();envScene.add(s2);const rt=pmrem.fromScene(envScene,0.02);envRT?.dispose();envRT=rt;scene.environment=rt.texture;
      scene.environmentIntensity=night?.12:p.elev<8?.6:1;s2.geometry.dispose();s2.material.dispose()}
  }

  // ---------- Terrain: fine mesh around the track + coarse mesh out to the horizon ----------
  const detail=tex(256,256,(g,w,h)=>{g.fillStyle='#d8d8d8';g.fillRect(0,0,w,h);speckle(g,w,h,5000,['#ffffff22','#00000018','#ffffff10','#0000002a'],3,rnd)});
  detail.wrapS=detail.wrapT=THREE.RepeatWrapping;const detailN=normalFrom(detail.image,2.2,.25);
  const cG1=new THREE.Color(B.g1),cG2=new THREE.Color(B.g2),cR=new THREE.Color(B.rock),cS=new THREE.Color(0xf4f7fa),cV=new THREE.Color(B.g1).multiplyScalar(.75),cMt=new THREE.Color(th.mt||B.rock);
  function terrainMesh(w,h,segX,segZ,ox,oz,lower){
    const g=new THREE.PlaneGeometry(w,h,segX,segZ);g.rotateX(-Math.PI/2);const pos=g.attributes.position,col=new Float32Array(pos.count*3),c=new THREE.Color(),uv=g.attributes.uv;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i)+ox,z=pos.getZ(i)+oz,n=near(x,z);let y=heightAt(x,z);
      if(lower&&x>gx0+CELL&&x<gx0+(GW-2)*CELL&&z>gz0+CELL&&z<gz0+(GH-2)*CELL)y-=4;   // hidden under the fine mesh
      pos.setXYZ(i,x,y,z);uv.setXY(i,x/9,z/9);
      const sl=Math.abs(heightAt(x+6,z)-y)+Math.abs(heightAt(x,z+6)-y),v=fbm(x/90,z/90,3);
      c.copy(cG1).lerp(cG2,sm(.35,.7,v));
      if(n.e<9)c.lerp(cV,.5);
      c.lerp(cR,sm(4,10,sl)*.9);if(y>120)c.lerp(cMt,sm(120,260,y)*.7);
      if(B.snow!=null&&y>B.snow)c.lerp(cS,sm(B.snow,B.snow+60,y)*(1-sm(6,12,sl)*.6));
      col.set([c.r,c.g,c.b],i*3)}
    g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals();
    const m=new THREE.Mesh(g,std(0xffffff,{vertexColors:true,map:detail,normalMap:detailN,normalScale:new THREE.Vector2(.8,.8),roughness:.97}));m.receiveShadow=true;scene.add(m);return m}
  const fw=GW*CELL,fh=GH*CELL;
  terrainMesh(fw,fh,Math.min(LOW?200:380,Math.ceil(fw/(LOW?14:9))),Math.min(LOW?200:380,Math.ceil(fh/(LOW?14:9))),gx0+fw/2,gz0+fh/2,false);
  terrainMesh(9000,9000,LOW?80:150,LOW?80:150,cx,cz,true);

  // Sea
  let seaN=null;
  if(th.sea){seaN=waveNormal();seaN.repeat.set(220,110);
    const sm_=std(0x0d4a63,{roughness:.08,metalness:.1,transparent:true,opacity:.95,normalMap:seaN,normalScale:new THREE.Vector2(.55,.55)});mirror?.attach(sm_,{str:1});
    const w=new THREE.Mesh(new THREE.PlaneGeometry(12000,6000),sm_);w.rotation.x=-Math.PI/2;w.position.set(cx,-.8,-3040);w.layers.set(1);scene.add(w)}

  // ---------- Road: asphalt ribbon ----------
  const pos=[],uv=[],nor=[],ix=[];
  for(let i=0;i<=N;i++){const p=P[i%N],r=R[i%N],v=i*seg/16,w2=Wd[i%N]/2;
    pos.push(p.x-r.x*w2,p.y+.03,p.z-r.z*w2,p.x+r.x*w2,p.y+.03,p.z+r.z*w2);uv.push(0,v,1,v);nor.push(0,1,0,0,1,0);
    if(i<N){const a=i*2;ix.push(a,a+1,a+2,a+1,a+3,a+2)}}
  const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));rg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  rg.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));rg.setIndex(ix);
  const roadTex=tex(512,512,(g,w,h)=>{g.fillStyle='#38393e';g.fillRect(0,0,w,h);
    for(let i=0;i<40;i++){g.fillStyle=rnd()<.5?'#2f3035':'#3e3f44';g.globalAlpha=.5;g.beginPath();g.ellipse(rnd()*w,rnd()*h,20+rnd()*60,10+rnd()*40,rnd()*3,0,7);g.fill()}g.globalAlpha=1;
    speckle(g,w,h,14000,['#ffffff14','#00000022','#9a9aa018','#00000014'],2,rnd);
    g.fillStyle='#2a2a2e';g.fillRect(w*.3,0,w*.08,h);g.fillRect(w*.62,0,w*.08,h);   // darker tyre tracks
    g.fillStyle='#e8e8e8';g.fillRect(14,0,10,h);g.fillRect(w-24,0,10,h);g.fillStyle='#f0c419';if(!map.arena)g.fillRect(w/2-5,0,10,h/2)});
  roadTex.wrapT=THREE.RepeatWrapping;
  const roadPBR=asphaltPBR(roadTex);   // PBR: normal + roughness maps from the same canvas
  const roadMat=std(0xffffff,{map:roadTex,...roadPBR,normalScale:new THREE.Vector2(.9,.9),roughness:1,metalness:0,side:THREE.DoubleSide});
  if(mirror){mirror.u.tPuddle.value=puddleTex();mirror.attach(roadMat,{fade:true,wet:true})}
  const road=new THREE.Mesh(rg,roadMat);road.receiveShadow=true;road.layers.set(1);scene.add(road);

  // Shortcut: dirt road (no barriers along its entrances)
  const inSc=(x,z)=>sc&&scProject(sc,x,z).in;
  if(sc){const g=new THREE.PlaneGeometry(sc.w,sc.len+12,1,24);g.rotateX(-Math.PI/2);const pp=g.attributes.position;
    for(let i=0;i<pp.count;i++){const u=(pp.getZ(i)+(sc.len+12)/2)/(sc.len+12);pp.setY(i,sc.ya+(sc.yb-sc.ya)*u+.06)}
    const dirt=tex(256,256,(g2,w,h)=>{g2.fillStyle='#7a5a3a';g2.fillRect(0,0,w,h);speckle(g2,w,h,6000,['#00000030','#c8a07018','#5a3e2240'],3,rnd)},6);
    const dn=normalFrom(dirt.image,3,.3);dn.repeat.copy(dirt.repeat);const m=new THREE.Mesh(g,std(0xffffff,{map:dirt,normalMap:dn,roughness:1}));m.position.set((sc.ax+sc.bx)/2,0,(sc.az+sc.bz)/2);m.rotation.y=Math.atan2(sc.bx-sc.ax,sc.bz-sc.az);m.receiveShadow=true;scene.add(m);
    const sign=tex(256,96,(g2,w,h)=>{g2.fillStyle='#ffb000';g2.fillRect(0,0,w,h);g2.fillStyle='#111';g2.font='bold 44px Impact,sans-serif';g2.textAlign='center';g2.fillText('SHORTCUT ▶',w/2,64)});
    const sp=new THREE.Mesh(new THREE.PlaneGeometry(5,1.9),new THREE.MeshBasicMaterial({map:sign,side:THREE.DoubleSide}));const a=P[sc.i],r=R[sc.i];
    const side=Math.sign((sc.bx-sc.ax)*r.x+(sc.bz-sc.az)*r.z)||1;sp.position.set(a.x+r.x*side*(Wd[sc.i]/2+3)-T[sc.i].x*14,a.y+3,a.z+r.z*side*(Wd[sc.i]/2+3)-T[sc.i].z*14);sp.lookAt(a.x-T[sc.i].x*60,a.y+3,a.z-T[sc.i].z*60);scene.add(sp)}

  // ---------- Barriers: steel guardrails (concrete walls in the arena) ----------
  const CONC=concreteSet(1),steel=std(0xb9bec6,{metalness:.85,roughness:.35}),cnc=std(0xc4c6cb,{...CONC,roughness:1});
  const rail=new THREE.InstancedMesh(map.arena?new THREE.BoxGeometry(.6,1.6,4.1):new THREE.BoxGeometry(.18,.42,4.1),map.arena?cnc:steel,N),post=new THREE.InstancedMesh(new THREE.BoxGeometry(.14,.85,.14),steel,N);
  let n=0,np=0;for(let i=0;i<N;i+=2)for(const s of[-1,1]){const p=P[i],r=R[i],o=Wd[i]/2+.45,x=p.x+r.x*s*o,z=p.z+r.z*s*o;
    if(inSc(x,z)||(sc&&Math.hypot(x-sc.ax,z-sc.az)<sc.w*.7)||(sc&&Math.hypot(x-sc.bx,z-sc.bz)<sc.w*.7))continue;
    d.position.set(x,p.y+(map.arena?.8:.62),z);d.rotation.set(0,Math.atan2(T[i].x,T[i].z),0);d.scale.set(1,1,1);d.updateMatrix();rail.setMatrixAt(n++,d.matrix);
    if(!map.arena){d.position.y=p.y+.42;d.updateMatrix();post.setMatrixAt(np++,d.matrix)}}
  rail.count=n;post.count=np;rail.castShadow=rail.receiveShadow=true;scene.add(rail);if(np)scene.add(post);

  // ---------- Scenery ----------
  let REAL=null;   // real 3D models near the road (High/Ultra); procedural scenery keeps clear of them
  const free=(x,z,clear)=>{const nn=near(x,z);return nn.e>clear&&!(th.sea&&z<-25)&&!inSc(x,z)&&!(REAL&&REAL.blocked(x,z,1))};
  const scatter=(count0,minE,maxE,fn)=>{const count=Math.round(count0*Q);let k=0,tries=0;while(k<count&&tries<count*25){tries++;const x=gx0+rnd()*GW*CELL,z=gz0+rnd()*GH*CELL,nn=near(x,z);if(nn.e<minE||nn.e>maxE||!free(x,z,minE))continue;if(fn(x,heightAt(x,z),z,nn.e,k)!==false)k++}};
  const inst=(geo,mat,cnt)=>{const m=new THREE.InstancedMesh(geo,mat,Math.max(1,cnt));m.count=0;m.castShadow=true;m.receiveShadow=true;scene.add(m);return m};
  const put=(m,x,y,z,sx,sy,sz,ry=0,col)=>{d.position.set(x,y,z);d.rotation.set(0,ry,0);d.scale.set(sx,sy,sz);d.updateMatrix();m.setMatrixAt(m.count,d.matrix);if(col)m.setColorAt(m.count,col);m.count++};
  const fl=B.flora,C=new THREE.Color();
  if(QP.real&&realBiome(fl))REAL=planReal({fl,seed:id.length*131+N*7,density:QP.real,L,P,T,R,Wd,N,near,heightAt,inSc,sea:th.sea});
  const RN=REAL?REAL_NEAR:0;   // procedural trees start beyond the real ones
  if(fl==='palm'){const tr=inst(new THREE.CylinderGeometry(.2,.38,8,7).translate(0,4,0),std(0x8a6a48,{roughness:.9}),500),lf=inst(new THREE.ConeGeometry(.7,5.5,4).translate(0,2.75,0),std(0x3f8f3a,{roughness:.8,flatShading:true}),3000);
    addWind(lf.material,{amp:.32,h:5.5});   // fronds sway
    scatter(500,Math.max(6,RN),260,(x,y,z)=>{const s=.8+rnd()*.6,ry=rnd()*6;put(tr,x,y,z,s,s,s,ry);for(let j=0;j<6;j++){d.position.set(x,y+8*s,z);d.rotation.set(1.1+rnd()*.3,j*1.047+rnd()*.4,0,'YXZ');d.scale.set(s,s,s);d.updateMatrix();lf.setMatrixAt(lf.count++,d.matrix)}})}
  if(fl==='forest'||fl==='snowpine'){const snowy=fl==='snowpine',tr=inst(new THREE.CylinderGeometry(.22,.34,3,6).translate(0,1.5,0),std(0x5a4030),2400),
      c1=inst(new THREE.ConeGeometry(2.4,6,8).translate(0,5,0),std(0xffffff,{flatShading:true,roughness:.9}),2400),c2=inst(new THREE.ConeGeometry(1.7,4.6,8).translate(0,8,0),std(0xffffff,{flatShading:true,roughness:.9}),2400),
      bl=fl==='forest'?inst(new THREE.IcosahedronGeometry(3,0).translate(0,6.5,0),std(0xffffff,{flatShading:true,roughness:.9}),800):null;
    addWind(c1.material,{amp:.1,h:11});addWind(c2.material,{amp:.14,h:12.6});if(bl)addWind(bl.material,{amp:.18,h:9.5});
    scatter(2200,Math.max(5,RN),420,(x,y,z,e)=>{if(y>(B.snow>0?B.snow+40:9e9))return false;const s=.7+rnd()*.9;
      if(bl&&y<60&&rnd()<.35){put(tr,x,y,z,s,s*1.5,s);put(bl,x,y,z,s,s*(.8+rnd()*.4),s,rnd()*6,C.setHSL(.22+rnd()*.08,.45,.25+rnd()*.12));return}
      put(tr,x,y,z,s,s,s);const g=snowy?C.setHSL(.38,.25,.22+rnd()*.05):C.setHSL(.33+rnd()*.05,.4,.16+rnd()*.07);put(c1,x,y,z,s,s,s,rnd()*6,g);
      put(c2,x,y,z,s,s,s,rnd()*6,snowy?C.set(0xf2f5f8):g)})}
  if(fl==='desert'){const ca=inst(new THREE.CylinderGeometry(.35,.4,5,8).translate(0,2.5,0),std(0x4f7a3a,{roughness:.8}),300),sh=inst(new THREE.IcosahedronGeometry(1,0).translate(0,.5,0),std(0xffffff,{flatShading:true}),700);
    scatter(260,Math.max(6,RN),300,(x,y,z)=>{const s=.6+rnd()*.8;put(ca,x,y,z,s,s,s)});scatter(700,Math.max(4,RN*.6),400,(x,y,z)=>{const s=.5+rnd()*1.4;put(sh,x,y,z,s,s*.6,s,rnd()*6,C.setHSL(.15+rnd()*.06,.35,.3+rnd()*.1))})}
  if(B.rocks){const rk=inst(new THREE.DodecahedronGeometry(1,0),std(0xffffff,{...rockSet(1),flatShading:true,roughness:1}),1400);
    scatter(Math.round(1200*B.rocks),Math.max(6,RN*.7),500,(x,y,z)=>{const s=1+rnd()**2*(fl==='desert'?9:6);C.set(B.rock).multiplyScalar(1.05+rnd()*.6);put(rk,x,y+s*.15,z,s*(.8+rnd()*.6),s*(.5+rnd()*.7),s*(.8+rnd()*.6),rnd()*6,C)})}
  if(fl==='city'||fl==='industry'||fl==='arena'){
    const win=(lit)=>{const oc=document.createElement('canvas');oc.width=128;oc.height=256;const ox=oc.getContext('2d');ox.fillStyle='rgb(255,214,40)';ox.fillRect(0,0,128,256);   // walls: rough .84, metal .16
      const m=tex(128,256,(g,w,h)=>{g.fillStyle='#1c1d22';g.fillRect(0,0,w,h);for(let y=6;y<h;y+=12)for(let x=6;x<w;x+=12){const on=rnd()<lit;g.fillStyle=on?(rnd()<.5?'#ffd89a':'#cfe8ff'):'#2a2c33';g.fillRect(x,y,7,8);
        ox.fillStyle=on?'rgb(255,128,0)':'rgb(255,18,235)';ox.fillRect(x,y,7,8)}});   // dark glass: glossy + metallic (reflects the sky), lit: diffuse
      const orm=new THREE.CanvasTexture(oc);orm.colorSpace=THREE.NoColorSpace;
      const mat=std(0xffffff,{map:m,emissiveMap:m,emissive:0xffffff,emissiveIntensity:1,roughnessMap:orm,metalnessMap:orm,roughness:1,metalness:1,normalMap:normalFrom(m.image,1.4,0,true)});winMats.push(mat);return mat};
    const mats=fl==='industry'?[std(0x6b6e72,{roughness:.8,metalness:.3}),std(0x8a7a62,{roughness:.9}),win(.25)]:[win(.45),win(.3),win(.6),std(0x50545c,{metalness:.7,roughness:.25})];
    const bms=mats.map(m=>inst(new THREE.BoxGeometry(1,1,1).translate(0,.5,0),m,600));
    const neonG=std(0xffffff,{emissive:0xffffff,emissiveIntensity:2}),signs=inst(new THREE.BoxGeometry(1,1,.3),neonG,400);glowMats.push(neonG);
    scatter(fl==='arena'?0:fl==='industry'?420:560,14,330,(x,y,z,e,k)=>{const ind=fl==='industry',w=ind?18+rnd()*30:12+rnd()*16,dd=ind?18+rnd()*30:12+rnd()*16,h=ind?(rnd()<.2?30+rnd()*25:8+rnd()*12):18+rnd()**1.5*(e>120?140:70);
      const m=bms[Math.floor(rnd()*bms.length)],ry=Math.round(rnd()*4)*Math.PI/2+(rnd()-.5)*.2;put(m,x,y-.5,z,w,h,dd,ry);
      if(!ind&&rnd()<.5){d.position.set(x,y+h*(.3+rnd()*.5),z);d.rotation.set(0,ry,0);d.translateZ(dd/2+.2);d.scale.set(w*.6,1.5+rnd()*2,1);d.updateMatrix();signs.setMatrixAt(signs.count,d.matrix);signs.setColorAt(signs.count++,C.setHSL([.9,.52,.08,.75][Math.floor(rnd()*4)],1,.55))}});
    if(fl==='industry'){const ch=inst(new THREE.CylinderGeometry(1.6,2.2,1,10).translate(0,.5,0),std(0x7a6a5a,{roughness:.9}),40),tk=inst(new THREE.CylinderGeometry(1,1,1,20).translate(0,.5,0),std(0xd8dade,{metalness:.6,roughness:.4}),80);
      scatter(30,40,330,(x,y,z)=>put(ch,x,y,z,1,40+rnd()*40,1));scatter(70,20,330,(x,y,z)=>{const r=5+rnd()*7;put(tk,x,y,z,r,r*(.8+rnd()*.8),r)})}
    // Street lights along the road
    const head=std(0xfff1c8,{emissive:0xffe6a8,emissiveIntensity:2});glowMats.push(head);
    const pole=inst(new THREE.CylinderGeometry(.12,.16,9,6).translate(0,4.5,0),std(0x50545a,{metalness:.7,roughness:.4}),N),lamp=inst(new THREE.BoxGeometry(.6,.25,1.6),head,N);
    const beams=new THREE.InstancedMesh(coneGeo(1,1),coneMat(0xffdca8,1.1,1),N);beams.count=0;beams.frustumCulled=false;scene.add(beams);vol.push(beams);   // volumetric light under each lamp
    for(let i=0;i<N;i+=Math.round(34/seg)){const s=(i/Math.round(34/seg))%2?1:-1,p=P[i],r=R[i],o=Wd[i]/2+1.6,x=p.x+r.x*s*o,z=p.z+r.z*s*o;if(inSc(x,z))continue;
      put(pole,x,p.y,z,1,1,1);d.position.set(x-r.x*s*1.2,p.y+9,z-r.z*s*1.2);d.rotation.set(0,Math.atan2(r.x,r.z),0);d.scale.set(1,1,1);d.updateMatrix();lamp.setMatrixAt(lamp.count++,d.matrix);
      d.position.y-=.15;d.scale.set(4.2,8.9,4.2);d.updateMatrix();beams.setMatrixAt(beams.count++,d.matrix);d.scale.set(1,1,1)}
    if(fl==='arena'){   // grandstands + floodlight towers around the bowl
      const stand=inst(new THREE.BoxGeometry(1,1,1).translate(0,.5,0),std(0x5d626d,{...CONC,roughness:1}),N),crowd=inst(new THREE.BoxGeometry(1,1,1),std(0xffffff,{roughness:1}),N*3);
      for(let i=0;i<N;i+=4)for(const s of[-1,1]){const p=P[i],r=R[i];for(let row=0;row<3;row++){const o=Wd[i]/2+6+row*4,x=p.x+r.x*s*o,z=p.z+r.z*s*o;if(near(x,z).e<4)continue;
        put(stand,x,0,z,4,2.5+row*2.6,8.5,Math.atan2(T[i].x,T[i].z));d.position.set(x,2.5+row*2.6+.6,z);d.rotation.set(0,Math.atan2(T[i].x,T[i].z),0);d.scale.set(3,1.2,8);d.updateMatrix();crowd.setMatrixAt(crowd.count,d.matrix);crowd.setColorAt(crowd.count++,C.setHSL(rnd(),.6,.45))}}
      const tw=inst(new THREE.BoxGeometry(1.2,34,1.2).translate(0,17,0),std(0x777b82,{metalness:.7}),8),fp=inst(new THREE.BoxGeometry(6,3,.6),head,8);
      for(let k=0;k<8;k++){const i=Math.floor(k*N/8),p=P[i],r=R[i],s=k%2?1:-1,x=p.x+r.x*s*(Wd[i]/2+22),z=p.z+r.z*s*(Wd[i]/2+22);put(tw,x,0,z,1,1,1);d.position.set(x,34,z);d.lookAt(p.x,0,p.z);d.scale.set(1,1,1);d.updateMatrix();fp.setMatrixAt(fp.count++,d.matrix);
        const dir=new THREE.Vector3(p.x-x,p.y-34,p.z-z),len=dir.length()*1.05,b=new THREE.Mesh(coneGeo(1,1),coneMat(0xe8f0ff,1.3,1));
        b.position.set(x,33.5,z);b.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),dir.normalize());b.scale.set(len*.32,len,len*.32);b.frustumCulled=false;scene.add(b);vol.push(b)}}
  }

  // ---------- Procedural instancing: grass tufts, wildflowers (GPU wind + distance LOD), roadside reflector posts ----------
  const GR={palm:[.2,.06,.45,.3,.1,1],forest:[.26,.05,.5,.22,.08,1],desert:[.11,.03,.35,.42,.1,.35]}[fl==='snowpine'?'':fl];
  if(GR&&QP.grass>0){const [hu,hv,sa,li,lv,dens]=GR,gm=addWind(std(0xffffff,{vertexColors:true,side:THREE.DoubleSide,roughness:.85}),{amp:.12,h:1,fade:150});
    const tuft=new THREE.InstancedMesh(tuftGeo(7,id.length),gm,Math.round(13000*QP.grass*dens));tuft.count=0;tuft.receiveShadow=true;tuft.layers.set(1);scene.add(tuft);
    const flw=fl==='desert'?null:new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.09,0).translate(0,.62,0),addWind(std(0xffffff,{roughness:.6}),{amp:.1,h:.62,fade:110}),Math.round(2600*QP.grass));
    if(flw){flw.count=0;flw.layers.set(1);scene.add(flw)}
    const FC=[0xff5fa2,0xffd23f,0xffffff,0xb48cff,0xff8a3d];
    let k=0,tries=0;const want=tuft.instanceMatrix.count;
    while(k<want&&tries<want*20){tries++;const x=gx0+rnd()*GW*CELL,z=gz0+rnd()*GH*CELL,nn=near(x,z);if(nn.e<2.2||nn.e>(fl==='desert'?140:95)||!free(x,z,2.2))continue;
      const y=heightAt(x,z),sc_=.7+rnd()*.8;if(B.snow!=null&&y>B.snow-20)continue;put(tuft,x,y-.05,z,sc_,sc_*(.8+rnd()*.5),sc_,rnd()*6.283,C.setHSL(hu+rnd()*hv,sa,li+rnd()*lv));k++;
      if(flw&&flw.count<flw.instanceMatrix.count&&rnd()<.22){const s2=.8+rnd()*.5;put(flw,x+(rnd()-.5)*.6,y,z+(rnd()-.5)*.6,s2,s2,s2,0,C.set(FC[rnd()*FC.length|0]))}}}
  if(!map.arena){const dl=inst(new THREE.BoxGeometry(.1,1.05,.1).translate(0,.52,0),std(0xf1f1ee,{roughness:.55}),N),
      refM=std(0x553311,{emissive:0xffa024,emissiveIntensity:.3,roughness:.3}),rf=inst(new THREE.BoxGeometry(.12,.16,.12),refM,N);glowMats.push(refM);rf.castShadow=false;
    const stepD=Math.max(2,Math.round(32/seg));
    for(let i=0;i<N;i+=stepD)for(const s of[-1,1]){const p=P[i],r=R[i],o=Wd[i]/2+1.35,x=p.x+r.x*s*o,z=p.z+r.z*s*o;
      if(inSc(x,z)||(sc&&(Math.hypot(x-sc.ax,z-sc.az)<sc.w||Math.hypot(x-sc.bx,z-sc.bz)<sc.w))||P[i].y-P[i].yb>1.5)continue;
      const gy=Math.min(p.y,heightAt(x,z));put(dl,x,gy,z,1,(p.y-gy)/1.05+1,1,Math.atan2(T[i].x,T[i].z));put(rf,x,p.y+.86,z,1,1,1,Math.atan2(T[i].x,T[i].z))}}

  // Viaduct pillars under bridges, tunnels with lights
  const hi=[];for(let i=0;i<N;i+=6)if(P[i].y-P[i].yb>1.5)hi.push(i);
  const pil=new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1,1.4,1,10).translate(0,.5,0),std(0xe6e2da,{...CONC,roughness:1}),Math.max(1,hi.length));
  hi.forEach((i,k)=>{const gy=heightAt(P[i].x,P[i].z)-1;d.position.set(P[i].x,gy,P[i].z);d.rotation.set(0,0,0);d.scale.set(1,P[i].y-gy-.2,1);d.updateMatrix();pil.setMatrixAt(k,d.matrix)});
  d.scale.set(1,1,1);pil.count=hi.length;pil.castShadow=true;scene.add(pil);
  for(const[a,b]of map.tn||[]){
    const i0=Math.round(a*N),i1=Math.round(b*N),pp=[],ii=[],S9=10;
    for(let i=i0;i<=i1;i++){const p=P[i],r=R[i];for(let j=0;j<=S9;j++){const ang=Math.PI*j/S9;
      pp.push(p.x+r.x*Math.cos(ang)*(Wd[i]/2+1.5),p.y+Math.sin(ang)*7,p.z+r.z*Math.cos(ang)*(Wd[i]/2+1.5));
      if(i<i1&&j<S9){const q=(i-i0)*(S9+1)+j;ii.push(q,q+1,q+S9+1,q+1,q+S9+2,q+S9+1)}}}
    const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(pp,3));tg.setIndex(ii);tg.computeVertexNormals();
    const tm=new THREE.Mesh(tg,std(0x8a8a92,{roughness:.95,side:THREE.DoubleSide}));tm.castShadow=tm.receiveShadow=true;scene.add(tm);
    const nl=Math.floor((i1-i0)/8),lamps=new THREE.InstancedMesh(new THREE.BoxGeometry(3,.25,.6),new THREE.MeshBasicMaterial({color:new THREE.Color(0xffd27a).multiplyScalar(3.5)}),nl+1);   // HDR: blooms
    for(let k=0;k<=nl;k++){const i=i0+k*8;d.position.set(P[i].x,P[i].y+6.7,P[i].z);d.rotation.set(0,Math.atan2(T[i].x,T[i].z),0);d.updateMatrix();lamps.setMatrixAt(k,d.matrix)}
    scene.add(lamps)}

  // Gates: checkpoints + checkered start/finish
  const chk=tex(128,32,g=>{for(let x=0;x<16;x++)for(let y=0;y<4;y++){g.fillStyle=(x+y)%2?'#111':'#fff';g.fillRect(x*8,y*8,8,8)}});
  const postM=std(0xe8e8e8,{metalness:.5,roughness:.4});
  const gate=(idx,map_)=>{const g=new THREE.Group(),p=P[idx];g.position.set(p.x,p.y,p.z);g.rotation.y=Math.atan2(T[idx].x,T[idx].z);
    const mat=new THREE.MeshBasicMaterial({map:map_});
    const b=new THREE.Mesh(new THREE.BoxGeometry(Wd[idx]+2.4,1.8,.4),mat);b.position.y=8;g.add(b);
    for(const s of[-1,1]){const c=new THREE.Mesh(new THREE.CylinderGeometry(.4,.4,8.5,10),postM);c.position.set(s*(Wd[idx]/2+1),4.2,0);c.castShadow=true;g.add(c)}
    scene.add(g);return{mark:v=>mat.color.set(v?0x66ff99:0xffffff)}};
  gate(0,chk);
  const strip=new THREE.Mesh(new THREE.PlaneGeometry(Wd[0],2.4),new THREE.MeshBasicMaterial({map:chk}));
  strip.rotation.order='YXZ';strip.rotation.set(-Math.PI/2,0,0);strip.rotation.y=Math.atan2(T[0].x,T[0].z);strip.position.set(P[0].x,P[0].y+.06,P[0].z);scene.add(strip);
  const cps=[1,2,3].map(k=>{const idx=Math.round(N*k/4),label=tex(512,96,(g,w,h)=>{g.fillStyle='#d9480f';g.fillRect(0,0,w,h);
    g.fillStyle='#fff';g.font='bold 56px Impact,sans-serif';g.textAlign='center';g.fillText('CHECKPOINT '+k,w/2,68)});
    return{idx,dist:idx*seg,...gate(idx,label)}});

  const follow=(x,z)=>{sky.position.set(x,0,z);stars.position.set(x,0,z);clouds.position.set(x*.6,0,z*.6);
    sun.target.position.set(x,0,z);const l=sunDir.y>0?sunDir:new THREE.Vector3(.3,.8,.4);sun.position.set(x+l.x*250,Math.max(60,l.y*250),z+l.z*250)};
  const real=REAL?spawnReal(scene,REAL,{range:QP.real>1?650:450}):null;
  const tick=time=>{if(seaN){seaN.offset.set(time*.004,time*.0027)}};
  return{...t,cps,follow,heightAt,tick,real,sea:!!th.sea,env:{fog:scene.fog,sun,hemi,road:roadMat,setSky,sunDir,vol}};
}
