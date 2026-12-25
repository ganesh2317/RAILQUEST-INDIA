import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Batch fixed parts once in vehicle space. Lamps and animated parts stay independent.
export function batchParts(group: THREE.Group, exclude: THREE.Mesh[] = []) {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const part of [...group.children]) {
    if (!(part instanceof THREE.Mesh) || exclude.includes(part)) continue;
    part.updateMatrix();
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    geometry.applyMatrix4(part.matrix);
    const batch = batches.get(part.material) ?? [];
    batch.push(geometry);
    batches.set(part.material, batch);
    group.remove(part);
  }
  for (const [material, parts] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

export function fittings(group: THREE.Group) {
  return (material: THREE.Material, x: number, y: number, z: number,
    width: number, height: number, length: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
}
