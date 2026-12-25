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

export function runningGear(group: THREE.Group, steel: THREE.Material, dark: THREE.Material, loco: boolean) {
  const box = fittings(group);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const door = end * (loco ? 7.45 : 10.65);
      for (const offset of [-0.46, 0.46]) {
        box(steel, side * 1.64, 1.88, door + offset, 0.035, 1.55, 0.035);
      }
      for (let step = 0; step < 3; step++) {
        box(dark, side * 1.46, 0.41 + step * 0.26, door, 0.35, 0.06, 0.84);
      }
      for (const axle of loco ? [-1.45, 0, 1.45] : [-1.05, 1.05]) {
        const z = end * (loco ? 5.8 : 7.4) + axle;
        box(dark, 1.18 * side, 0.53, z, 0.28, 0.34, 0.42);
        box(steel, 1.33 * side, 0.53, z, 0.04, 0.16, 0.2);
        for (let coil = 0; coil < 5; coil++) {
          const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.035, 8), steel);
          spring.position.set(1.23 * side, 0.7 + coil * 0.064, z);
          group.add(spring);
        }
      }
    }
    if (!loco) {
      box(dark, side * 0.95, 0.56, side * 2.8, 0.94, 0.6, 3.7);
      box(steel, side * 1.45, 0.59, side * 2.8, 0.04, 0.43, 3.4);
      box(dark, 0, 0.92, side * 11.7, 0.34, 0.28, 0.6);
      for (let rib = 0; rib < 5; rib++) {
        box(dark, 0, 2.25, side * (11.52 + rib * 0.1), 1.47, 2.4, 0.055);
      }
    }
  }
}
