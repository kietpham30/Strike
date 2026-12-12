export interface InputFrame {
  forward: number;
  strafe: number;
  wishJump: boolean;
  crouch: boolean;
  walk: boolean;
  firing: boolean;
  ads: boolean;
  reload: boolean;
  inspect: boolean;
  use: boolean;
  scoreboard: boolean;
  buy: boolean;
  pause: boolean;
  slot: number | null;
  wheel: number;
  mouseDX: number;
  mouseDY: number;
  locked: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private mouseDown = false;
  private mouseRight = false;
  private pressed = new Set<string>();
  private wheelDelta = 0;
  private lastWheel = 0;
  locked = false;
  private canvas: HTMLCanvasElement;
  private enabled = true;
  private listeners: (() => void)[] = [];

  onLockChange?: (locked: boolean) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const on = <K extends keyof DocumentEventMap>(el: Document | Window | HTMLElement, ev: K, fn: (e: DocumentEventMap[K]) => void) => {
      el.addEventListener(ev as string, fn as EventListener);
      this.listeners.push(() => el.removeEventListener(ev as string, fn as EventListener));
    };

    on(window, 'keydown', (e) => {
      if (!this.enabled) return;
      if (['Tab', 'Space', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.mouseRight = false;
    });
    on(document, 'mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    on(canvas, 'mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.mouseRight = true;
    });
    on(window, 'mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.mouseRight = false;
    });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(window, 'wheel', (e) => {
      if (!this.locked) return;
      const now = performance.now();
      if (now - this.lastWheel < 40) return;
      this.lastWheel = now;
      this.wheelDelta += e.deltaY > 0 ? 1 : -1;
    });
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.mouseDown = false;
      this.mouseRight = false;
      this.onLockChange?.(this.locked);
    });
  }

  lock(): void {
    if (!this.locked) {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  unlock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v) {
      this.keys.clear();
      this.mouseDown = false;
      this.mouseRight = false;
      this.pressed.clear();
    }
  }

  sample(): InputFrame {
    const k = this.keys;
    const firing = this.mouseDown;
    const ads = this.mouseRight;
    const frame: InputFrame = {
      forward: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      strafe: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      wishJump: this.pressed.has('Space'),
      crouch: k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC'),
      walk: k.has('ShiftLeft') || k.has('ShiftRight'),
      firing,
      ads,
      reload: this.pressed.has('KeyR'),
      inspect: this.pressed.has('KeyF'),
      use: k.has('KeyE'),
      scoreboard: k.has('Tab'),
      buy: this.pressed.has('KeyB'),
      pause: this.pressed.has('Escape'),
      slot: k.has('Digit1') || this.pressed.has('Digit1') ? 1 : k.has('Digit2') || this.pressed.has('Digit2') ? 2 : k.has('Digit3') || this.pressed.has('Digit3') ? 3 : k.has('Digit4') || this.pressed.has('Digit4') ? 4 : k.has('Digit5') || this.pressed.has('Digit5') ? 5 : null,
      wheel: this.wheelDelta,
      mouseDX: this.mouseDX,
      mouseDY: this.mouseDY,
      locked: this.locked,
    };
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
    this.pressed.clear();
    return frame;
  }

  dispose(): void {
    this.listeners.forEach((fn) => fn());
    this.listeners = [];
  }
}
