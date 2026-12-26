import * as THREE from 'three';
// ================= Post-processing: HDR render -> emission bloom -> volumetric sun shafts -> tone map + colour grade =================
// Also: planar reflections (wet roads, sea) and volumetric light cones (street lamps, headlights).
// Everything sits in this one file so portal builds (which copy only top-level files) keep working.

// Graphics presets. real = density of real 3D scenery models (0 = procedural only), refl = reflection resolution (0 = off), grass = scenery density multiplier
export const QUALITY={
  low:  {name:'low',  real:0,  msaa:0,bloom:false,rays:false,refl:0,  grass:0,  shadows:false,pr:1,  raySteps:0},
  high: {name:'high', real:1,  msaa:4,bloom:true, rays:true, refl:.5, grass:1,  shadows:true, pr:1.5,raySteps:32},
  ultra:{name:'ultra',real:1.5,msaa:4,bloom:true, rays:true, refl:.75,grass:1.8,shadows:true, pr:2,  raySteps:48}
};
export const qOf=g=>QUALITY[g]||QUALITY.high;

// Colour grading looks per time of day, then per map, then per weather. Values are in display space.
// wb = white balance (multiplies light before tone mapping), con = contrast, sat = saturation, shadow/high = split-tone hues,
// lift/gain = shadow and highlight offsets, vig = vignette, bloom = glow strength, rays = sun shaft strength
const LOOK={
  morning:{wb:[1.03,1,.96],con:1.06,sat:1.1, lift:[.008,.01,.02],gain:[1.02,1,.97],shadow:[.3,.45,.75],high:[1,.88,.7], split:.1, vig:.22,bloom:.22,rays:.9},
  day:    {wb:[1,1,1],     con:1.08,sat:1.14,lift:[0,.004,.012], gain:[1,1,.99],  shadow:[.35,.5,.75],high:[1,.94,.82],split:.07,vig:.18,bloom:.16,rays:.55},
  sunset: {wb:[1.07,.98,.9],con:1.1,sat:1.16,lift:[.018,.004,.03],gain:[1.04,.98,.93],shadow:[.35,.25,.7],high:[1,.75,.45],split:.16,vig:.3,bloom:.32,rays:1.25},
  night:  {wb:[.92,.97,1.1],con:1.14,sat:1.08,lift:[0,.008,.028],gain:[1,1,1.03],  shadow:[.15,.35,.75],high:[1,.8,.55], split:.14,vig:.36,bloom:.45,rays:0}
};
const MAPLOOK={
  neon:{sat:1.28,shadow:[.55,.15,.85],high:[.3,1,.95],split:.22,bloom:.55},
  canyon:{wb:[1.06,.99,.9],sat:1.12,high:[1,.78,.5]},
  desert:{wb:[1.07,1,.88],con:1.1,high:[1,.8,.5],split:.12},
  snow:{wb:[.95,.99,1.06],sat:.95,shadow:[.3,.5,.85],high:[.95,.97,1]},
  industrial:{sat:.86,con:1.14,high:[1,.78,.45],split:.16},
  arena:{sat:1.05,con:1.12,bloom:.85},
  mountain:{sat:1.12,shadow:[.25,.5,.65]},
  coastal:{sat:1.15,shadow:[.2,.5,.8]},
  sunset:{sat:1.12}
};
const WXLOOK={cloudy:{sat:.9,con:.97},rain:{sat:.86,con:.96,vig:.05},heavy:{sat:.78,con:.94,vig:.08},fog:{sat:.8,con:.9},snow:{sat:.9,wb:[.97,.99,1.04]},sand:{sat:.92,wb:[1.08,.98,.84]}};
const KEYS=['wb','con','sat','lift','gain','shadow','high','split','vig','bloom','rays'];
export function lookFor(tod,map,wx){
  let l={...(LOOK[tod]||LOOK.day)};const m=MAPLOOK[map];if(m)l={...l,...m,wb:m.wb?l.wb.map((v,i)=>v*m.wb[i]):l.wb};
  const w=WXLOOK[wx];if(w){l={...l,sat:l.sat*(w.sat||1),con:l.con*(w.con||1),vig:l.vig+(w.vig||0),wb:w.wb?l.wb.map((v,i)=>v*w.wb[i]):l.wb}}
  return l}

// ---------- Full-screen triangle ----------
const triGeo=(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,2,0,0,2],2));return g})();
const VS=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const pass=(frag,uniforms,defines={})=>new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:frag,uniforms,defines,depthTest:false,depthWrite:false,toneMapped:false});

