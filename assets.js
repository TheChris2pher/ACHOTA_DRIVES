import * as THREE from 'three';
import {GLTFLoader} from './gltf.js';
import {MeshoptDecoder} from './meshopt.js';
// ================= Real 3D models (glTF) =================
// Files live in models/cars and models/env. Portal builds that need flat folders (CrazyGames) set window.ACHOTA_FLAT,
// and the build copies each model to the top level as cars_<name>.glb / env_<name>.glb.
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache=new Map();
// window.ACHOTA_REMOTE_MODELS (e.g. ['env']): those kinds come from the game server (window.ACHOTA_SERVER) to keep a portal zip small.
export const modelURL=path=>(window.ACHOTA_SERVER&&(window.ACHOTA_REMOTE_MODELS||[]).includes(path.split('/')[0]))?window.ACHOTA_SERVER.replace(/\/$/,'')+'/models/'+path
  :window.ACHOTA_FLAT?'./'+path.replace('/','_'):'./models/'+path;

// Loads a model once. Resolves to {parts:[{geo,mat,local}], box}; each part keeps its node transform (geometry is quantized, so it is not baked).
export function loadModel(path){
  if(!cache.has(path))cache.set(path,loader.loadAsync(modelURL(path)).then(g=>{
    g.scene.updateMatrixWorld(true);const parts=[];
    g.scene.traverse(o=>{if(!o.isMesh)return;for(const m of[].concat(o.material)){
      if(m.transparent&&m.alphaMap==null&&m.map){m.transparent=false;m.alphaTest=.5;m.depthWrite=true}   // foliage cut-outs: alpha test, no sorting
      if(m.alphaTest>0){m.side=THREE.DoubleSide;m.alphaToCoverage=true}
      if(m.map)m.map.anisotropy=8}
      parts.push({geo:o.geometry,mat:o.material,local:o.matrixWorld.clone(),name:o.name})});
    const box=new THREE.Box3().setFromObject(g.scene);return{parts,box,scene:g.scene}
  }).catch(e=>{console.warn('[models] failed',path,e.message);cache.delete(path);return null}));
  return cache.get(path)}

// Instanced copies of a model: one InstancedMesh per part and per 250 m chunk, so copies out of view are culled.
// mats: list of Matrix4 (world placement of the model's origin).
const tmp=new THREE.Matrix4(),CH=250;
export function instanceModel(scene,model,mats,o={}){
  const out=[];if(!model||!mats.length)return out;const chunks=new Map();
  for(const m of mats){const k=Math.floor(m.elements[12]/CH)+','+Math.floor(m.elements[14]/CH);(chunks.get(k)||chunks.set(k,[]).get(k)).push(m)}
  const matOf=new Map(model.parts.map(p=>[p,o.material?o.material(p.mat):p.mat]));
  for(const list of chunks.values())for(const p of model.parts){
    const im=new THREE.InstancedMesh(p.geo,matOf.get(p),list.length);
    list.forEach((m,i)=>im.setMatrixAt(i,tmp.multiplyMatrices(m,p.local)));
    im.castShadow=o.shadow!==false;im.receiveShadow=true;if(o.layer)im.layers.set(o.layer);
    im.computeBoundingSphere();scene.add(im);out.push(im)}
  return out}
