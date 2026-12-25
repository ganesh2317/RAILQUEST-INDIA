import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { batchParts, fittings } from './details.ts';

export const cameras = [
  'CAB',
  'CHASE',
  'FRONT',
  'TRACKSIDE',
  'SIDE',
  'AERIAL',
  'FREE',
  'PASSENGER',
] as const;
export type CameraMode = (typeof cameras)[number];

export function passengerBay(barred: boolean) {
  const bay = new THREE.Group();
  const box = fittings(bay);
  const vinyl = new THREE.MeshStandardMaterial({ color: '#175883' });
  const wall = new THREE.MeshStandardMaterial({ color: '#ccd6ce' });
  const seal = new THREE.MeshStandardMaterial({ color: '#283137' });
  const trim = new THREE.MeshStandardMaterial({ color: '#9da6ab', metalness: 0.5 });
  box(seal, 0, 1.24, 0, 3.1, 0.1, 23);
  box(wall, 0, 3.62, 0, 3.1, 0.12, 23);
  for (const side of [-1, 1]) {
    const x = 1.5 * side;
    box(wall, x, 1.57, 0, 0.1, 0.72, 23);
    box(wall, x, 3.32, 0, 0.1, 0.64, 23);
    for (const y of [1.94, 3]) box(seal, x, y, 0, 0.15, 0.07, 23);
    if (barred) {
      for (const y of [2.08, 2.25, 2.42, 2.59, 2.76, 2.93]) box(trim, x, y, 0, 0.025, 0.025, 23);
    }
    box(trim, x * 0.93, 1.87, 0, 0.23, 0.06, 23);
    for (let i = -5; i <= 5; i++) {
      const z = i * 2;
      box(wall, x, 2.48, z - 1, 0.14, 1.18, 0.4);
      for (const edge of [-0.78, 0.78]) box(seal, x, 2.48, z + edge, 0.15, 1.08, 0.06);
      box(vinyl, side * 0.92, 1.67, z + 0.28, 1, 0.15, 0.8);
      box(vinyl, side * 0.92, 2.06, z + 0.69, 1, 0.85, 0.13);
      box(wall, side * 0.92, 2.42, z + 0.69, 0.68, 0.21, 0.145);
      box(trim, side * 1.04, 3.13, z, 0.86, 0.05, 2);
    }
  }
  batchParts(bay);
  return bay;
}

export class CameraManager {
  mode: CameraMode = 'CHASE';
  fov = 58;
  distance = 43;
  height = 12;
  private yaw = 0;
  private pitch = 0;
  private reset = true;
  private post = 1;
  private transitionStart = 0;
  private previousOffset = new THREE.Vector3();
  private previousAim = new THREE.Vector3();
  private lastAim = new THREE.Vector3();
  private orbit: OrbitControls;
  private keys = new Set<string>();
  private events = new AbortController();