const PREFILTER=`uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uThr,uKnee,uExp;varying vec2 vUv;
vec3 ok(vec3 c){return (c.r==c.r&&c.g==c.g&&c.b==c.b)?min(c,vec3(60.)):vec3(0.);}
void main(){vec2 o=uTexel;vec3 c=(ok(texture2D(tSrc,vUv+vec2(-o.x,-o.y)).rgb)+ok(texture2D(tSrc,vUv+vec2(o.x,-o.y)).rgb)+ok(texture2D(tSrc,vUv+vec2(-o.x,o.y)).rgb)+ok(texture2D(tSrc,vUv+vec2(o.x,o.y)).rgb))*.25*uExp;
  float br=max(c.r,max(c.g,c.b)),rq=clamp(br-uThr+uKnee,0.,2.*uKnee);rq=rq*rq/(4.*uKnee+1e-4);
  c*=max(rq,br-uThr)/max(br,1e-4);gl_FragColor=vec4(min(c,vec3(40.)),1.);}`;
const DOWN=`uniform sampler2D tSrc;uniform vec2 uTexel;varying vec2 vUv;
void main(){vec2 o=uTexel;vec3 c=texture2D(tSrc,vUv).rgb*4.+texture2D(tSrc,vUv-o).rgb+texture2D(tSrc,vUv+o).rgb+texture2D(tSrc,vUv+vec2(o.x,-o.y)).rgb+texture2D(tSrc,vUv+vec2(-o.x,o.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`;
const UP=`uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uScatter;varying vec2 vUv;
void main(){vec2 o=uTexel;vec3 c=texture2D(tSrc,vUv).rgb*4.;
  c+=(texture2D(tSrc,vUv+vec2(-o.x,0.)).rgb+texture2D(tSrc,vUv+vec2(o.x,0.)).rgb+texture2D(tSrc,vUv+vec2(0.,o.y)).rgb+texture2D(tSrc,vUv+vec2(0.,-o.y)).rgb)*2.;
  c+=texture2D(tSrc,vUv-o).rgb+texture2D(tSrc,vUv+o).rgb+texture2D(tSrc,vUv+vec2(o.x,-o.y)).rgb+texture2D(tSrc,vUv+vec2(-o.x,o.y)).rgb;gl_FragColor=vec4(c/16.*uScatter,1.);}`;
// Sun shafts: march from each pixel toward the sun through the depth buffer; sky pixels (depth = 1) let light through
const RAYS=`uniform sampler2D tDepth;uniform vec2 uSun;uniform float uAspect;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 d=uSun-vUv;vec2 st=d/float(STEPS)*.92;vec2 uv=vUv+st*h(gl_FragCoord.xy);float dec=1.,sum=0.;
  for(int i=0;i<STEPS;i++){uv+=st;vec2 cu=clamp(uv,0.,1.);sum+=step(.99999,texture2D(tDepth,cu).r)*dec;dec*=.955;}
  float norm=(1.-pow(.955,float(STEPS)))/.045,dist=length(d*vec2(uAspect,1.));
  gl_FragColor=vec4(sum/norm*exp(-dist*2.2),0.,0.,1.);}`;
