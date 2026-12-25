import { appStore } from '../state/appStore.ts';
import { cameras, type CameraMode } from './CameraManager.ts';
import { chord, ControlSettings, keyLabel, keys } from './ControlSettings.ts';
import type { RailwaySimulator3D, SimulatorTelemetry, GraphicsQuality } from './SimulatorScene.ts';

const byId = (id: string) => document.getElementById(id)!;
const icons = ['◉', '◫', '◈', '◩', '◧', '⊞', '✥', '▣'];
function CameraSelector() {
  return `<nav id="camera-list" class="view-strip" aria-label="Camera selection">
    ${cameras.map((name, i) => `<button data-action="${name}" class="cab-btn" id="view-${name}"><b>${icons[i]}</b> ${name}</button>`).join('')}
    <button class="cab-btn" data-action="Cycle" id="ctrl-cam">Cycle</button>
    <button class="cab-btn" data-action="Return to train">Return to train</button>
    <button class="cab-btn" data-action="New post" id="post" hidden>New post</button>
    <span id="flight" hidden>I/K fly · J/U strafe · O/P rise/drop · drag orbit · right drag pan</span>
  </nav>`;
}

export function drivingDesk(electric: boolean) {
  const buttons = [
    ['thr-up', 'Power +'],
    ['thr-dn', 'Power −'],
    ['brk-up', 'Train brake'],
    ['brk-rel', 'Release all'],
    ['ebrake', 'Emergency'],
    ['horn', 'Horn'],
    ['lights', 'Headlights'],
    ['wipers', 'Wipers'],
    ['rev', 'Reverser'],
    ['neutral', 'Neutral'],
    ['tail', 'Tail'],
    ['desk', 'Cab light'],
    ['doors', 'Doors'],
    ['sand', 'Sand'],
    ...(electric ? [['pan', 'Pantograph']] : []),
    ['hide', 'Dashboard'],
  ];
  return `${CameraSelector()}
    <div class="cab-tools">
      <button class="cab-btn" id="rain" aria-pressed="false">Wet glass</button>
      <button class="cab-btn" id="show-desk" aria-expanded="false">Controls</button>
    </div>
    <div class="hud-panel desk">
      <div class="handles">
        ${['Power', 'Train brake', 'Loco brake']
          .map(
            (name, i) => `<label>${name} <output id="read${i}"></output>
          <input type="range" aria-label="${name}" id="lever${i}" min="0" max="${i ? 100 : 8}" value="0"></label>`,
          )
          .join('')}
      </div>
      <div class="switches">
        ${buttons.map(([id, action]) => `<button type="button" class="cab-btn ${id === 'ebrake' ? 'danger' : ''}" id="ctrl-${id}" data-action="${action}">${action}</button>`).join('')}
      </div>
    </div>
    <section class="touch-drive" aria-label="Touch driving controls">
      <div class="touch-readings">
        <strong id="touch-speed"></strong>
        <span id="touch-power"></span>
        <span id="touch-brake"></span>
        <span id="touch-direction"></span>
      </div>
      <div class="touch-actions">
        <button data-action="Power −">Power −</button>
        <button data-action="Power +">Power +</button>
        <button data-action="Train brake">Brake +</button>
        <button data-action="Release all">Release</button>
        <button data-action="Horn" id="touch-horn">Horn</button>
        <button data-action="Wipers" id="touch-wipers">Wipers</button>
        <button id="touch-more" aria-expanded="false">More</button>
        <button data-action="Emergency" id="touch-stop" aria-label="Emergency brake">E-brake</button>
      </div>
    </section>
    <div id="warning" role="status"></div>
    <button class="cab-btn restore" data-action="Dashboard">Show HUD</button>`;
}

