import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocomotiveSimSpec } from '@railquest/train-physics';

export type CoachType = 'ICF' | 'LHB';
type Vehicle = LocomotiveSimSpec['classCode'] | CoachType;
const files: Record<Vehicle, string> = {
  'WAP-7': 'wap7',
  'WAP-4': 'wap4',
  'WDP-4D': 'wdp4d',
  ICF: 'icf-coach',
  LHB: 'lhb-coach',
};
export const lengthMeters: Record<Vehicle, number> = {
  'WAP-7': 20.56,
  'WAP-4': 18.8,
  'WDP-4D': 21.244,
  ICF: 22.297,
  LHB: 24,
};
const templates = new Map<Vehicle, THREE.Group>();
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.16 });

// Rail Island exports the wheels for a whole bogie in one triangle list.
// Split by axle and centre each wheel pair on its own rolling axis.
function splitAxles(truck: THREE.Object3D, count: number) {
  const groups = Array.from({ length: count }, () => new THREE.Group());
  for (const mesh of [...truck.children]) {
    if (!(mesh instanceof THREE.Mesh) || !['tyre', 'wheel'].includes(mesh.material.name)) continue;
    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox;
    const pitch = (max.x - min.x - (max.y - min.y)) / (count - 1);
    const positions = geo.attributes.position;
    const indices = groups.map(() => [] as number[]);
    for (let i = 0; i < positions.count; i += 3) {
      const x = (positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)) / 3;
      const axle = Math.round((x - min.x - (max.y - min.y) / 2) / pitch);
      indices[THREE.MathUtils.clamp(axle, 0, count - 1)]!.push(i, i + 1, i + 2);
    }
    groups.forEach((group, i) => {
      const part = geo.clone();
      part.setIndex(indices[i]!);
      group.add(new THREE.Mesh(part.toNonIndexed(), mesh.material));
    });
    truck.remove(mesh);
  }
  for (const group of groups) {
    const centre = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.name = 'axle';
    group.position.copy(centre);
    for (const part of group.children) part.position.sub(centre);
    truck.add(group);
  }
}

// Batch rigid siblings without baking the transforms of articulated GLB nodes.
function batch(group: THREE.Object3D) {
  const parts: THREE.BufferGeometry[] = [];
  for (const child of [...group.children]) {
    if (!(child instanceof THREE.Mesh)) {
      batch(child);
      continue;
    }
    if (child.material.name === 'lampHead' || child.material.name === 'lampRed') {
      // Each GLB combines lamps on both ends. Illuminate only the relevant face.
      const position = child.geometry.attributes.position;
      const indices = [];
      for (let i = 0; i < position.count; i += 3) {
        if (position.getX(i) > 0 === (child.material.name === 'lampHead')) indices.push(i, i + 1, i + 2);
      }
      child.geometry.setIndex(indices);
      continue;
    }
    child.updateMatrix();
    const geo = child.geometry.clone().applyMatrix4(child.matrix);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) child.material.color.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
    group.remove(child);
  }
  if (parts.length) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), paint);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

export async function loadStock() {
  const loader = new GLTFLoader();
  await Promise.all(
    (Object.keys(files) as Vehicle[]).map(async (type) => {
      if (templates.has(type)) return;
      const gltf = await loader.loadAsync('/models/' + files[type] + '.glb');
      const root = gltf.scene.children[0]!;
      for (const support of root.userData.rig.supports) {
        const truck = root.getObjectByName(support.node)!;
        splitAxles(truck, support.axles);
      }
      batch(root);
      gltf.scene.rotation.y = Math.PI / 2;
      gltf.scene.animations = gltf.animations;
      templates.set(type, gltf.scene);
    }),
  );
}

export function vehicle(type: Vehicle) {
  const model = templates.get(type)!.clone();
  const mixer = new THREE.AnimationMixer(model);
  for (const clip of model.animations) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.paused = true;
  }
  const pose = (position: number) => {
    // Stop the shoe at the route wire (5.55 m), allowing for the 245 mm rail elevation.
    const travel = type === 'WAP-7' ? 0.6 : type === 'WAP-4' ? 0.64 : 1;
    for (const clip of model.animations) mixer.clipAction(clip).time = position * clip.duration * travel;
    mixer.update(0);
  };
  pose(type === 'ICF' || type === 'LHB' ? 0 : 1);
  const trucks = model.children[0]!.children.filter((child) => /^bogie[01]$/.test(child.name));
  const group = new THREE.Group();
  group.add(model);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.05, lengthMeters[type] - 0.5),
    new THREE.MeshBasicMaterial({
      color: 0x120f0d,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.1;
  group.add(shadow);
  const lamps = new Map<string, THREE.MeshStandardMaterial>();
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.material.name.startsWith('lamp')) return;
    node.material = node.material.clone();
    lamps.set(node.material.name, node.material);
    node.material.color.set('#332b2a');
  });
  const lights = (name: string, on: boolean) => {
    const material = lamps.get(name);
    if (material)
      material.emissive.set(on ? (name === 'lampHead' ? '#fff5cf' : '#ff1000') : 0).multiplyScalar(3);
  };
  return { group, model, trucks, pose, lights };
}

export function createLocomotiveMesh(spec: LocomotiveSimSpec) {
  const loco = vehicle(spec.classCode);
  loco.lights('lampHead', true);
  const headlightBeam = new THREE.SpotLight('#fef9c3', 110, 220, Math.PI / 6, 0.45, 1.3);
  headlightBeam.position.set(0, 2.1, -lengthMeters[spec.classCode] / 2);
  headlightBeam.target.position.set(0, 0.4, -75);
  loco.group.add(headlightBeam, headlightBeam.target);
  return { ...loco, headlightBeam };
}
