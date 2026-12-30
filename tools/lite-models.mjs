import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';
import {textureCompress,meshopt,prune,dedup} from '@gltf-transform/functions';import sharp from 'sharp';import fs from 'fs';import path from 'path';
await MeshoptDecoder.ready;await MeshoptEncoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const [src,dst,max,q]=process.argv.slice(2);fs.mkdirSync(dst,{recursive:true});
for(const f of fs.readdirSync(src).filter(f=>f.endsWith('.glb'))){const d=await io.read(path.join(src,f));
  await d.transform(dedup(),prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[+max,+max],quality:+q}),meshopt({encoder:MeshoptEncoder,level:'high'}));
  await io.write(path.join(dst,f),d);console.log(f,fs.statSync(path.join(src,f)).size,'->',fs.statSync(path.join(dst,f)).size)}
