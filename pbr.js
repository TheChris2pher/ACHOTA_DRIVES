import * as THREE from 'three';
// ================= Procedural PBR textures + wind for instanced scenery =================
// Normal and roughness maps are derived from the same canvases as the colour maps, so cracks, paint lines and tyre tracks line up.

const px=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
const linTex=(c,rep)=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.NoColorSpace;t.anisotropy=8;t.wrapS=t.wrapT=THREE.RepeatWrapping;if(rep)t.repeat.set(rep,rep);return t};
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const hashN=(x,y,s)=>{const h=Math.sin(x*127.1+y*311.7+s*74.7)*43758.5453;return h-Math.floor(h)};

// Height = canvas brightness (+ optional fine grain). Returns a tangent-space normal map. Wraps at the edges (tileable textures).
export function normalFrom(src,strength=2,grain=0,invert=false){
  const w=src.width,h=src.height,d=px(src),H=new Float32Array(w*h);
  for(let i=0;i<w*h;i++){const v=(d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114)/255;H[i]=(invert?1-v:v)+(grain?(hashN(i%w,i/w|0,1)-.5)*grain:0)}
  const c=canvas(w,h),x=c.getContext('2d'),img=x.createImageData(w,h),o=img.data;
  for(let y=0;y<h;y++)for(let X=0;X<w;X++){const l=H[y*w+(X-1+w)%w],r=H[y*w+(X+1)%w],u=H[((y-1+h)%h)*w+X],dn=H[((y+1)%h)*w+X];
    let nx=(l-r)*strength,ny=(dn-u)*strength,nz=1;const k=1/Math.hypot(nx,ny,nz);const i=(y*w+X)*4;
    o[i]=(nx*k*.5+.5)*255;o[i+1]=(ny*k*.5+.5)*255;o[i+2]=(nz*k*.5+.5)*255;o[i+3]=255}
  x.putImageData(img,0,0);return linTex(c)}
// fn(r,g,b,x,y) -> [ao, roughness, metalness] in 0..1  (three reads roughness from G, metalness from B, AO from R)
export function ormFrom(src,fn){
  const w=src.width,h=src.height,d=px(src),c=canvas(w,h),x=c.getContext('2d'),img=x.createImageData(w,h),o=img.data;
  for(let i=0;i<w*h;i++){const v=fn(d[i*4]/255,d[i*4+1]/255,d[i*4+2]/255,i%w,i/w|0);o[i*4]=v[0]*255;o[i*4+1]=v[1]*255;o[i*4+2]=v[2]*255;o[i*4+3]=255}
  x.putImageData(img,0,0);return linTex(c)}
// Copies repeat/wrap settings from the colour map so all PBR layers tile together
export function sameTiling(t,from){t.wrapS=from.wrapS;t.wrapT=from.wrapT;t.repeat.copy(from.repeat);return t}

// Asphalt: paint lines are smooth, polished tyre tracks are smoother than the rough aggregate
export function asphaltPBR(color){const c=color.image;
  const normalMap=sameTiling(normalFrom(c,2.2,.15),color);
  const roughnessMap=sameTiling(ormFrom(c,(r,g,b,x,y)=>{const l=r*.3+g*.6+b*.1;const paint=l>.62?1:0;const track=l<.19?1:0;
    return[1,paint?.45:track?.74:.88+(hashN(x,y,3)-.5)*.12,0]}),color);
  return{normalMap,roughnessMap}}

// Puddle mask: smooth tileable blobs (white = puddle), sampled in world space by the wet-road shader
export function puddleTex(){const c=canvas(256,256),x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,256,256);
  let s=7;const r=()=>((s=Math.imul(s^s>>>15,s|1)+0x6D2B79F5|0)>>>0)/4294967296;
  for(let i=0;i<70;i++){const px_=r()*256,py=r()*256,rad=8+r()*34;for(const ox of[-256,0,256])for(const oy of[-256,0,256]){
    const g=x.createRadialGradient(px_+ox,py+oy,0,px_+ox,py+oy,rad);g.addColorStop(0,`rgba(255,255,255,${.35+r()*.4})`);g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(px_+ox-rad,py+oy-rad,rad*2,rad*2)}}
  return linTex(c)}

// Tileable rock: layered noise with veins; used on boulders and cliffs
export function rockSet(rep=1){const c=canvas(256,256),x=c.getContext('2d'),img=x.createImageData(256,256),o=img.data;
  const vn=(X,Y,f)=>{const xi=Math.floor(X),yi=Math.floor(Y),xf=X-xi,yf=Y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf),
    H=(a,b)=>hashN(((a%f)+f)%f,((b%f)+f)%f,9);const A=H(xi,yi),B=H(xi+1,yi),C=H(xi,yi+1),D=H(xi+1,yi+1);return A+(B-A)*u+(C-A)*v+(A-B-C+D)*u*v};
  for(let y=0;y<256;y++)for(let X=0;X<256;X++){let s=0,a=.5,f=4;for(let k=0;k<5;k++){s+=a*vn(X/256*f,y/256*f,f);a*=.5;f*=2}
    const vein=Math.abs(Math.sin((X+s*90)/18))<.06?-.18:0,v=Math.max(0,Math.min(1,.55+(s-.5)*.9+vein));const i=(y*256+X)*4;o[i]=o[i+1]=o[i+2]=v*235;o[i+3]=255}
  x.putImageData(img,0,0);const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(rep,rep);map.anisotropy=8;
  return{map,normalMap:sameTiling(normalFrom(c,3.2,.2),map),roughnessMap:sameTiling(ormFrom(c,(r)=>[1,.78+r*.2,0]),map)}}

