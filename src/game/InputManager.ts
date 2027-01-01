import { ControlInputs } from './FlightPhysics';

export interface EdgeActions {
  toggleGear: boolean;
  cycleCamera: boolean;
  togglePause: boolean;
  toggleEngine: boolean;
  toggleFlaps: boolean;
  toggleMute: boolean;
  toggleAutopilot: boolean;
  toggleFlightMode: boolean;
  toggleWingman: boolean;
}

export class InputManager {
  private held = new Set<string>();
  private queuedActions: (keyof EdgeActions)[] = [];

  // Mobile / Virtual touch states
  private touchPitch = 0;
  private touchRoll = 0;
  private touchYaw = 0;
  private touchThrottle: number | null = null;
  private touchBrakes = false;
  private invertPitch = false;
  private sensitivity = 1.0;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public setOptions(invertPitch: boolean, sensitivity: number): void {
    this.invertPitch = invertPitch;
    this.sensitivity = sensitivity;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;

    // Prevent scrolling on game keys
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyG') this.queuedActions.push('toggleGear');
      if (code === 'KeyC') this.queuedActions.push('cycleCamera');
      if (code === 'Space' || code === 'Escape') this.queuedActions.push('togglePause');
      if (code === 'KeyI') this.queuedActions.push('toggleEngine');
      if (code === 'KeyF') this.queuedActions.push('toggleFlaps');
      if (code === 'KeyM') this.queuedActions.push('toggleMute');
      if (code === 'KeyP') this.queuedActions.push('toggleAutopilot');
      if (code === 'KeyV') this.queuedActions.push('toggleFlightMode');
      if (code === 'KeyN') this.queuedActions.push('toggleWingman');
    }

    this.held.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private onBlur = (): void => {
    this.held.clear();
    this.touchPitch = 0;
    this.touchRoll = 0;
    this.touchYaw = 0;
  };

  public setTouchStick(roll: number, pitch: number): void {
    this.touchRoll = roll;
    this.touchPitch = pitch;
  }

  public setTouchYaw(yaw: number): void {
    this.touchYaw = yaw;
  }

  public setTouchThrottle(val: number | null): void {
    this.touchThrottle = val;
  }

  public setTouchBrakes(active: boolean): void {
    this.touchBrakes = active;
  }

  public triggerAction(action: keyof EdgeActions): void {
    this.queuedActions.push(action);
  }

  public consumeActions(): EdgeActions {
    const actions: EdgeActions = {
      toggleGear: false,
      cycleCamera: false,
      togglePause: false,
      toggleEngine: false,
      toggleFlaps: false,
      toggleMute: false,
      toggleAutopilot: false,
      toggleFlightMode: false,
      toggleWingman: false,
    };
    while (this.queuedActions.length > 0) {
      const a = this.queuedActions.shift()!;
      actions[a] = true;
    }
    return actions;
  }

  public sampleControls(): ControlInputs {
    let pitch = 0;
    // Standard flight sim: W noses down (push forward), S pitches up (pull back)
    if (this.held.has('KeyS') || this.held.has('ArrowDown')) pitch += 1;
    if (this.held.has('KeyW') || this.held.has('ArrowUp')) pitch -= 1;
    pitch += this.touchPitch;
    if (this.invertPitch) pitch = -pitch;

    let roll = 0;
    if (this.held.has('KeyD') || this.held.has('ArrowRight')) roll += 1;
    if (this.held.has('KeyA') || this.held.has('ArrowLeft')) roll -= 1;
    roll += this.touchRoll;

    let yaw = 0;
    if (this.held.has('KeyE')) yaw += 1;
    if (this.held.has('KeyQ')) yaw -= 1;
    yaw += this.touchYaw;

    let throttleDelta = 0;
    if (this.held.has('ShiftLeft') || this.held.has('ShiftRight')) throttleDelta += 1;
    if (this.held.has('ControlLeft') || this.held.has('ControlRight')) throttleDelta -= 1;

    const brakes = this.held.has('KeyB') || this.touchBrakes;

    return {
      pitch: Math.max(-1, Math.min(1, pitch * this.sensitivity)),
      roll: Math.max(-1, Math.min(1, roll * this.sensitivity)),
      yaw: Math.max(-1, Math.min(1, yaw * this.sensitivity)),
      throttleDelta,
      throttleDirect: throttleDelta !== 0 ? null : this.touchThrottle,
      brakes,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
