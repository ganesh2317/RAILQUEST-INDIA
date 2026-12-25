import { batchParts, fittings, runningGear } from './details.ts';
import * as THREE from 'three';
import type { LocomotiveSimSpec } from '@railquest/train-physics';

function makeLocoSideTexture(spec: LocomotiveSimSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Base livery
  ctx.fillStyle = spec.liveryPrimary;
  ctx.fillRect(0, 0, 1024, 256);

  // Lower skirt band
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 218, 1024, 38);

  // Waist stripe
  ctx.fillStyle = spec.liveryAccent;
  ctx.fillRect(0, 146, 1024, 34);
  if (spec.classCode === 'WAP-7') {
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 180, 1024, 10);
  }

  // Ventilation louvers & equipment grilles
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  for (let gx = 210; gx < 800; gx += 64) {
    ctx.fillRect(gx, 48, 44, 72);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 2;
    for (let ly = 56; ly < 116; ly += 8) {
      ctx.beginPath();
      ctx.moveTo(gx + 4, ly);
      ctx.lineTo(gx + 40, ly);
      ctx.stroke();
    }
  }

  // Cab doors & side windows
  for (const dx of [72, 908]) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(dx, 42, 44, 165);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(dx + 8, 54, 28, 42);
  }

  // Indian Railways & Class markings
  ctx.fillStyle = spec.classCode === 'WAP-7' ? '#0f172a' : '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`INDIAN RAILWAYS · ${spec.classCode}`, 512, 171);

  ctx.font = 'bold 18px monospace';
  ctx.fillStyle = '#475569';
  ctx.fillText('SWR · SIM', 150, 134);
  ctx.fillText('SWR · SIM', 874, 134);

  const grime = ctx.createLinearGradient(0, 0, 0, 256);
  grime.addColorStop(0, 'rgba(54,37,21,0.25)');
  grime.addColorStop(0.24, 'transparent');
  grime.addColorStop(0.65, 'transparent');
  grime.addColorStop(1, 'rgba(59,41,24,0.49)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, 1024, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLhbCoachSideTexture(variant: 'AC' | 'SLEEPER'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = variant === 'AC' ? '#991b1b' : '#b91c1c';
  ctx.fillRect(0, 0, 1024, 256);

  // LHB silver/grey window band
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 173, 1024, 83);

  // Top & bottom accent pinstripes
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 22, 1024, 8);
  ctx.fillRect(0, 220, 1024, 10);

  // Tinted recessed windows
  const winCount = 12;
  for (let i = 0; i < winCount; i++) {
    const wx = 88 + i * 72;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(wx, 76, 52, 62);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx, 76, 52, 62);
  }

  // Vestibule end doors
  for (const dx of [18, 970]) {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(dx, 32, 36, 198);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(dx + 8, 66, 20, 48);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.fillStyle = '#253443';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(variant === 'AC' ? 'LHB 3-TIER AC · INDIAN RAILWAYS' : 'LHB SLEEPER · INDIAN RAILWAYS', 512, 202);

  const grime = ctx.createLinearGradient(0, 0, 0, 256);
  grime.addColorStop(0, 'rgba(54,37,21,0.25)');
  grime.addColorStop(0.24, 'transparent');
  grime.addColorStop(0.65, 'transparent');
  grime.addColorStop(1, 'rgba(59,41,24,0.49)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, 1024, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a multi-part, PBR-textured Indian Railways locomotive (WAP-7, WAP-4, or WDP-4D)
 * with tapered aerodynamic cab noses, detailed Co-Co bogies, articulated pantographs,
 * buffers, couplers, and cowcatchers.
 */
export function createLocomotiveMesh(spec: LocomotiveSimSpec): {
  group: THREE.Group;
  headlightBeam: THREE.SpotLight;
  headlightBulbs: THREE.Mesh[];
  exteriorGroup: THREE.Group;
} {
  const group = new THREE.Group();
  const exteriorGroup = new THREE.Group();
  group.add(exteriorGroup);

  const sideTex = makeLocoSideTexture(spec);
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: 0.35,
    metalness: 0.3,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.liveryPrimary,
    roughness: 0.35,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.liveryAccent,
    roughness: 0.35,
    metalness: 0.25,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.65,
    metalness: 0.6,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.22,
    metalness: 0.9,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#254152',
    roughness: 0.08,
    metalness: 0.1,
    envMapIntensity: 1.4,
    transparent: false,
    opacity: 0.88,
  });

  // 1. Tapered Carbody Profile (Extruded along X axis, width 3.06m)
  // Profile in (Z, Y) plane: length 19.6m (-9.8 to +9.8), sloped cab noses!
  const shape = new THREE.Shape();
  shape.moveTo(-9.8, 1.1);
  shape.lineTo(9.8, 1.1);
  shape.lineTo(9.8, 2.35);
  shape.lineTo(9.35, 3.65);
  shape.lineTo(8.5, 3.92);
  shape.lineTo(-8.5, 3.92);
  shape.lineTo(-9.35, 3.65);
  shape.lineTo(-9.8, 2.35);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 3.04,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  // Rotate so profile (X=Z_len, Y=height) aligns with Three.js Z forward/back
  extrudeGeo.rotateY(Math.PI / 2);
  extrudeGeo.translate(-1.52, 0, 0);

  const hull = new THREE.Mesh(extrudeGeo, bodyMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  exteriorGroup.add(hull);

  // Side livery panels
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(18.2, 2.55), sideMat);
    panel.position.set(side * 1.59, 2.45, 0);
    panel.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    exteriorGroup.add(panel);
  }

  // Heavy underframe sill & equipment tanks
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.36, 20.4), darkSteelMat);
  underframe.position.set(0, 1.0, 0);
  underframe.castShadow = true;
  exteriorGroup.add(underframe);

  const transformerTank = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.68, 4.4), darkSteelMat);
  transformerTank.position.set(0, 0.62, 0);
  exteriorGroup.add(transformerTank);

  const tail = new THREE.MeshBasicMaterial({ color: '#ff3420' });
  // Windscreens, sun visors, wipers, buffers, couplers, cowcatcher on both ends
  for (const dir of [-1, 1]) {
    const box = fittings(exteriorGroup);
    box(accentMat, 0, 2.02, dir * 9.86, 3.1, 0.36, 0.04);
    box(darkSteelMat, 0, 1.45, dir * 9.87, 1.1, 0.31, 0.05);
    for (let slat = -10; slat <= 10; slat++) {
      box(chromeMat, slat * 0.13, 0.5, dir * 10.48, 0.032, 0.59, 0.055);
    }
    for (const side of [-1, 1]) {
      box(glassMat, side * 1.61, 2.99, dir * 8.59, 0.045, 0.8, 0.87);
      box(darkSteelMat, side * 1.22, 1.61, dir * 9.91, 0.44, 0.22, 0.08);
      box(dir > 0 ? tail : chromeMat, side * 1.22, 1.61, dir * 9.97, 0.29, 0.13, 0.06);
      box(darkSteelMat, side * 0.42, 0.92, dir * 10.38, 0.07, 0.74, 0.08).rotation.z = side * 0.24;
    }
    // Angled twin windscreens
    for (const wx of [-0.66, 0.66]) {
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.82, 0.06), glassMat);
      ws.position.set(wx, 2.98, dir * 9.71);
      ws.rotation.x = dir * -0.334;
      box(darkSteelMat, wx, 2.98, dir * 9.67, 1.19, 0.94, 0.064).rotation.x = ws.rotation.x;
      for (let bar = -4; bar <= 4; bar++) {
        box(chromeMat, wx + bar * 0.117, 2.98, dir * 9.77, 0.014, 0.89, 0.018).rotation.x = ws.rotation.x;
      }
      box(darkSteelMat, wx, 2.75, dir * 9.89, 0.93, 0.034, 0.04).rotation.z = 0.12;
      exteriorGroup.add(ws);
    }

    // Center pillar
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 0.1), darkSteelMat);
    pillar.position.set(0, 2.98, dir * 9.58);
    pillar.rotation.x = dir * -0.28;
    exteriorGroup.add(pillar);

    // Roof eyebrow / sun visor
    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.08, 0.45), accentMat);
    visor.position.set(0, 3.55, dir * 9.55);
    exteriorGroup.add(visor);

    // Red-and-yellow striped cowcatcher (cattle guard)
    const cattle = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.45, 0.35), accentMat);
    cattle.position.set(0, 0.48, dir * 10.22);
    cattle.rotation.x = dir * 0.25;
    exteriorGroup.add(cattle);

    // Twin UIC buffers
    for (const bx of [-0.95, 0.95]) {
      const bufStem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.55, 10), darkSteelMat);
      bufStem.rotation.x = Math.PI / 2;
      bufStem.position.set(bx, 1.02, dir * 10.35);
      exteriorGroup.add(bufStem);

      const bufPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12), chromeMat);
      bufPlate.rotation.x = Math.PI / 2;
      bufPlate.position.set(bx, 1.02, dir * 10.62);
      exteriorGroup.add(bufPlate);
    }

    // Central CBC Coupler
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.65), darkSteelMat);
    coupler.position.set(0, 0.98, dir * 10.45);
    exteriorGroup.add(coupler);
  }

  // Twin Front Headlights (-Z forward) + Tail marker lights
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#fde047',
    emissiveIntensity: 3.0,
  });
  const headlightBulbs: THREE.Mesh[] = [];
  for (const xOff of [-0.45, 0.45]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 16), chromeMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(xOff, 2.02, -9.91);
    exteriorGroup.add(bezel);

    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.14, 14), bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(xOff, 2.02, -9.94);
    exteriorGroup.add(bulb);
    headlightBulbs.push(bulb);
  }

  const headlightBeam = new THREE.SpotLight('#fef9c3', 110, 220, Math.PI / 6, 0.45, 1.3);
  headlightBeam.position.set(0, 2.1, -9.9);
  headlightBeam.target.position.set(0, 0.4, -75);
  group.add(headlightBeam);
  group.add(headlightBeam.target);

  // Roof Dynamic Brake Housing & Articulated Pantographs
  const roofPod = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 8.2), darkSteelMat);
  roofPod.position.set(0, 4.02, 0);
  exteriorGroup.add(roofPod);

  if (spec.tractionType === 'ELECTRIC_AC') {
    for (const zOff of [-6.0, 6.0]) {
      // Ceramic insulators
      for (const ix of [-0.55, 0.55]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.24, 8), accentMat);
        ins.position.set(ix, 4.04, zOff);
        exteriorGroup.add(ins);
      }
      // Lower & upper pantograph arms reaching ~5.55m contact wire
      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.05, 0.09), chromeMat);
      lowerArm.position.set(0, 4.55, zOff - 0.25);
      lowerArm.rotation.x = 0.52;
      exteriorGroup.add(lowerArm);

      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.08), chromeMat);
      upperArm.position.set(0, 5.15, zOff - 0.25);
      upperArm.rotation.x = -0.52;
      exteriorGroup.add(upperArm);

      const panHead = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.28), chromeMat);
      panHead.position.set(0, 5.54, zOff);
      exteriorGroup.add(panHead);
    }
  }

  // Co-Co Bogies (2 bogies × 3 axles = 12 flanged steel wheels)
  for (const bogieZ of [-5.8, 5.8]) {
    for (const sx of [-1.05, 1.05]) {
      const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 4.4), darkSteelMat);
      sideFrame.position.set(sx, 0.62, bogieZ);
      exteriorGroup.add(sideFrame);
    }
    for (const axleZ of [-1.45, 0, 1.45]) {
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.72, 10), darkSteelMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, 0.54, bogieZ + axleZ);
      exteriorGroup.add(axle);

      for (const railX of [-0.84, 0.84]) {
        const tread = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.14, 20), chromeMat);
        tread.rotation.z = Math.PI / 2;
        tread.position.set(railX, 0.54, bogieZ + axleZ);
        exteriorGroup.add(tread);

        const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.03, 20), chromeMat);
        flange.rotation.z = Math.PI / 2;
        flange.position.set(railX * 0.92, 0.54, bogieZ + axleZ);
        exteriorGroup.add(flange);
      }
    }
  }

  const plate = document.createElement('canvas');
  plate.width = 384;
  plate.height = 96;
  const ink = plate.getContext('2d')!;
  ink.fillStyle = '#172127';
  ink.fillRect(0, 0, 384, 96);
  ink.font = 'bold 58px sans-serif';
  ink.fillStyle = '#f5f0d8';
  ink.fillText(spec.classCode, 16, 68);
  for (const [row, color] of ['#ff8a25', '#ffffff', '#248442'].entries()) {
    ink.fillStyle = color;
    ink.fillRect(259, 15 + row * 22, 107, 22);
  }
  ink.fillStyle = '#112356';
  ink.beginPath();
  ink.arc(313, 48, 10, 0, 2 * Math.PI);
  ink.fill();
  const plateTexture = new THREE.CanvasTexture(plate);
  plateTexture.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(1.09, 0.28),
    new THREE.MeshBasicMaterial({map: plateTexture}));
  badge.rotation.y = Math.PI;
  badge.position.set(0, 1.45, -9.91);
  exteriorGroup.add(badge);
  runningGear(exteriorGroup, chromeMat, darkSteelMat, true);
  batchParts(exteriorGroup, headlightBulbs);
  contactShadow(exteriorGroup, 20);
  return { group, headlightBeam, headlightBulbs, exteriorGroup };
}

