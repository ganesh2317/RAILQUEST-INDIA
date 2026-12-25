import { canChangeReverser, type TrainControls } from '@railquest/train-physics';

export class BrakeController {
  constructor(private state: TrainControls) {}

  set(kind: 'serviceBrake' | 'independentBrake', ratio: number) {
    this.state[kind] = Math.max(0, Math.min(1, Math.round(ratio * 100) / 100));
    if (this.state[kind]) this.state.throttleNotch = 0;
  }

  emergency(active: boolean) {
    this.state.emergencyBrake = active;
    if (active) this.state.throttleNotch = 0;
  }
}

export class ReverserController {
  constructor(private state: TrainControls) {}

  change(speed: number, neutral = false) {
    if (!canChangeReverser(speed) || this.state.throttleNotch) return false;
    if (neutral || this.state.reverser === 1) this.state.reverser = 0;
    else this.state.reverser = this.state.reverser === 0 ? -1 : 1;
    return true;
  }
}

export class TrainController {
  readonly state = {
    throttleNotch: 0,
    reverser: 1 as TrainControls['reverser'],
    serviceBrake: 0,
    independentBrake: 0,
    emergencyBrake: false,
    sanding: false,
    doorsOpen: false,
    pantographUp: true,
  };
  readonly brakes = new BrakeController(this.state);
  readonly direction = new ReverserController(this.state);

  power(notch: number) {
    const c = this.state;
    if (
      c.emergencyBrake ||
      c.serviceBrake ||
      c.independentBrake ||
      c.doorsOpen ||
      !c.reverser ||
      !c.pantographUp
    )
      return false;
    c.throttleNotch = Math.max(0, Math.min(8, Math.round(notch)));
    return true;
  }

  doors(speed: number) {
    if (speed !== 0 || this.state.throttleNotch) return false;
    this.state.doorsOpen = !this.state.doorsOpen;
    return true;
  }

  pantograph() {
    if (this.state.throttleNotch) return false;
    this.state.pantographUp = !this.state.pantographUp;
    return true;
  }
}
