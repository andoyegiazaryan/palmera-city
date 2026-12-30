import * as THREE from 'three';

// Photo material. Color, normal and ARM (occlusion, roughness) come from one texture set.
export function photo(set, options = {}) {
  const { variation = 0, average = 0.4, normalScale = 1, ...rest } = options;
  const material = new THREE.MeshStandardMaterial({
    map: set.color, normalMap: set.normal, roughnessMap: set.data, aoMap: set.data,
    metalness: 0, vertexColors: true, ...rest,
  });
  material.normalScale.setScalar(normalScale);
  if (variation) {
    // The same photo again, much larger, breaks the visible repetition.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        {
          float big = texture2D( map, vMapUv * 0.117 + vec2( 0.31, 0.17 ) ).g;
          float mid = texture2D( map, vMapUv.yx * 0.37 + vec2( 0.11, 0.53 ) ).g;
          diffuseColor.rgb *= mix( 1.0, ( big * 0.65 + mid * 0.35 ) / ${average.toFixed(3)}, ${variation.toFixed(2)} );
        }`);
    };
    material.customProgramCacheKey = () => `variation${variation}-${average}`;
  }
  return material;
}

export function createMaterials({ textures, paint }) {
  const t = textures;
  const list = {
    asphalt: photo(t.asphalt, { variation: 0.8, average: 0.093, normalScale: 0.75 }),
    decal: photo(t.patch, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    paint: new THREE.MeshStandardMaterial({
      map: paint, transparent: true, depthWrite: false, vertexColors: true, roughness: 0.62,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    sidewalk: photo(t.sidewalk, { variation: 0.5, average: 0.33 }),
    concrete: photo(t.concrete, { variation: 0.3, average: 0.41 }),
    grass: photo(t.grass, { variation: 0.6, average: 0.2 }),
    plaster: photo(t.plaster, { variation: 0.55, average: 0.57, normalScale: 0.8 }),
    bricks: photo(t.bricks, { variation: 0.3, average: 0.13, normalScale: 0.9 }),
    pavers: photo(t.pavers, { variation: 0.45, average: 0.17 }),
    tiles: photo(t.tiles, { variation: 0.35, average: 0.09 }),
    wood: photo(t.wood, { side: THREE.DoubleSide }),
    pool: new THREE.MeshStandardMaterial({ color: 0x2f9fb0, roughness: 0.07, normalMap: t.plaster.normal, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.1 }),
    frame: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),          // lamps that are on
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.92, envMapIntensity: 1.15 }),
  };
  for (const [name, material] of Object.entries(list)) material.name = name;
  return list;
}