const FINAL=`uniform sampler2D tScene,tBloom,tRays;uniform float uExp,uBloom,uRays,uVig,uCon,uSat,uSplit,uTime;uniform vec3 uWB,uLift,uGain,uShadow,uHigh,uRayCol;varying vec2 vUv;
vec3 fit(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
vec3 aces(vec3 c){const mat3 I=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
  const mat3 O=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));return clamp(O*fit(I*(c/.6)),0.,1.);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 c=texture2D(tScene,vUv).rgb;if(!(c.r==c.r&&c.g==c.g&&c.b==c.b))c=vec3(0.);c=min(c,vec3(1e4));
  #ifdef BLOOM
  c+=texture2D(tBloom,vUv).rgb*uBloom;
  #endif
  #ifdef RAYS
  c+=texture2D(tRays,vUv).r*uRayCol*uRays;
  #endif
  c=srgb(aces(c*uWB*uExp));
  float l=lum(c);c=mix(vec3(l),c,uSat);c=(c-.5)*uCon+.5;c=max(c,0.);
  l=lum(c);c+=(uShadow-lum(uShadow))*uSplit*(1.-l)*(1.-l)+(uHigh-lum(uHigh))*uSplit*l*l;
  c=c*uGain+uLift*(1.-c);
  vec2 q=(vUv-.5)*vec2(1.,.82);c*=1.-uVig*smoothstep(.2,.8,length(q));
  c+=(h(gl_FragCoord.xy+fract(uTime))-.5)/255.;
  gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;

export class Post{
  constructor(renderer){
    this.r=renderer;this.ok=renderer.capabilities.isWebGL2;this.q=QUALITY.high;this.w=1;this.h=1;
    this.cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.quad=new THREE.Mesh(triGeo);this.quad.frustumCulled=false;this.qs=new THREE.Scene();this.qs.add(this.quad);
    this.exposure=1;this.sunDir=new THREE.Vector3(0,1,0);this.sunCol=new THREE.Color(1,.9,.8);this.time=0;
    this.cur=lookFor('day');this.tgt=this.cur;
    this.mirror=new Mirror();this.mirror.y=0;this.mirror.need=false;
    this.mPre=pass(PREFILTER,{tSrc:{value:null},uTexel:{value:new THREE.Vector2()},uThr:{value:1.3},uKnee:{value:.5},uExp:{value:1}});
    this.mDown=pass(DOWN,{tSrc:{value:null},uTexel:{value:new THREE.Vector2()}});
    this.mUp=pass(UP,{tSrc:{value:null},uTexel:{value:new THREE.Vector2()},uScatter:{value:.85}});this.mUp.blending=THREE.AdditiveBlending;this.mUp.transparent=true;
    this.mRays=null;this.mFinal=null;this.bl=[];this.v=new THREE.Vector3();this.fw=new THREE.Vector3();
  }
  setQuality(q){this.q=q;this.disposeTargets();if(!this.ok)return;
    const w=this.w,h=this.h,HF={type:THREE.HalfFloatType,depthBuffer:false};
    this.main=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:q.msaa||(q.name==='low'?2:0)});
    this.main.depthTexture=new THREE.DepthTexture(w,h);
    if(q.bloom){let bw=w,bh=h;for(let i=0;i<6;i++){bw=Math.max(1,bw>>1);bh=Math.max(1,bh>>1);this.bl.push(new THREE.WebGLRenderTarget(bw,bh,HF))}}
    if(q.rays){this.raysRT=new THREE.WebGLRenderTarget(Math.max(1,w>>1),Math.max(1,h>>1),HF);
      this.mRays=pass(RAYS,{tDepth:{value:this.main.depthTexture},uSun:{value:new THREE.Vector2()},uAspect:{value:1}},{STEPS:q.raySteps})}
    const def={};if(q.bloom)def.BLOOM=1;if(q.rays)def.RAYS=1;
    this.mFinal?.dispose();
    this.mFinal=pass(FINAL,{tScene:{value:this.main.texture},tBloom:{value:this.bl[0]?.texture||null},tRays:{value:this.raysRT?.texture||null},
      uExp:{value:1},uBloom:{value:.2},uRays:{value:0},uVig:{value:.2},uCon:{value:1},uSat:{value:1},uSplit:{value:0},uTime:{value:0},
      uWB:{value:new THREE.Vector3(1,1,1)},uLift:{value:new THREE.Vector3()},uGain:{value:new THREE.Vector3(1,1,1)},uShadow:{value:new THREE.Vector3(.5,.5,.5)},uHigh:{value:new THREE.Vector3(.5,.5,.5)},uRayCol:{value:new THREE.Vector3(1,1,1)}},def);
    this.mirror.setSize(w,h,q.refl)}
  disposeTargets(){this.main?.depthTexture?.dispose();this.main?.dispose();this.bl.forEach(t=>t.dispose());this.bl=[];this.raysRT?.dispose();this.raysRT=null;this.mRays?.dispose();this.mRays=null}
  setSize(w,h){this.w=Math.max(1,w);this.h=Math.max(1,h);this.setQuality(this.q)}
  setLook(tod,map,wx){this.tgt=lookFor(tod,map,wx)}
  blit(mat,target){this.quad.material=mat;this.r.setRenderTarget(target);this.r.render(this.qs,this.cam)}
  update(dt){const k=Math.min(1,dt*1.5),c=this.cur,t=this.tgt,o={};
    for(const key of KEYS)o[key]=Array.isArray(t[key])?t[key].map((v,i)=>c[key][i]+(v-c[key][i])*k):c[key]+(t[key]-c[key])*k;this.cur=o}
  render(scene,camera,dt=0){
    const r=this.r;this.time+=dt;this.update(dt);
    if(!this.ok){r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=this.exposure;r.setRenderTarget(null);r.render(scene,camera);return}
    r.toneMapping=THREE.NoToneMapping;
    if(this.mirror.rt&&this.mirror.need)this.mirror.render(r,scene,camera,this.mirror.y);else this.mirror.u.reflOn.value=0;
    r.setRenderTarget(this.main);r.render(scene,camera);
    const L=this.cur,F=this.mFinal.uniforms;
    if(this.q.bloom){const b=this.bl,P=this.mPre.uniforms;P.tSrc.value=this.main.texture;P.uTexel.value.set(1/this.w,1/this.h);P.uExp.value=this.exposure;this.blit(this.mPre,b[0]);
      for(let i=1;i<b.length;i++){this.mDown.uniforms.tSrc.value=b[i-1].texture;this.mDown.uniforms.uTexel.value.set(1/b[i-1].width,1/b[i-1].height);this.blit(this.mDown,b[i])}
      for(let i=b.length-1;i>0;i--){this.mUp.uniforms.tSrc.value=b[i].texture;this.mUp.uniforms.uTexel.value.set(1/b[i].width,1/b[i].height);
        this.quad.material=this.mUp;r.setRenderTarget(b[i-1]);r.autoClear=false;r.render(this.qs,this.cam);r.autoClear=true}
      F.uBloom.value=L.bloom}
    let rays=0;
    if(this.q.rays&&L.rays>.01&&this.sunDir.y>-.02){camera.getWorldDirection(this.fw);const fd=this.fw.dot(this.sunDir);
      if(fd>0){this.v.copy(camera.position).addScaledVector(this.sunDir,1000).project(camera);
        const edge=1-THREE.MathUtils.smoothstep(Math.max(Math.abs(this.v.x),Math.abs(this.v.y)),.7,1.5);
        rays=L.rays*edge*THREE.MathUtils.smoothstep(fd,0,.35)*THREE.MathUtils.smoothstep(this.sunDir.y,-.02,.1);
        if(rays>.01){const U=this.mRays.uniforms;U.uSun.value.set(this.v.x*.5+.5,this.v.y*.5+.5);U.uAspect.value=this.w/this.h;this.blit(this.mRays,this.raysRT)}}}
    F.uRays.value=rays;F.uRayCol.value.set(this.sunCol.r,this.sunCol.g,this.sunCol.b).multiplyScalar(.9);
    F.uExp.value=this.exposure;F.uVig.value=L.vig;F.uCon.value=L.con;F.uSat.value=L.sat;F.uSplit.value=L.split;F.uTime.value=this.time;
    F.uWB.value.fromArray(L.wb);F.uLift.value.fromArray(L.lift);F.uGain.value.fromArray(L.gain);F.uShadow.value.fromArray(L.shadow);F.uHigh.value.fromArray(L.high);
    this.blit(this.mFinal,null)}
}

// ================= Planar reflections =================
// One mirror plane at the road height under the player. Road and sea sample it projectively, distorted by their normal maps.
// Objects on layer 1 (road, sea, grass, weather, name tags) are left out of the reflection.
export class Mirror{
  constructor(){this.cam=new THREE.PerspectiveCamera();this.cam.layers.set(0);this.tm=new THREE.Matrix4();this.rt=null;
    this.u={tRefl:{value:null},reflMat:{value:this.tm},reflY:{value:0},reflOn:{value:0},uWet:{value:0},tPuddle:{value:null}};
    this.n=new THREE.Vector3(0,1,0);this.p=new THREE.Vector3();this.cp=new THREE.Vector3();this.rot=new THREE.Matrix4();this.view=new THREE.Vector3();this.la=new THREE.Vector3();this.tg=new THREE.Vector3();
    this.plane=new THREE.Plane();this.clip=new THREE.Vector4();this.qv=new THREE.Vector4()}
  setSize(w,h,scale){if(!scale){this.rt?.dispose();this.rt=null;this.u.tRefl.value=null;return}
    const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));
    if(!this.rt)this.rt=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType});else this.rt.setSize(W,H);this.u.tRefl.value=this.rt.texture}
  render(r,scene,camera,y){
    const n=this.n,c=this.cam;this.cp.setFromMatrixPosition(camera.matrixWorld);
    if(this.cp.y<y+.05){this.u.reflOn.value=0;return}
    this.p.set(this.cp.x,y,this.cp.z);this.rot.extractRotation(camera.matrixWorld);
    this.view.subVectors(this.p,this.cp).reflect(n).negate().add(this.p);
    this.la.set(0,0,-1).applyMatrix4(this.rot).add(this.cp);this.tg.subVectors(this.p,this.la).reflect(n).negate().add(this.p);
    c.position.copy(this.view);c.up.set(0,1,0).applyMatrix4(this.rot).reflect(n);c.lookAt(this.tg);c.far=camera.far;c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    this.tm.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.plane.setFromNormalAndCoplanarPoint(n,this.p).applyMatrix4(c.matrixWorldInverse);   // oblique near plane = the mirror, so nothing below it leaks in
    const cl=this.clip.set(this.plane.normal.x,this.plane.normal.y,this.plane.normal.z,this.plane.constant),pm=c.projectionMatrix.elements,q=this.qv;
    q.x=(Math.sign(cl.x)+pm[8])/pm[0];q.y=(Math.sign(cl.y)+pm[9])/pm[5];q.z=-1;q.w=(1+pm[10])/pm[14];cl.multiplyScalar(2/cl.dot(q));
    pm[2]=cl.x;pm[6]=cl.y;pm[10]=cl.z+1;pm[14]=cl.w;c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const sh=r.shadowMap.autoUpdate;r.shadowMap.autoUpdate=false;r.setRenderTarget(this.rt);r.clear();r.render(scene,c);r.shadowMap.autoUpdate=sh;
    this.u.reflY.value=y;this.u.reflOn.value=1}
  // Adds reflections to a MeshStandardMaterial. o.fade: fade out away from the mirror height (road); o.wet: puddles + wet darkening
  attach(mat,o={}){const u=this.u,key='mirror'+(o.fade?1:0)+(o.wet?1:0)+(o.str||1);
    mat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,u);
      sh.vertexShader='uniform mat4 reflMat;varying vec4 vReflUv;varying vec3 vRW;\n'+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        vec4 rW=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        rW=instanceMatrix*rW;
        #endif
        rW=modelMatrix*rW;vRW=rW.xyz;vReflUv=reflMat*rW;`);
      sh.fragmentShader='uniform sampler2D tRefl,tPuddle;uniform float reflY,reflOn,uWet;varying vec4 vReflUv;varying vec3 vRW;\n'+sh.fragmentShader
        .replace('#include <map_fragment>',`#include <map_fragment>
          float wetK=0.;
          ${o.wet?`{float pn=texture2D(tPuddle,vRW.xz/46.).r*.65+texture2D(tPuddle,vRW.xz/13.).r*.35;
            float pud=smoothstep(.55-.22*uWet,.75-.22*uWet,pn)*smoothstep(.02,.25,uWet);wetK=max(uWet*.65,pud);diffuseColor.rgb*=1.-.5*wetK;}`:''}`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,.1,wetK);`).replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n normal=normalize(mix(normal,nonPerturbedNormal,wetK*.85));')
        .replace('#include <opaque_fragment>',`{vec4 ruv=vReflUv;ruv.xy+=(normal.xy-nonPerturbedNormal.xy)*.025*ruv.w;
          vec3 rc=texture2DProj(tRefl,ruv).rgb;
          float fres=.04+.96*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
          float gl=1.-clamp(roughnessFactor,0.,1.);
          ${o.fade?'float fade=1.-smoothstep(.6,4.,abs(vRW.y-reflY));':'float fade=1.;'}
          ${o.wet?'fade*=clamp(wetK*1.6,0.,1.);':''}
          outgoingLight=mix(outgoingLight,rc,clamp(reflOn*fade*gl*gl*mix(.3,1.,fres)*${(o.str||1).toFixed(2)},0.,1.));}
          #include <opaque_fragment>`)};
    mat.customProgramCacheKey=()=>key;mat.needsUpdate=true;return mat}
}

