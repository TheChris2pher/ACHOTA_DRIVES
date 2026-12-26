import * as THREE from 'three';
import {coneGeo,coneMat} from './fx.js';
// Builds a car body from a side profile (curved, with wheel arches), glass greenhouse, lights, wheels.
// Each class has its own silhouette. o: {paint, rim, wing, lamp (own car only), name (floating tag), helmet, tagCol}
const PROFILES={   // L length, W width, b0 underbody, belt, deck (rear), nose, roof, cr cabin rear, r0..r1 roof, ws windscreen base, zf/zr wheel z
 COMET:  {L:4.4,W:2.0,b0:.34,belt:.86,deck:.9, nose:.55,roof:1.3, cr:-1.05,r0:-.55,r1:.2, ws:.95,zf:1.42,zr:-1.38,wr:.47},
 BULLDOG:{L:4.7,W:2.04,b0:.38,belt:.98,deck:.98,nose:.88,roof:1.44,cr:-1.25,r0:-.75,r1:.05,ws:.55,zf:1.55,zr:-1.45,wr:.5},
 SPRITE: {L:3.9,W:1.86,b0:.36,belt:.92,deck:1.05,nose:.72,roof:1.52,cr:-1.75,r0:-1.55,r1:.25,ws:.9, zf:1.3, zr:-1.28,wr:.44},
 KAZE:   {L:4.35,W:1.96,b0:.33,belt:.88,deck:.93,nose:.68,roof:1.38,cr:-1.2,r0:-.75,r1:.12,ws:.78,zf:1.4,zr:-1.38,wr:.46},
 RHINO:  {L:4.6,W:2.1,b0:.62,belt:1.32,deck:1.36,nose:1.18,roof:2.02,cr:-2.05,r0:-1.95,r1:.45,ws:1.0,zf:1.5,zr:-1.45,wr:.6},
 APEX:   {L:4.6,W:2.08,b0:.3,belt:.76,deck:.82,nose:.46,roof:1.18,cr:-.7,r0:-.35,r1:.3,ws:1.1,zf:1.5,zr:-1.45,wr:.46}
};
export function makeCar(cf,o={}){
  const P=PROFILES[cf.name]||PROFILES.COMET,{L,W,b0,belt,deck,nose,roof,cr,r0,r1,ws,zf,zr,wr}=P,h=L/2;
  const g=new THREE.Group();g.rotation.order='YXZ';const body=new THREE.Group();g.add(body);
  const paint=new THREE.MeshPhysicalMaterial({color:o.paint??cf.color,metalness:.25,roughness:.42,clearcoat:.8,clearcoatRoughness:.12,envMapIntensity:.55}),
    trim=new THREE.MeshStandardMaterial({color:0x111216,roughness:.55,metalness:.3}),
    glass=new THREE.MeshPhysicalMaterial({color:0x0b1118,metalness:.2,roughness:.04,clearcoat:1,transparent:true,opacity:.92}),
    chrome=new THREE.MeshStandardMaterial({color:0xdadfe6,metalness:1,roughness:.18});
  const mesh=(geo,mat,x=0,y=0,z=0,par=body)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;par.add(m);return m};
  const extrude=(shape,width,bevel)=>{const geo=new THREE.ExtrudeGeometry(shape,{depth:width-2*bevel,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:14});
    geo.translate(0,0,-(width-2*bevel)/2);geo.rotateY(-Math.PI/2);return geo};
  // Body side profile, traced rear-bottom -> roofline (belt) -> nose -> underside with wheel arches
  const s=new THREE.Shape(),ar=wr+.09;
  s.moveTo(-h,b0+.12);s.lineTo(-h,deck-.12);s.quadraticCurveTo(-h,deck,-h+.3,deck);s.lineTo(cr,belt);s.lineTo(ws,belt);
  s.quadraticCurveTo((ws+h)/2,belt+.03,h-.3,nose);s.quadraticCurveTo(h,nose-.02,h,nose-.2);s.lineTo(h,b0+.12);s.quadraticCurveTo(h,b0,h-.15,b0);
  for(const zc of[zf,zr]){s.lineTo(zc+ar,b0);s.lineTo(zc+ar,Math.max(b0,wr-.02));s.absarc(zc,wr,ar,0,Math.PI,false);s.lineTo(zc-ar,b0)}
  s.lineTo(-h+.15,b0);s.quadraticCurveTo(-h,b0,-h,b0+.12);
  mesh(extrude(s,W,.12),paint);
  // Glass greenhouse + painted roof
  const gs=new THREE.Shape();gs.moveTo(cr+.05,belt-.02);gs.quadraticCurveTo(cr+(r0-cr)*.25,roof-.02,r0,roof);gs.lineTo(r1,roof);gs.quadraticCurveTo(ws-(ws-r1)*.15,roof-.06,ws-.02,belt-.02);gs.lineTo(cr+.05,belt-.02);
  mesh(extrude(gs,W*.82,.06),glass);
  mesh(new THREE.BoxGeometry(W*.74,.05,Math.max(.2,r1-r0)),paint,0,roof+.03,(r0+r1)/2);
  for(const x of[-1,1]){mesh(new THREE.BoxGeometry(.06,roof-belt,.1),paint,x*W*.4,(roof+belt)/2,r0+.04).rotation.x=.35;   // B-pillars
    mesh(new THREE.BoxGeometry(.18,.12,.1),paint,x*(W/2+.1),belt+.14,ws-.25);mesh(new THREE.BoxGeometry(.02,.1,.08),glass,x*(W/2+.19),belt+.14,ws-.24)}   // mirrors
  // Lights, grille, diffuser, exhausts
  const hl=new THREE.MeshStandardMaterial({color:0xfff6dd,emissive:0xfff2c8,emissiveIntensity:1.2}),tl=new THREE.MeshStandardMaterial({color:0xff2020,emissive:0xff1010,emissiveIntensity:.6});
  for(const x of[-1,1]){const l=mesh(new THREE.BoxGeometry(.5,.1,.12),hl,x*W*.32,nose-.16,h-.06);l.rotation.y=x*-.12}
  mesh(new THREE.BoxGeometry(W*.86,.08,.06),tl,0,deck-.13,-h-.02);
  mesh(new THREE.BoxGeometry(W*.56,.2,.08),trim,0,b0+.2,h+.01);
  mesh(new THREE.BoxGeometry(W*.8,.14,.3),trim,0,b0+.04,-h+.15);
  for(const x of[-1,1]){const e=mesh(new THREE.CylinderGeometry(.07,.07,.22,12),chrome,x*.45,b0+.12,-h-.03);e.rotation.x=Math.PI/2}
  if(o.helmet)mesh(new THREE.SphereGeometry(.24,14,10),new THREE.MeshStandardMaterial({color:new THREE.Color(o.helmet),roughness:.3}),-.35,belt+.28,(cr+ws)/2);
  // Kits and options
  if(o.wing||cf.kit==='wing'){mesh(new THREE.BoxGeometry(W*.95,.06,.5),trim,0,deck+.42,-h+.35);for(const x of[-1,1])mesh(new THREE.BoxGeometry(.06,.4,.2),trim,x*W*.33,deck+.2,-h+.35)}
  else mesh(new THREE.BoxGeometry(W*.8,.05,.18),paint,0,deck+.03,-h+.22);   // small lip spoiler
  if(cf.kit==='bull'){mesh(new THREE.BoxGeometry(W*.9,.16,.12),chrome,0,b0+.3,h+.14);for(const x of[-1,1])mesh(new THREE.BoxGeometry(.4,.06,1.1),paint,x*.38,nose+.02,(ws+h)/2).material=trim}
  if(cf.kit==='volt'){const ug=mesh(new THREE.BoxGeometry(W*.9,.04,L*.8),new THREE.MeshBasicMaterial({color:0x00e5ff}),0,.08,0);ug.castShadow=false}
  if(cf.kit==='suv'){for(const z of[-.9,-.2,.4])mesh(new THREE.BoxGeometry(W*.78,.05,.06),chrome,0,roof+.14,z);for(const x of[-1,1]){mesh(new THREE.BoxGeometry(.05,.1,2.2),chrome,x*W*.38,roof+.1,-.25);mesh(new THREE.BoxGeometry(.14,.1,L*.5),trim,x*(W/2+.03),b0+.1,0)}}
  if(cf.name==='APEX')for(const x of[-1,1])mesh(new THREE.BoxGeometry(.06,.22,.9),trim,x*(W/2+.0),belt-.18,-.2);   // side intakes
  // Wheels: tyre + spoked rim + caliper
  const wheels=[],rimM=new THREE.MeshStandardMaterial({color:o.rim??0xdddddd,metalness:.95,roughness:.22}),tyre=new THREE.MeshStandardMaterial({color:0x141414,roughness:.92}),cal=new THREE.MeshStandardMaterial({color:0xd0201a,roughness:.5});
  const tyreG=new THREE.CylinderGeometry(wr,wr,.34,28),rimG=new THREE.CylinderGeometry(wr*.64,wr*.64,.36,24),spokeG=new THREE.BoxGeometry(.06,wr*1.18,.05),hubG=new THREE.CylinderGeometry(.08,.08,.38,10);
  for(const[x,z]of[[-1,zf],[1,zf],[-1,zr],[1,zr]]){const p=new THREE.Group();p.position.set(x*(W/2-.12),wr,z);g.add(p);
    mesh(tyreG,tyre,0,0,0,p).rotation.z=Math.PI/2;const rm=mesh(rimG,rimM,x*.005,0,0,p);rm.rotation.z=Math.PI/2;rm.material=new THREE.MeshStandardMaterial({color:0x202226,metalness:.6,roughness:.5});
    for(let k=0;k<5;k++){const sp=mesh(spokeG,rimM,x*.17,0,0,p);sp.rotation.x=k*Math.PI/5}mesh(hubG,rimM,0,0,0,p).rotation.z=Math.PI/2;
    mesh(new THREE.BoxGeometry(.1,.18,.24),cal,x*.1,wr*.35,.1,p);wheels.push(p)}
  // Effects: nitro flames, shield bubble, headlight, name tag
  const flames=[],fm=new THREE.MeshBasicMaterial({color:new THREE.Color(0xff9d2a).multiplyScalar(4),transparent:true,opacity:.9});   // HDR colour: blooms
  for(const x of[-.45,.45]){const f=mesh(new THREE.ConeGeometry(.22,1.8,10),fm,x,b0+.12,-h-.95);f.rotation.x=-Math.PI/2;f.castShadow=false;f.visible=false;flames.push(f)}
  const shield=new THREE.Mesh(new THREE.SphereGeometry(3.3,24,14),new THREE.MeshBasicMaterial({color:0x66ccff,transparent:true,opacity:.22,depthWrite:false}));
  shield.position.y=1;shield.visible=false;g.add(shield);
  let lamp=null;const beams=[];if(o.lamp){lamp=new THREE.SpotLight(0xfff2cc,0,140,.55,.6,0);lamp.position.set(0,1,2);lamp.target.position.set(0,0,30);g.add(lamp,lamp.target);
    for(const x of[-1,1]){const b=new THREE.Mesh(coneGeo(1,1,18),coneMat(0xfff2cc,.9,1));b.position.set(x*W*.32,nose-.16,h+.05);b.rotation.x=-Math.PI/2+.07;b.scale.set(2.6,24,1.3);b.visible=false;b.frustumCulled=false;g.add(b);beams.push(b)}}   // volumetric headlight beams
  let tag=null;
  if(o.name){const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');
    x.fillStyle='#0d0d10cc';x.beginPath();x.roundRect(4,8,248,48,12);x.fill();x.fillStyle=o.tagCol||o.helmet||'#ff7a1a';x.fillRect(4,8,o.tagCol?16:8,48);
    x.fillStyle='#fff';x.font='bold 30px Rajdhani,sans-serif';x.textAlign='center';x.fillText(o.name.slice(0,14),132,43);
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
    tag=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,transparent:true}));tag.scale.set(4,1,1);tag.position.y=roof+1.4;tag.renderOrder=10;tag.layers.set(1);g.add(tag)}
  body.scale.set(...(cf.sc||[1,1,1]).map((v,i)=>i===1?1+(v-1)*.4:1));   // keep proportions; profiles already differ
  g.userData={wheels,flames,shield,lamp,body,tl,hl,tag,beams};return g;
}
// Character portrait (2D canvas): helmet in the character's colours.
export function drawPortrait(cv,ch,helmetCol){ch={...ch,col:helmetCol||ch.col};
  const x=cv.getContext('2d'),w=cv.width,h=cv.height;
  const bg=x.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#26262c');bg.addColorStop(1,'#0e0e11');x.fillStyle=bg;x.fillRect(0,0,w,h);
  x.fillStyle=ch.col+'33';for(let i=0;i<6;i++){x.fillRect(-20+i*w/5,0,w/12,h);}
  x.save();x.translate(w/2,h*.56);
  x.fillStyle='#111';x.fillRect(-w*.2,h*.24,w*.4,h*.3);                       // shoulders/neck
  const hg=x.createRadialGradient(-w*.1,-h*.12,4,0,0,w*.34);hg.addColorStop(0,'#fff');hg.addColorStop(.18,ch.col);hg.addColorStop(1,'#000');
  x.fillStyle=hg;x.beginPath();x.ellipse(0,0,w*.3,h*.3,0,0,7);x.fill();       // helmet
  x.fillStyle=ch.visor;x.globalAlpha=.9;x.beginPath();x.roundRect(-w*.24,-h*.06,w*.48,h*.13,h*.06);x.fill();x.globalAlpha=1;
  x.fillStyle='#fff6';x.fillRect(-w*.2,-h*.04,w*.16,h*.025);
  x.strokeStyle='#fff';x.lineWidth=3;x.beginPath();x.moveTo(0,-h*.29);x.lineTo(0,-h*.1);x.stroke();
  x.restore();x.fillStyle='#fff';x.font=`bold ${h*.13}px Bungee,Impact,sans-serif`;x.textAlign='center';x.fillText(ch.name,w/2,h*.97);
}
