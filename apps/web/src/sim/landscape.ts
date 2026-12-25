import * as THREE from 'three';
import { sampleRouteAtDistance, type CorridorRoute } from '@railquest/track-engine';

// World-anchored scenery. The seed depends on chainage, never the rendering window.
export function landscape(route: CorridorRoute, start: number, end: number, low: boolean) {
  const dummy = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const part = (distance: number, offset: number, y: number, width: number, height: number,
    length: number, color: number, tilt = 0) => {
    const { position, tangent } = sampleRouteAtDistance(route, distance, offset);
    dummy.position.set(position.x, y, position.z);
    dummy.rotation.set(0, Math.atan2(tangent.x, tangent.z), tilt, 'YXZ');
    dummy.scale.set(width, height, length);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    colors.push(new THREE.Color(color));
  };
  for (let d = Math.ceil(start / 54) * 54; d < end; d += 54) {
    const seed = d / 54;
    const station = route.stations.some(st => Math.abs(d - st.distanceMeters) < 155);
    const town = station || d < 8500 || route.totalLengthMeters - d < 4500 || seed % 37 < 5;
    // Twin portals, suspended insulators and contact-wire droppers.
    part(d, 7.55, 3.44, 0.2, 7.18, 0.2, 0x586368);
    part(d, 2.5, 7, 10.45, 0.17, 0.22, 0x626767);
    for (const wire of [0, 4.8]) {
      part(d, wire, 6.68, 0.1, 0.57, 0.1, 0x372e27);
      for (let i = 0; i < 4; i++) part(d, wire, 6.47 + i * 0.13, 0.22, 0.06, 0.22, 0x47352c);
      for (let i = 0; i < 3; i++) part(d + i * 18, wire, 5.95, 0.024, 0.8, 0.024, 0x262623);
    }
    for (const side of [-1, 1]) {
      const edge = side < 0 ? -3.4 : 8.3;
      if (!station) {
        part(d, edge, -0.15, 0.8, 0.18, 55, 0x625546);
        part(d, edge + side * 2, 0.62, 0.06, 0.08, 55, 0x827863);
        for (let i = -24; i <= 24; i += 6) {
          part(d + i, edge + side * 2, 0.35, 0.14, 1.4, 0.14, 0xb7ada0);
        }
      }
      if (town) {
        part(d, side * 22, -0.23, 6, 0.18, 55, 0x746f64);
        for (let i = 0; i < (low ? 2 : 4); i++) {
          const at = d + i * 13;
          const x = side * (35 + (seed + i) % 4 * 4);
          const h = 3.3 * (1 + ((seed * 7 + i) % 4));
          part(at, x, h / 2 - 0.2, 10, h, 10, [0xe4d19f, 0xc58664, 0x97b7ae, 0xd3c1ac][(seed + i) % 4]!);
          part(at, x, h, 10.6, 0.45, 10.6, 0x884c39);
          for (let level = 2; level < h; level += 3.3) {
            part(at, x - side * 5, level, 0.18, 1.23, 5.5, 0x324047);
          }
        }
      } else {
        part(d, side * 48, -0.26, 55, 0.18, 54, [0xaba353, 0x85752f, 0x96a74a, 0x638438][seed % 4]!);
        for (let i = 0; i < 12; i++) {
          part(d, side * (22 + i * 4.5), -0.12, 0.24, 0.19, 53, 0x59492a);
        }
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), matrices.length);
  matrices.forEach((matrix, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, colors[i]!);
  });
  mesh.receiveShadow = true;
  return mesh;
}
