import { cameras } from './CameraManager.ts';

const defaults: Record<string, string> = {
  'Power +': 'KeyW',
  'Power −': 'KeyS',
  'Train brake': 'KeyD',
  'Ease train': 'KeyA',
  'Loco brake': 'KeyQ',
  'Ease loco': 'KeyE',
  'Release all': 'KeyF',
  Emergency: 'Space',
  Reverser: 'KeyR',
  Neutral: 'KeyN',
  Horn: 'KeyH',
  Headlights: 'KeyL',
  Wipers: 'Shift+KeyV',
  Tail: 'KeyT',
  'Cab light': 'KeyG',
  Doors: 'KeyX',
  Sand: 'KeyZ',
  Pantograph: 'KeyY',
  Cycle: 'KeyC',
  'Return to train': 'KeyV',
  'New post': 'KeyB',
  Dashboard: 'KeyM',
  Pause: 'Escape',
  ...Object.fromEntries(cameras.map((name, i) => [name, 'Digit' + (i + 1)])),
};
const storage = 'railquest.keys.v1';
export const keys = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(storage) ?? '{}');
  for (const action of Object.keys(keys)) {
    if (typeof saved[action] === 'string') keys[action] = saved[action];
  }
} catch {
  /* Use defaults if storage is unavailable. */
}

export const chord = (e: KeyboardEvent) => (e.shiftKey ? 'Shift+' : '') + e.code;
export const keyLabel = (action: string) => keys[action]!.replace(/Key|Digit/g, '');
export function ControlSettings(parent: HTMLElement) {
  const panel = document.createElement('details');
  panel.className = 'bindings';
  panel.innerHTML =
    '<summary>Keyboard controls</summary><p>Choose a command, then press a key. Duplicate assignments swap.</p>';
  const grid = document.createElement('div');
  panel.append(grid);
  const save = () => {
    try {
      localStorage.setItem(storage, JSON.stringify(keys));
    } catch {
      /* Session only. */
    }
    render();
  };
  function render() {
    grid.replaceChildren();
    for (const action of Object.keys(keys)) {
      const button = document.createElement('button');
      button.className = 'cab-btn';
      button.textContent = action + ' · ' + keyLabel(action);
      button.onclick = () => {
        button.textContent = 'Press key…';
        button.onkeydown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Meta|Control|Alt|Arrow|Tab)/.test(e.code))
            return;
          const other = Object.keys(keys).find((name) => keys[name] === chord(e));
          if (other) keys[other] = keys[action]!;
          keys[action] = chord(e);
          save();
        };
        button.onblur = () => {
          button.onkeydown = null;
          button.textContent = action + ' · ' + keyLabel(action);
        };
      };
      grid.append(button);
    }
  }
  const reset = document.createElement('button');
  reset.className = 'cab-btn';
  reset.textContent = 'Reset bindings';
  reset.onclick = () => {
    Object.assign(keys, defaults);
    save();
  };
  panel.append(reset);
  render();
  parent.append(panel);
}