// Poured concrete with formwork seams and pits; for arena walls, tunnels, viaduct pillars, stands
export function concreteSet(rep=1){const c=canvas(256,256),x=c.getContext('2d');x.fillStyle='#b9b8b3';x.fillRect(0,0,256,256);
  for(let i=0;i<9000;i++){const v=150+Math.random()*80|0;x.fillStyle=`rgba(${v},${v},${v-4},.25)`;x.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2,1+Math.random()*2)}
  for(let i=0;i<260;i++){x.fillStyle='rgba(60,60,60,.55)';x.beginPath();x.arc(Math.random()*256,Math.random()*256,.6+Math.random()*1.4,0,7);x.fill()}
  x.fillStyle='rgba(70,70,70,.7)';x.fillRect(0,126,256,3);x.fillRect(126,0,3,128);x.fillRect(62,128,3,128);x.fillRect(190,128,3,128);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(rep,rep);map.anisotropy=8;
  return{map,normalMap:sameTiling(normalFrom(c,2.4,.25),map),roughnessMap:sameTiling(ormFrom(c,(r)=>[1,.82+(1-r)*.15,0]),map)}}

// Sea ripples: sum of sine waves in several directions (exactly tileable)
export function waveNormal(){const N=256,c=canvas(N,N),x=c.getContext('2d'),img=x.createImageData(N,N),o=img.data,T=Math.PI*2/N;
  const W=[[1,0,1],[0,1,.8],[1,1,.6],[2,-1,.45],[-1,3,.35],[3,2,.25],[5,-3,.15],[-4,7,.1]];
  for(let y=0;y<N;y++)for(let X=0;X<N;X++){let dx=0,dy=0;for(const[a,b,amp]of W){const ph=(a*X+b*y)*T+a*1.3+b*.7,cc=Math.cos(ph)*amp;dx+=a*cc;dy+=b*cc}
    const nx=-dx*.12,ny=-dy*.12,k=1/Math.hypot(nx,ny,1),i=(y*N+X)*4;o[i]=(nx*k*.5+.5)*255;o[i+1]=(ny*k*.5+.5)*255;o[i+2]=(k*.5+.5)*255;o[i+3]=255}
  x.putImageData(img,0,0);return linTex(c)}

// ================= Wind for instanced plants =================
// Bends vertices by height above each instance's origin; grass also shrinks away with distance (cheap LOD).
export const WIND={uTime:{value:0},uWind:{value:1}};
export function addWind(mat,{amp=.15,h=1,fade=0}={}){
  mat.onBeforeCompile=sh=>{sh.uniforms.uTime=WIND.uTime;sh.uniforms.uWind=WIND.uWind;
    sh.vertexShader='uniform float uTime,uWind;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      {vec3 ip=vec3(0.);
       #ifdef USE_INSTANCING
       ip=instanceMatrix[3].xyz;
       #endif
       vec3 wp=(modelMatrix*vec4(ip,1.)).xyz;float k=max(transformed.y,0.)/${h.toFixed(2)};k*=k;
       float ph=uTime*1.8+wp.x*.06+wp.z*.045,s=sin(ph)+.45*sin(ph*2.7+1.3);
       transformed.x+=s*${amp.toFixed(3)}*k*uWind;transformed.z+=cos(ph*.83)*${(amp*.6).toFixed(3)}*k*uWind;
       ${fade?`transformed*=1.-smoothstep(${(fade*.6).toFixed(1)},${fade.toFixed(1)},distance(wp,cameraPosition));`:''}}`)};
  mat.customProgramCacheKey=()=>'wind'+amp+'_'+h+'_'+fade;return mat}

// A tuft of tapered grass blades (vertex colour: dark roots -> light tips)
export function tuftGeo(blades=7,seed=3){let s=seed;const r=()=>((s=Math.imul(s^s>>>15,s|1)+0x6D2B79F5|0)>>>0)/4294967296;
  const pos=[],col=[],nor=[],idx=[];
  for(let b=0;b<blades;b++){const a=r()*6.283,dist=r()*.35,bx=Math.cos(a)*dist,bz=Math.sin(a)*dist,h=.45+r()*.55,w=.05+r()*.03,lean=(r()-.5)*.5,ry=r()*6.283,
      cx=Math.cos(ry),sz=Math.sin(ry),base=pos.length/3;
    const pts=[[-w,0],[w,0],[-w*.6,h*.55],[w*.6,h*.55],[0,h]];
    for(const[px_,py]of pts){const t=py/h,off=lean*t*t;pos.push(bx+px_*cx+off*sz,py,bz+px_*sz-off*cx);const k=.35+.65*t;col.push(k,k,k);nor.push(0,1,0)}
    idx.push(base,base+1,base+2,base+1,base+3,base+2,base+2,base+3,base+4)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setIndex(idx);return g}