  constructor(
    private camera: THREE.PerspectiveCamera,
    private canvas: HTMLCanvasElement,
  ) {
    this.orbit = new OrbitControls(camera, canvas);
    this.orbit.enabled = false;
    this.orbit.minDistance = 4;
    this.orbit.maxDistance = 400;
    this.orbit.maxPolarAngle = Math.PI / 2;
    const options = { signal: this.events.signal };
    const pointers = new Map<number, THREE.Vector2>();
    canvas.addEventListener('pointerdown', (event) => {
      if (this.orbit.enabled) return;
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, new THREE.Vector2(event.clientX,event.clientY));
    }, options);
    canvas.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId), options);
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const point = pointers.get(e.pointerId);
        if (!point || this.orbit.enabled || !canvas.hasPointerCapture(e.pointerId)) return;
        const dx = e.clientX - point.x;
        const dy = e.clientY - point.y;
        if (pointers.size > 1) {
          const other = [...pointers.values()].find(p => p !== point)!;
          const before = point.distanceTo(other);
          point.set(e.clientX,e.clientY);
          this.fov = THREE.MathUtils.clamp(this.fov + (before - point.distanceTo(other)) * .14,35,85);
          return;
        }
        point.set(e.clientX,e.clientY);
        const inside = this.mode === 'CAB' || this.mode === 'PASSENGER';
        const range = inside ? 0.58 : Math.PI;
        this.yaw = THREE.MathUtils.clamp(this.yaw - dx * 0.006, -range, range);
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.005, -0.38, 0.38);
      },
      options,
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.orbit.enabled) return;
        e.preventDefault();
        this.fov = THREE.MathUtils.clamp(this.fov + Math.sign(e.deltaY) * 3, 35, 85);
      },
      { ...options, passive: false },
    );
  }

  select(mode: CameraMode) {
    const follow = ['FRONT', 'CHASE', 'SIDE', 'AERIAL'];
    const tween = follow.includes(this.mode) && follow.includes(mode) && mode !== this.mode;
    this.transitionStart = tween ? performance.now() : 0;
    this.mode = mode;
    this.reset = true;
    this.yaw = this.pitch = 0;
    this.keys.clear();
    this.orbit.enabled = mode === 'FREE';
    // Fade across cuts between sealed interiors and exterior rigs.
    this.canvas.getAnimations().forEach((animation) => animation.cancel());
  }

  nextPost() {
    this.post *= -1;
    this.select('TRACKSIDE');
  }

  move(code: string, down: boolean) {
    if (this.mode !== 'FREE' || !['KeyI', 'KeyJ', 'KeyK', 'KeyU', 'KeyO', 'KeyP'].includes(code))
      return false;
    if (down) this.keys.add(code);
    else this.keys.delete(code);
    return true;
  }

  clearKeys() {
    this.keys.clear();
  }

  update(loco: THREE.Group, coach: THREE.Group, dt: number, reverse: boolean) {
    const camera = this.camera;
    const local = (x: number, y: number, z: number) =>
      new THREE.Vector3(x, y, z).applyQuaternion(loco.quaternion).add(loco.position);
    // Preserve enough horizontal space for the desk and train in portrait.
    const portrait = Math.max(0,1-camera.aspect);
    const verticalFov = Math.min(96,this.fov + portrait * 58);
    if (camera.fov !== verticalFov) {
      camera.fov = verticalFov;
      camera.updateProjectionMatrix();
    }
    if (this.reset && !this.transitionStart)
      this.canvas.animate([{ opacity: 0.1 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
    if (this.mode === 'FREE') {
      if (this.reset) {
        this.orbit.target.copy(local(0, 2, 0));
        camera.position.copy(local(22, 16, -24));
      }
      const axis = (a: string, b: string) =>
        Number(this.keys.has('Key' + a)) - Number(this.keys.has('Key' + b));
      const delta = new THREE.Vector3(axis('U', 'J'), 0, axis('K', 'I')).applyQuaternion(
        camera.quaternion,
      );
      delta.y += axis('O', 'P');
      delta.multiplyScalar(dt * 18);
      this.orbit.target.add(delta);
      camera.position.add(delta);
      this.orbit.update();
      camera.position.y = Math.max(1, camera.position.y);
      const relative = camera.position
        .clone()
        .sub(loco.position)
        .applyQuaternion(loco.quaternion.clone().invert());
      if (Math.abs(relative.x) < 2 && Math.abs(relative.z) < 11 && relative.y < 6) {
        relative.x = relative.x < 0 ? -2 : 2;
        camera.position.copy(local(relative.x, relative.y, relative.z));
      }
      this.reset = false;
      return;
    }

    const aim = local(0, 2.3, 0);
    if (this.mode === 'CAB') {
      camera.position.copy(local(-0.54, 3.1, -7.76));
      aim.copy(local(4, -21, -85));
    } else if (this.mode === 'PASSENGER') {
      camera.position.set(0.09, 2.4, 0.22).applyQuaternion(coach.quaternion).add(coach.position);
      aim.set(4, 2.14, -1.5).applyQuaternion(coach.quaternion).add(coach.position);
    } else if (this.mode === 'TRACKSIDE') {
      if (this.reset) camera.position.copy(local(this.post * 9, 1.65, reverse ? 34 : -34));
    } else {
      const offset = new THREE.Vector3();
      switch (this.mode) {
        case 'CHASE':
          offset.set(this.distance * 0.49, this.height, this.distance);
          break;
        case 'FRONT':
          offset.set(-1.35, 2.3, -20);
          aim.copy(local(0, 2.2, -8));
          break;
        case 'SIDE':
          offset.set(-44, 4.2, 10);
          aim.copy(local(0, 2, 10));
          break;
        case 'AERIAL':
          offset.set(48, Math.max(285, 490 / camera.aspect), 210);
          aim.copy(local(0, 0, 210));
          break;
      }
      const radius = offset.length();
      const angle = Math.atan2(offset.x, offset.z) + this.yaw;
      const elevation = THREE.MathUtils.clamp(Math.asin(offset.y / radius) + this.pitch, 0.08, 1.53);
      const horizontal = radius * Math.cos(elevation);
      const destination = local(
        horizontal * Math.sin(angle),
        Math.max(3, radius * Math.sin(elevation)),
        horizontal * Math.cos(angle),
      );
      if (this.transitionStart) {
        // Travel around the train, never through its body on a front/rear switch.
        if (this.reset) {
          const inverse = loco.quaternion.clone().invert();
          this.previousOffset.copy(camera.position).sub(loco.position).applyQuaternion(inverse);
          this.previousAim.copy(this.lastAim).sub(loco.position).applyQuaternion(inverse);
        }
        const progress = THREE.MathUtils.smoothstep(performance.now() - this.transitionStart, 0, 480);
        const start = new THREE.Spherical().setFromVector3(this.previousOffset);
        const end = new THREE.Spherical().setFromVector3(
          destination.clone().sub(loco.position).applyQuaternion(loco.quaternion.clone().invert()),
        );
        const arc = end.theta - start.theta;
        const blended = new THREE.Vector3().setFromSphericalCoords(
          THREE.MathUtils.lerp(start.radius, end.radius, progress),
          THREE.MathUtils.lerp(start.phi, end.phi, progress),
          start.theta + Math.atan2(Math.sin(arc), Math.cos(arc)) * progress,
        );
        camera.position.copy(local(blended.x, blended.y, blended.z));
        aim.lerp(
          this.previousAim.clone().applyQuaternion(loco.quaternion).add(loco.position),
          1 - progress,
        );
        if (progress === 1) this.transitionStart = 0;
      } else {
        camera.position.lerp(destination, this.reset ? 1 : 1 - Math.exp(-10 * dt));
      }
      const relative = camera.position
        .clone()
        .sub(loco.position)
        .applyQuaternion(loco.quaternion.clone().invert());
      if (Math.abs(relative.x) < 2.2 && relative.z > 10)
        camera.position.y = Math.max(camera.position.y, loco.position.y + 5.5);
    }
    this.lastAim.copy(aim);
    camera.lookAt(aim);
    if (['TRACKSIDE', 'PASSENGER', 'CAB'].includes(this.mode)) {
      camera.rotateY(this.yaw);
      camera.rotateX(this.pitch);
    }
    this.reset = false;
  }

  dispose() {
    this.events.abort();
    this.orbit.dispose();
  }
}