// ================= Volumetric light cones =================
// Additive cones of scattered light under street lamps and in front of headlights. VOL.uInt is set from time of day + fog.
export const VOL={uInt:{value:0}};
export function coneGeo(radius,len,seg=24){const g=new THREE.ConeGeometry(radius,len,seg,1,true);g.translate(0,-len/2,0);return g}   // apex at origin, opening down -Y
export function coneMat(color,strength=1,len=10){
  return new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,toneMapped:false,
    uniforms:{uCol:{value:new THREE.Color(color).multiplyScalar(strength)},uInt:VOL.uInt,uLen:{value:len}},
    vertexShader:`uniform float uLen;varying float vT;varying vec3 vN,vV;varying float vD;
      void main(){vT=clamp(-position.y/uLen,0.,1.);vec4 p=vec4(position,1.);vec3 n=normal;
        #ifdef USE_INSTANCING
        p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
        #endif
        vec4 mv=modelViewMatrix*p;vN=normalize(normalMatrix*n);vV=normalize(-mv.xyz);vD=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform vec3 uCol;uniform float uInt;varying float vT;varying vec3 vN,vV;varying float vD;
      void main(){float edge=pow(abs(dot(normalize(vN),normalize(vV))),1.6);
        float a=pow(1.-vT,1.2)*smoothstep(0.,.3,vT)*edge*smoothstep(1.5,6.,vD)*exp(-vD/420.);
        gl_FragColor=vec4(uCol*a*uInt*.14,1.);}`})}