export function LocomotiveDashboard(t: SimulatorTelemetry) {
  byId('rain')
    .closest('.sim-root')!
    .classList.toggle('in-cab', t.cameraMode === 'CAB');
  byId('hud-limit').textContent = 'Sim limit ' + t.speedLimit + ' km/h';
  const readouts = [
    t.throttleNotch,
    Math.round(t.serviceBrake * 100),
    Math.round(t.independentBrake * 100),
  ];
  readouts.forEach((value, i) => {
    const lever = byId('lever' + i) as HTMLInputElement;
    if (!lever.matches(':active')) lever.value = String(value);
    byId('read' + i).textContent = i ? value + '%' : 'N' + value + ' · ' + Math.round(t.effort) + ' kN';
  });
  byId('touch-speed').textContent = t.speedKmh.toFixed(1) + ' km/h';
  byId('touch-power').textContent = 'N' + t.throttleNotch + ' · ' + Math.round(t.effort) + ' kN';
  byId('touch-brake').textContent = 'Brake ' + readouts[1] + '%';
  byId('touch-direction').textContent = ['REV', 'NEU', 'FWD'][t.reverser + 1]!;
  byId('touch-stop').textContent = t.emergencyBrake ? 'Reset' : 'E-brake';
  byId('touch-stop').setAttribute('aria-pressed',String(t.emergencyBrake));
  byId('touch-horn').setAttribute('aria-pressed',String(t.horn));
  byId('touch-wipers').setAttribute('aria-pressed',String(t.wipersOn));
  byId('ctrl-ebrake').textContent = t.emergencyBrake ? 'Reset emergency' : 'Emergency';
  byId('ctrl-brk-up').textContent = 'Train ' + readouts[1] + '%';
  const views = byId('views');
  if (views.dataset.mode !== t.cameraMode) {
    views.dataset.mode = t.cameraMode;
    views.textContent = t.cameraMode[0] + t.cameraMode.slice(1).toLowerCase() + ' ▾';
    views.setAttribute('aria-expanded', 'false');
    views.closest('.sim-root')!.classList.remove('choose-view');
  }
  byId('ctrl-cam').textContent = 'Cycle · ' + t.cameraMode;
  byId('post').hidden = t.cameraMode !== 'TRACKSIDE';
  byId('flight').hidden = t.cameraMode !== 'FREE';
  for (const name of cameras) byId('view-' + name).classList.toggle('active', name === t.cameraMode);
  const states = {
    lights: t.headlightsOn,
    wipers: t.wipersOn,
    tail: t.tail,
    desk: t.desk,
    horn: t.horn,
    doors: t.doorsOpen,
    sand: t.sanding,
    pan: t.pantographUp,
    ebrake: t.emergencyBrake,
  };
  for (const [id, on] of Object.entries(states)) {
    const button = byId('ctrl-' + id);
    if (!button) continue;
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', String(on));
  }
  const warning = byId('warning');
  if (Number(warning.dataset.until) > performance.now()) return;
  warning.textContent = t.emergencyBrake
    ? 'Emergency brake applied'
    : t.collisionWarning
      ? 'Train ahead'
      : t.speedKmh > t.speedLimit
        ? 'Above simulated limit'
        : t.doorsOpen
          ? 'Doors open · traction locked'
          : !t.pantographUp
            ? 'Pantograph down'
            : '';
}

function PauseMenu(sim: RailwaySimulator3D, render: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pause-menu';
  const store = appStore.getState();
  dialog.innerHTML = `<h2>Journey paused</h2>
    <div class="actions-row">
      <button class="primary-btn" id="resume">Resume</button>
      <button class="cab-btn" id="restart">Restart journey</button>
      <button class="cab-btn" id="pause-map">Return to map</button>
      <button class="cab-btn" id="menu">Main menu</button>
    </div>
    <h3>Camera</h3>
    ${(
      [
        ['fov', 'Field of view', 35, 85],
        ['distance', 'Chase distance', 25, 430],
        ['height', 'Chase height', 6, 220],
      ] as const
    )
      .map(
        ([key, label, min, max]) =>
          `<label>${label}<input type="range" id="${key}" min="${min}" max="${max}"><output></output></label>`,
      )
      .join('')}
    <h3>Graphics and audio</h3>
    <label>Quality<select id="quality"><option>LOW</option><option>MEDIUM</option><option>HIGH</option></select></label>
    <label>Mute sound<input type="checkbox" id="mute"></label>`;
  document.querySelector('.sim-root')!.append(dialog);
  ControlSettings(dialog);
  const quality = byId('quality') as HTMLSelectElement;
  quality.value = store.graphicsQuality;
  quality.onchange = () => {
    const value = quality.value as GraphicsQuality;
    store.setGraphicsQuality(value);
    sim.setQuality(value);
  };
  const mute = byId('mute') as HTMLInputElement;
  mute.checked = store.audioMuted;
  mute.onchange = () => {
    store.setAudioMuted(mute.checked);
    sim.setMuted(mute.checked);
  };
  const toggle = () => {
    sim.setPaused(!dialog.open);
    if (dialog.open) {
      dialog.close();
      document.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
        el.title = el.dataset.action + ' · ' + keyLabel(el.dataset.action!);
      });
      return;
    }
    for (const key of ['fov', 'distance', 'height'] as const) {
      const slider = byId(key) as HTMLInputElement;
      slider.value = String(sim.cameras[key]);
      slider.oninput = () => {
        sim.cameras[key] = slider.valueAsNumber;
        slider.nextElementSibling!.textContent = slider.value + (key === 'fov' ? '°' : ' m');
      };
      slider.dispatchEvent(new Event('input'));
    }
    dialog.showModal();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    toggle();
  };
  byId('resume').onclick = byId('pause').onclick = toggle;
  byId('restart').onclick = render;
  byId('pause-map').onclick = () => {
    store.setScreen('MAP');
    render();
  };
  byId('btn-sim-exit').onclick = byId('menu').onclick = () => {
    store.setScreen('MENU');
    render();
  };
  return { dialog, toggle };
}

