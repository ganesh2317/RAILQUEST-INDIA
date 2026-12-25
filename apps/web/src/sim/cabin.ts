import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { batchParts, fittings } from './details.ts';

interface Readings {
  speedKmh: number;
  effort: number;
  throttleNotch: number;
  serviceBrake: number;
  independentBrake: number;
  brakePipeBar: number;
  emergency: boolean;
  reverser: number;
  wipersOn: boolean;
  wiperPhase: number;
  distance: number;
  doors: boolean;
  raining: boolean;
}

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  return { ctx, map, material };
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function dial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  value: number,
  max: number,
  label: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 100, r / 100);
  disk(ctx, 0, 0, 100, '#48515e');
  disk(ctx, 0, 0, 96, '#070b12');
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px Arial';
  for (let i = 0; i <= 40; i++) {
    const angle = (i / 40 - 0.5) * 4.7;
    const major = i % 5 === 0;
    ctx.fillStyle = '#f2f4ed';
    ctx.save();
    ctx.rotate(angle);
    ctx.fillRect(-1.3, -92, 2.6, major ? 12 : 6);
    ctx.restore();
    if (major) ctx.fillText(String((i * max) / 40), Math.sin(angle) * 67, 5 - Math.cos(angle) * 67);
  }
  ctx.fillText(label, 0, 32);
  ctx.rotate((Math.min(1, value / max) - 0.5) * 4.7);
  ctx.fillStyle = '#ff694b';
  ctx.fillRect(-2.6, -81, 5.2, 98);
  disk(ctx, 0, 0, 7, '#dedede');
  ctx.restore();
}

