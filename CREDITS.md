# ACHOTA DRIVES: third-party assets

Game code, tracks, procedural textures and effects are by Krishna Sapkota (TheChris2pher).

## 3D models in `models/`

### Car bodies (`models/cars/`)
- **Source models: Mint free 3D models, CC0 1.0 (public domain).** https://github.com/mintdotgg/free-3d-models
- **Web versions** (wheels removed, paint mask, WebP textures, meshopt compression) are taken from the game
  Velocity Isle by Punjabi Studio (CPM Punjabi), https://github.com/uzairkadher/velocity-isle, released under the MIT License:

  > Copyright (c) 2026 Punjabi Studio (CPM Punjabi)
  > Copyright (c) Sahil Koditkar (original Turbo Tour)
  >
  > Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
  > documentation files (the "Software"), to deal in the Software without restriction, including without limitation
  > the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
  > permit persons to whom the Software is furnished to do so, subject to the following conditions:
  > The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.

  Files: red-sports, sedan, supercar, muscle, sedan-sports, race-future, hatchback, race, vintage.
  The wheel sizes and axle positions in `carmodel.js` are the measurements published with those files.

### Scenery (`models/env/`)
- **Poly Haven, CC0 1.0** (https://polyhaven.com): island_tree_01, island_tree_02, tree_small_02, quiver_tree_01,
  dead_tree_trunk_02, shrub_02, fern_02, namaqualand_boulder_02, namaqualand_boulder_04, coast_rocks_05,
  rock_moss_set_01, modular_factory_facade, concrete_road_barrier, fire_hydrant, Barrel_01, old_tyre.
- **Mint, CC0 1.0** (https://github.com/mintdotgg/free-3d-models): coconut_palm_tree, date_palm_tree,
  saguaro_cactus, wild_grass_clump, traffic_cone, brick_apartment_building, family_house.
- Both sets were taken from the GLB copies in https://github.com/ChrisWu132/real-3d-models (glb branch), then
  simplified and recompressed with glTF-Transform for the game.

If you enjoy these models, please consider supporting Poly Haven: https://www.patreon.com/polyhaven

## Code libraries
- three.js r160 (MIT), including GLTFLoader and BufferGeometryUtils: `lib/three.module.js`, `gltf.js`, `bufgeo.js`.
- meshoptimizer decoder (MIT), Copyright (C) 2016-2026 Arseny Kapoulkine: `meshopt.js`.
