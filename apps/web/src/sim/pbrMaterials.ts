import * as THREE from 'three';

export interface PbrMaterialSet {
  ballast: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  terrain: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
}

function loadTex(
  loader: THREE.TextureLoader,
  url: string,
  repeatX: number,
  repeatY: number,
  isColor: boolean
): THREE.Texture {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

/**
 * Loads CC0 1K PBR texture sets (Diffuse + Normal + Roughness) from Poly Haven
 * stored locally in /textures/.
 */
export function createCorridorPbrMaterials(low = false): PbrMaterialSet {
  const loader = new THREE.TextureLoader();

  const ballast = new THREE.MeshStandardMaterial({
    map: loadTex(loader, '/textures/ballast_diff.jpg', 2, 4, true),
    normalMap: low ? null : loadTex(loader, '/textures/ballast_nor.jpg', 2, 4, false),
    roughnessMap: low ? null : loadTex(loader, '/textures/ballast_rough.jpg', 2, 4, false),
    roughness: 0.92,
    metalness: 0.05,
  });

  const concrete = new THREE.MeshStandardMaterial({
    map: loadTex(loader, '/textures/concrete_diff.jpg', 4, 24, true),
    normalMap: low ? null : loadTex(loader, '/textures/concrete_nor.jpg', 4, 24, false),
    roughnessMap: low ? null : loadTex(loader, '/textures/concrete_rough.jpg', 4, 24, false),
    roughness: 0.85,
    metalness: 0.05,
  });

  const terrain = new THREE.MeshStandardMaterial({
    map: loadTex(loader, '/textures/terrain_diff.jpg', 80, 80, true),
    normalMap: low ? null : loadTex(loader, '/textures/terrain_nor.jpg', 80, 80, false),
    roughnessMap: low ? null : loadTex(loader, '/textures/terrain_rough.jpg', 80, 80, false),
    roughness: 0.95,
    metalness: 0.0,
  });

  const metal = new THREE.MeshStandardMaterial({
    map: loadTex(loader, '/textures/metal_diff.jpg', 1, 8, true),
    normalMap: low ? null : loadTex(loader, '/textures/metal_nor.jpg', 1, 8, false),
    roughnessMap: low ? null : loadTex(loader, '/textures/metal_rough.jpg', 1, 8, false),
    roughness: 0.42,
    metalness: 0.82,
  });

  if (low) {
    for (const material of [ballast, concrete, terrain, metal]) {
      if (material.map) material.map.anisotropy = 1;
    }
  }
  return { ballast, concrete, terrain, metal };
}