function display(classCode: string, brakes: boolean) {
  const { ctx, map, material } = surface(512, 360);
  const line = (text: string, x: number, y: number, color = '#f6f8f2', size = 24) => {
    ctx.font = 'bold ' + size + 'px monospace';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  function paint(r: Readings) {
    ctx.fillStyle = '#101518';
    ctx.fillRect(0, 0, 512, 360);
    ctx.fillStyle = '#39454b';
    ctx.fillRect(0, 0, 512, 39);
    line(classCode, 12, 28, '#e0f9b3');
    line(brakes ? 'BRAKE SYSTEM' : 'DRIVER DISPLAY', 150, 28, '#beebed', 21);
    line(['REV', 'NEU', 'FWD'][r.reverser + 1]!, 442, 28, '#ffe17c');
    const train = r.emergency ? 1 : r.serviceBrake;
    const rows: [string, number, number][] = brakes
      ? [
          ['BP', r.brakePipeBar, 5],
          ['A9', train * 100, 100],
          ['IND', r.independentBrake * 100, 100],
        ]
      : [
          ['PWR', r.throttleNotch, 8],
          ['kN', Math.abs(r.effort), 400],
          ['BP', r.brakePipeBar, 5],
        ];
    rows.forEach(([key, v, max], i) => {
      const y = 76 + i * 58;
      line(key, 10, y, '#b5c4c9');
      line(v.toFixed(key === 'BP' ? 1 : 0), 83, y);
      ctx.fillStyle = '#384145';
      ctx.fillRect(11, y + 9, 189, 14);
      const width = Math.min(1, v / max) * 189;
      ctx.fillStyle = brakes && i > 0 ? '#ffae3f' : '#62dac3';
      ctx.fillRect(11, y + 9, width, 14);
      for (let j = 0; j < 189; j += 14) {
        ctx.fillStyle = '#101518';
        ctx.fillRect(11 + j, y + 9, 2, 14);
      }
    });
    dial(
      ctx,
      357,
      145,
      101,
      brakes ? r.brakePipeBar : r.speedKmh,
      brakes ? 8 : 160,
      brakes ? 'BP bar' : 'km/h',
    );
    line((brakes ? r.brakePipeBar : r.speedKmh).toFixed(1), 316, 223, '#e6ffb0', 27);
    ctx.fillStyle = r.emergency ? '#ea5438' : '#75d8e0';
    ctx.fillRect(0, 250, 512, 34);
    line(
      r.emergency
        ? 'EMERGENCY BRAKE'
        : r.doors
          ? 'DOOR INTERLOCK'
          : brakes
            ? 'PNEUMATIC BRAKES'
            : 'TRACTION MONITOR',
      12,
      275,
      '#0b2229',
    );
    ctx.fillStyle = '#26384c';
    ctx.fillRect(0, 288, 512, 34);
    line(brakes ? 'TRAIN  ' + Math.round(train * 100) + ' %' : 'NOTCH  ' + r.throttleNotch, 12, 314);
    line(
      brakes ? 'LOCO  ' + Math.round(r.independentBrake * 100) + ' %' : Math.round(r.effort) + ' kN',
      268,
      314,
    );
    line((r.distance / 1000).toFixed(2) + ' km', 12, 350, '#cee9ae');
    line(r.speedKmh.toFixed(1) + ' km/h', 268, 350, '#cee9ae');
    map.needsUpdate = true;
  }
  return { material, paint };
}

// The wipers clear the sector traversed by each blade on the front panes.
function windscreen(sideWindow = false) {
  const { ctx, material, map } = surface(1024, 640);
  material.transparent = true;
  material.depthWrite = false;
  const drops = Array.from({ length: sideWindow ? 4800 : 3100 }, () => {
    const x = Math.random() * 1024;
    const y = Math.random() * 640;
    const radius = Math.hypot(x - 512, 640 - y);
    const swept = radius < 558 && radius > 103 && Math.abs(Math.atan2(x - 512, 640 - y)) < 0.87;
    return { x, y, swept, size: 1 + Math.random() ** 4 * 5 };
  });
  let last = -1;
  function update(on: boolean, wiping: boolean) {
    const step = on ? (wiping ? 1 : 0) : -1;
    if (step === last) return;
    last = step;
    ctx.clearRect(0, 0, 1024, 640);
    if (!on) {
      map.needsUpdate = true;
      return;
    }
    ctx.fillStyle = '#2335483d';
    ctx.fillRect(0, 0, 1024, 640);
    for (const { x, y, size, swept } of drops) {
      if (wiping && swept) continue;
      disk(ctx, x, y, size, '#101e3073');
      disk(ctx, x, y + size * 0.47, size * 0.68, '#b6cfda73');
      disk(ctx, x - size * 0.3, y - size * 0.45, size * 0.31, '#ffffffd9');
    }
    map.needsUpdate = true;
  }
  return { material, update };
}

export type DriverCabinRig = ReturnType<typeof createDriverCabinRig>;
export function createDriverCabinRig(classCode: string) {
  const group = new THREE.Group();
  const fixed = new THREE.Group();
  group.add(fixed);
  const box = fittings(fixed);
  const paint = (color: string) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.54, metalness: 0.17 });
  const enamel = paint('#b9c1c7'),
    navy = paint('#173257'),
    rubber = paint('#141821');
  const steel = paint('#8693a1'),
    red = paint('#bc3025'),
    frame = paint('#413228');
  const light = new THREE.PointLight(0xffe7c6, 1.35, 2.3);
  light.name = 'deskLight';
  light.position.set(-0.5, 3.42, -8.52);
  group.add(light);
  const loader = new THREE.TextureLoader();
  function finish(name: string, color = '#ffffff', mirror = false) {
    const map = loader.load('/textures/cab-' + name + '.webp');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    if (mirror) {
      map.repeat.x = -1;
      map.offset.x = 1;
    }
    return new THREE.MeshStandardMaterial({ map, color, metalness: 0.08, roughness: 0.65 });
  }
  const desktop = finish('desk');
  const gate = finish('gate');
  const pillar = finish('pillar');
  const rounded = (
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    radius: number,
  ) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 3, radius), material);
    mesh.position.set(x, y, z);
    fixed.add(mesh);
    return mesh;
  };
  rounded(desktop, 0, 2.01, -8.98, 2.82, 0.578, 1.12, 0.043);
  const countertop = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.09), desktop);
  countertop.rotation.x = -Math.PI / 2;
  countertop.position.set(0, 2.301, -8.98);
  fixed.add(countertop);
  box(rubber, 0, 2.21, -8.41, 2.78, 0.04, 0.03);
  box(enamel, 0, 2.52, -9.29, 2.81, 0.48, 0.18).rotation.x = -0.24;
  rounded(enamel, 0, 2.77, -9.26, 2.84, 0.043, 0.35, 0.012);
  rounded(rubber, 0, 2.314, -9.07, 2.77, 0.034, 0.048, 0.015);
  box(steel, 0, 2.75, -9.082, 2.81, 0.004, 0.003);
  box(rubber, 0, 2.744, -9.18, 2.83, 0.017, 0.24);
  box(frame, 0, 3.82, -8.55, 3.14, 0.18, 2.8);
  box(rubber, 0, 3.63, -9.42, 2.89, 0.18, 0.25);
  const rain = windscreen();
  const sideRain = windscreen(true);
  const panes: THREE.Mesh[] = [];
  const wipers: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    box(pillar, side * 1.43, 2.04, -8.55, 0.13, 1.39, 2.5);
    box(rubber, side * 1.372, 2.753, -8.63, 0.092, 0.04, 1.9);
    box(steel, side * 1.341, 2.779, -8.63, 0.016, 0.012, 1.9);
    box(rubber, side * 0.65, 2.05, -7.89, 0.62, 0.17, 0.58);
    box(rubber, side * 0.65, 2.42, -7.55, 0.62, 0.85, 0.12);
    box(steel, side * 1.42, 3.13, -8.32, 0.06, 0.96, 0.05);
    box(rubber, side * 0.69, 3.52, -9.35, 1.26, 0.075, 0.06);
    for (let i = -5; i <= 5; i++) {
      box(rubber, side * 0.69 + i * 0.11, 3.14, -9.69, 0.008, 0.99, 0.012).rotation.x = 0.16;
    }
    box(rubber, side * 0.69, 3.37, -9.66, 1.32, 0.009, 0.015);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.33, 0.83), rain.material);
    pane.position.set(side * 0.69, 3.16, -9.48);
    pane.rotation.x = 0.16;
    group.add(pane);
    panes.push(pane);
    const sideGlass = pane.clone();
    sideGlass.material = sideRain.material;
    sideGlass.position.set(side * 1.41, 3.14, -8.89);
    sideGlass.rotation.set(0, (-side * Math.PI) / 2, 0);
    group.add(sideGlass);
    panes.push(sideGlass);
    const wiper = new THREE.Group();
    wiper.position.set(side * 0.69, 2.745, -9.54);
    wiper.rotation.order = 'XYZ';
    wiper.rotation.x = 0.16;
    fittings(wiper)(rubber, 0, 0.34, 0, 0.015, 0.68, 0.018);
    fittings(wiper)(rubber, 0.018, 0.43, 0, 0.023, 0.53, 0.014);
    group.add(wiper);
    wipers.push(wiper);
  }
  for (const x of [-1.37, 0, 1.37]) {
    box(rubber, x, 3.12, -9.49, 0.147, 1.1, 0.14).rotation.x = 0.16;
    box(pillar, x, 3.12, -9.43, 0.108, 1.1, 0.11).rotation.x = 0.16;
  }
  const screens = [display(classCode, false), display(classCode, true)];
  const gauges = surface(768, 340);
  const targets = new Map<THREE.Object3D, string>();
  const labels = ['Headlights', 'Wipers', 'Cab light', 'Reverser'];
  function panel(x: number, width: number) {
    const plate = new THREE.Group();
    plate.position.set(x, 2.52, -9.18);
    plate.rotation.x = -0.24;
    group.add(plate);
    const part = fittings(plate);
    part(navy, 0, 0, 0, width, 0.406, 0.04);
    for (const side of [-1, 1])
      for (const y of [-0.18, 0.18]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.005, 6), steel);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(side * (width / 2 - 0.02), y, 0.022);
        plate.add(bolt);
      }
    return plate;
  }
  screens.forEach((screen, i) => {
    const sign = i ? 1 : -1;
    const plate = panel(i ? -0.365 : -1.01, 0.612);
    const part = fittings(plate);
    // Align live glass with the recessed opening in the mirrored steel fascias.
    part(finish('plate', '#e3e6f4', i === 1), 0, 0, 0.026, 0.604, 0.395, 0.012);
    part(screen.material, -sign * 0.079, 0.02, 0.034, 0.369, 0.236, 0.002);
    const tags = surface(320, 64);
    tags.ctx.fillStyle = '#0b1019';
    tags.ctx.fillRect(0, 0, 320, 64);
    tags.ctx.font = 'bold 36px Arial';
    tags.ctx.textAlign = 'center';
    tags.ctx.fillStyle = '#e3e5d8';
    tags.ctx.fillText(i ? 'CAB    REV' : 'HEAD   WIP', 160, 47);
    part(tags.material, sign * 0.218, -0.042, 0.034, 0.156, 0.031, 0.003);
    batchParts(plate);
    for (let j = 0; j < 2; j++) {
      const button = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.02, 16), j ? red : steel);
      button.rotation.x = Math.PI / 2;
      button.position.set(sign * 0.218 + (j - 0.5) * 0.073, -0.101, 0.042);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.032, 0.006, 24), steel);
      rim.rotation.copy(button.rotation);
      rim.position.copy(button.position);
      rim.position.z = 0.036;
      plate.add(rim, button);
      targets.set(button, labels[i * 2 + j]!);
    }
  });
  const bank = panel(0.443, 0.954);
  fittings(bank)(finish('bank'), 0, 0, 0.022, 0.938, 0.385, 0.006);
  gauges.material.transparent = true;
  gauges.material.depthWrite = false;
  fittings(bank)(gauges.material, 0, 0, 0.028, 0.938, 0.385, 0.002);
  batchParts(bank);
  const repeater = panel(1.158, 0.41);
  fittings(repeater)(rubber, 0, 0, 0.04, 0.39, 0.31, 0.04);
  fittings(repeater)(screens[0]!.material, 0, 0, 0.063, 0.35, 0.245, 0.008);
  batchParts(repeater);
  function lever(x: number, action: string, handle: THREE.Material, width: number) {
    const tag = surface(384, 72);
    tag.ctx.fillStyle = '#111b2a';
    tag.ctx.fillRect(0, 0, 384, 72);
    tag.ctx.font = 'bold 44px Arial';
    tag.ctx.textAlign = 'center';
    tag.ctx.fillStyle = '#ece7da';
    tag.ctx.fillText(action.toUpperCase(), 192, 52);
    box(tag.material, x, 2.345, -8.583, width * 0.95, 0.042, 0.003);
    box(navy, x, 2.306, -8.77, width + 0.035, 0.016, 0.47);
    rounded(rubber, x, 2.343, -8.77, width, 0.07, 0.37, 0.017);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.016, 0.349), gate);
    face.rotation.x = -Math.PI / 2;
    face.position.set(x, 2.379, -8.77);
    fixed.add(face);
    const pivot = new THREE.Group();
    pivot.position.set(x, 2.365, -8.77);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.122, 16), steel);
    shaft.position.y = 0.061;
    const grip = new THREE.Mesh(new RoundedBoxGeometry(width * 0.82, 0.058, 0.077, 3, 0.022), handle);
    grip.position.y = 0.123;
    pivot.add(shaft, grip);
    group.add(pivot);
    targets.set(pivot, action);
    return pivot;
  }
  const power = lever(-1.04, 'Power', rubber, 0.154);
  const train = lever(-0.255, 'Train brake', red, 0.218);
  const independent = lever(0.012, 'Loco brake', rubber, 0.145);
  // Recessed auxiliary switch strip between master controller and A9 valve.
  rounded(navy, -0.692, 2.307, -8.77, 0.093, 0.021, 0.468, 0.009);
  const aux = ['Sand', 'Doors', 'Tail', 'Emergency'];
  const keyCaps = [paint('#ce7628'), paint('#16678f'), paint('#214a69'), red];
  aux.forEach((action, i) => {
    const z = -8.937 + i * 0.108;
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.04, 0.016, 24), rubber);
    socket.position.set(-0.692, 2.323, z);
    fixed.add(socket);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.016, 24), keyCaps[i]);
    cap.position.set(-0.692, 2.338, z);
    targets.set(cap, action);
    group.add(cap);
  });
  batchParts(fixed);
  let previous = '';
  function updateInstruments(r: Readings) {
    const angle = r.wipersOn ? Math.sin(r.wiperPhase) * 0.87 : -0.88;
    for (const wiper of wipers) wiper.rotation.z = angle;
    for (const pane of panes) pane.visible = r.raining;
    rain.update(r.raining, r.wipersOn);
    sideRain.update(r.raining, false);
    power.rotation.x = 0.44 - r.throttleNotch * 0.11;
    train.rotation.x = r.emergency ? -0.62 : 0.5 - r.serviceBrake;
    independent.rotation.x = 0.5 - r.independentBrake;
    const key = [
      r.speedKmh.toFixed(1),
      Math.round(r.effort),
      r.throttleNotch,
      r.brakePipeBar.toFixed(2),
      r.serviceBrake,
      r.independentBrake,
      r.emergency,
      r.reverser,
      r.doors,
      Math.round(r.distance / 10),
    ].join();
    if (previous === key) return;
    previous = key;
    screens.forEach((screen) => screen.paint(r));
    const ctx = gauges.ctx;
    ctx.clearRect(0, 0, 768, 340);
    ctx.save();
    ctx.scale(1, 1.15);
    dial(ctx, 128, 122, 51, r.brakePipeBar, 8, 'BP bar');
    dial(ctx, 384, 122, 51, r.emergency ? 100 : r.serviceBrake * 100, 100, 'A9 %');
    dial(ctx, 640, 122, 51, r.independentBrake * 100, 100, 'IND %');
    ctx.restore();
    ctx.fillStyle = '#e9e4d8';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ['BRAKE PIPE', 'TRAIN BRAKE', 'LOCO BRAKE'].forEach((label, i) =>
      ctx.fillText(label, 128 + 256 * i, 302),
    );
    gauges.map.needsUpdate = true;
  }
  return { group, targets, updateInstruments };
}