/**
 * Builds a detailed PBR Indian Railways LHB passenger coach (~23.5m length).
 */
export function createLhbCoachMesh(variant: 'AC' | 'SLEEPER' = 'AC', detailed = true): THREE.Group {
  const group = new THREE.Group();
  const sideTex = makeLhbCoachSideTexture(variant);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: variant === 'AC' ? '#991b1b' : '#b91c1c',
    roughness: 0.42,
    metalness: 0.25,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: 0.35,
    metalness: 0.25,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.48,
    metalness: 0.4,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.72,
    metalness: 0.5,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.25,
    metalness: 0.85,
  });

  // Rounded-roof extruded coach shell
  const coachShape = new THREE.Shape();
  coachShape.moveTo(-1.58, 1.02);
  coachShape.lineTo(1.58, 1.02);
  coachShape.lineTo(1.58, 3.55);
  coachShape.quadraticCurveTo(1.48, 3.98, 0, 4.02);
  coachShape.quadraticCurveTo(-1.48, 3.98, -1.58, 3.55);
  coachShape.closePath();

  const coachGeo = new THREE.ExtrudeGeometry(coachShape, {
    depth: 23.0,
    bevelEnabled: false,
  });
  coachGeo.translate(0, 0, -11.5);
  const shell = new THREE.Mesh(coachGeo, bodyMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // Side livery & windows
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(22.9, 2.5), sideMat);
    panel.position.set(side * 1.59, 2.3, 0);
    panel.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    group.add(panel);
  }

  // Roof AC pods & ribs
  for (const rz of [-7.5, 7.5]) {
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 2.8), roofMat);
    acPod.position.set(0, 4.08, rz);
    group.add(acPod);
  }

  // Inter-coach rubber vestibule gangways
  for (const gz of [-11.75, 11.75]) {
    const gangway = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, 0.55), darkSteelMat);
    gangway.position.set(0, 2.25, gz);
    group.add(gangway);
  }

  // Underframe & FIAT bogies
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.45, 22.8), darkSteelMat);
  underframe.position.set(0, 0.82, 0);
  group.add(underframe);

  for (const bz of [-7.4, 7.4]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 2.9), darkSteelMat);
    bogie.position.set(0, 0.58, bz);
    group.add(bogie);

    for (const az of [-1.05, 1.05]) {
      for (const rx of [-0.84, 0.84]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 16), chromeMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(rx, 0.46, bz + az);
        group.add(w);
      }
    }
  }

  if (detailed) runningGear(group, chromeMat, darkSteelMat, false);
  batchParts(group);
  contactShadow(group, 23);
  return group;
}

function contactShadow(group: THREE.Group, length: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'blur(8px)';
  ctx.fillRect(19, 10, 90, 236);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, length + 1),
    new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.62, depthWrite: false}));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.11;
  group.add(shadow);
}