export function bindDesk(sim: RailwaySimulator3D, render: () => void) {
  const pause = PauseMenu(sim, render);
  const views = byId('views');
  const more = byId('touch-more');
  const tools = byId('show-desk');
  const root = views.closest('.sim-root')!;
  const setDesk = (open: boolean) => {
    root.classList.toggle('desk-open',open);
    tools.setAttribute('aria-expanded', String(open));
    tools.textContent = open ? 'Close controls' : 'Controls';
    more.setAttribute('aria-expanded',String(open));
    more.textContent = open ? 'Close' : 'More';
  };
  views.onclick = () => {
    setDesk(false);
    const open = views.closest('.sim-root')!.classList.toggle('choose-view');
    views.setAttribute('aria-expanded', String(open));
  };
  more.onclick = tools.onclick = () => {
    root.classList.remove('choose-view');
    views.setAttribute('aria-expanded','false');
    setDesk(!root.classList.contains('desk-open'));
  };
  byId('rain').setAttribute('aria-pressed', String(sim.raining));
  byId('rain').onclick = () => {
    sim.setRain(!sim.raining);
    byId('rain').setAttribute('aria-pressed', String(sim.raining));
  };
  const { controller, cameras: rig } = sim;
  const { brakes, state } = controller;
  const eventScope = new AbortController();
  const options = { signal: eventScope.signal };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !pause.dialog.open) pause.toggle();
  }, options);
  const actions: Record<string, () => boolean | void> = {
    'Power +': () => controller.power(state.throttleNotch + 1),
    'Power −': () => controller.power(state.throttleNotch - 1),
    'Train brake': () => brakes.set('serviceBrake', state.serviceBrake + 0.25),
    'Ease train': () => brakes.set('serviceBrake', state.serviceBrake - 0.25),
    'Loco brake': () => brakes.set('independentBrake', state.independentBrake + 0.25),
    'Ease loco': () => brakes.set('independentBrake', state.independentBrake - 0.25),
    'Release all': () => {
      brakes.set('serviceBrake', 0);
      brakes.set('independentBrake', 0);
    },
    Emergency: () => brakes.emergency(!state.emergencyBrake),
    Reverser: () => sim.changeDirection(),
    Neutral: () => sim.changeDirection(true),
    Horn: () => sim.startHorn(),
    Headlights: () => sim.toggleHeadlights(),
    Tail: () => sim.toggleTail(),
    Wipers: () => sim.toggleWipers(),
    'Cab light': () => sim.toggleDesk(),
    Doors: () => sim.toggleDoors(),
    Sand: () => {
      state.sanding = !state.sanding;
    },
    Pantograph: () => !!byId('ctrl-pan') && controller.pantograph(),
    Cycle: () => rig.select(cameras[(cameras.indexOf(rig.mode) + 1) % cameras.length]!),
    'Return to train': () => rig.select('CHASE'),
    'New post': () => rig.nextPost(),
    Dashboard: () => {
      setDesk(false);
      root.classList.toggle('minimal');
    },
  };
  function run(action: string) {
    if (action === 'Pause') return pause.toggle();
    if (pause.dialog.open) return;
    if (cameras.includes(action as CameraMode)) {
      views.closest('.sim-root')!.classList.remove('choose-view');
      views.setAttribute('aria-expanded', 'false');
      return rig.select(action as CameraMode);
    }
    const allowed = actions[action]?.() !== false;
    if (action !== 'Horn') sim.feedback(allowed);
    if (!allowed) {
      const warning = byId('warning');
      warning.dataset.until = String(performance.now() + 1800);
      warning.textContent = action.startsWith('Power')
        ? 'Check brakes, doors, direction and power supply'
        : 'Interlock · stop and return power to zero';
    }
  }
  document.querySelectorAll<HTMLElement>('[data-action]').forEach((button) => {
    const action = button.dataset.action!;
    button.title = action + ' · ' + keyLabel(action);
    if (action !== 'Horn') button.onclick = () => run(action);
    else {
      button.onpointerdown = (e) => {
        button.setPointerCapture(e.pointerId);
        run('Horn');
      };
      button.onlostpointercapture = () => sim.stopHorn();
    }
  });
  for (const i of [0, 1, 2]) {
    const lever = byId('lever' + i) as HTMLInputElement;
    lever.oninput = () => {
      if (i === 0) {
        if (!controller.power(lever.valueAsNumber)) lever.value = String(state.throttleNotch);
      } else brakes.set(i === 1 ? 'serviceBrake' : 'independentBrake', lever.valueAsNumber / 100);
    };
    lever.onchange = () => lever.blur();
  }
  const arrows: Record<string, string> = {
    ArrowUp: 'Power +',
    ArrowDown: 'Power −',
    ArrowLeft: 'Ease train',
    ArrowRight: 'Train brake',
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable]'))
        return;
      const action = arrows[e.code] ?? Object.keys(keys).find((k) => keys[k] === chord(e));
      if (pause.dialog.open && action !== 'Pause') return;
      if (!action && rig.move(e.code, true)) {
        e.preventDefault();
        return;
      }
      if (!action) return;
      e.preventDefault();
      if (
        e.repeat &&
        !['Power +', 'Power −', 'Train brake', 'Ease train', 'Loco brake', 'Ease loco'].includes(action)
      )
        return;
      run(action);
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (keys.Horn?.endsWith(e.code)) sim.stopHorn();
      rig.move(e.code, false);
    },
    options,
  );
  window.addEventListener(
    'blur',
    () => {
      sim.stopHorn();
      rig.clearKeys();
    },
    options,
  );
  return () => eventScope.abort();
}
