import { clamp, type Point, type Rect } from "./geometry";

export interface CameraState {
  /** Screen-space offset of world origin. */
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export interface FlyOptions {
  durationMs?: number;
  padding?: number;
  maxZoom?: number;
}

type Listener = (state: CameraState) => void;

/** easeInOutCubic: no linear jumps, soft start and landing. */
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * The canvas camera. Lives outside React: input mutates it, and it writes one CSS transform per animation
 * frame to the world element. React subscribes only to coarse derived values (zoom bucket, viewport for culling).
 */
export class Camera {
  private state: CameraState = { x: 0, y: 0, zoom: 1 };
  private viewport = { w: 1, h: 1 };
  private world: HTMLElement | null = null;
  private surface: HTMLElement | null = null;
  private frame = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private anim: { from: CameraState; to: CameraState; start: number; duration: number } | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  get value(): CameraState {
    return this.state;
  }

  get viewportSize() {
    return this.viewport;
  }

  /** Binds the DOM: `world` receives the transform, `surface` gets grid CSS variables. */
  attach(world: HTMLElement | null, surface: HTMLElement | null): void {
    this.world = world;
    this.surface = surface;
    this.write();
  }

  setViewport(w: number, h: number): void {
    this.viewport = { w: Math.max(1, w), h: Math.max(1, h) };
    this.notify();
  }

  screenToWorld(p: Point): Point {
    return { x: (p.x - this.state.x) / this.state.zoom, y: (p.y - this.state.y) / this.state.zoom };
  }

  worldToScreen(p: Point): Point {
    return { x: p.x * this.state.zoom + this.state.x, y: p.y * this.state.zoom + this.state.y };
  }

  /** The world-space rect currently visible. */
  visibleWorldRect(): Rect {
    const tl = this.screenToWorld({ x: 0, y: 0 });
    return { x: tl.x, y: tl.y, w: this.viewport.w / this.state.zoom, h: this.viewport.h / this.state.zoom };
  }

  set(next: CameraState): void {
    this.anim = null;
    this.apply(next);
  }

  panBy(dx: number, dy: number): void {
    this.anim = null;
    this.apply({ ...this.state, x: this.state.x + dx, y: this.state.y + dy });
  }

  /** Zooms keeping the world point under `screenPoint` fixed (wheel / pinch). */
  zoomAt(screenPoint: Point, factor: number): void {
    this.anim = null;
    const zoom = clamp(this.state.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const k = zoom / this.state.zoom;
    this.apply({
      zoom,
      x: screenPoint.x - (screenPoint.x - this.state.x) * k,
      y: screenPoint.y - (screenPoint.y - this.state.y) * k,
    });
  }

  /** Camera that frames `rect` within the viewport. */
  fitRect(rect: Rect, { padding = 80, maxZoom = 1.5 }: FlyOptions = {}): CameraState {
    const zoom = clamp(
      Math.min((this.viewport.w - padding * 2) / Math.max(rect.w, 1), (this.viewport.h - padding * 2) / Math.max(rect.h, 1)),
      MIN_ZOOM,
      maxZoom,
    );
    return { zoom, x: this.viewport.w / 2 - (rect.x + rect.w / 2) * zoom, y: this.viewport.h / 2 - (rect.y + rect.h / 2) * zoom };
  }

  /** Eased camera flight (zoom to fit / selection / section, nested-board transitions). */
  flyTo(target: CameraState, durationMs = 420): Promise<void> {
    if (durationMs <= 0) {
      this.set(target);
      return Promise.resolve();
    }
    this.anim = { from: { ...this.state }, to: target, start: this.now(), duration: durationMs };
    this.schedule();
    return new Promise((resolve) => {
      const check = () => (this.anim ? requestAnimationFrame(check) : resolve());
      requestAnimationFrame(check);
    });
  }

  flyToRect(rect: Rect, opts: FlyOptions = {}): Promise<void> {
    return this.flyTo(this.fitRect(rect, opts), opts.durationMs);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private apply(next: CameraState): void {
    this.state = next;
    this.schedule();
    this.notify();
  }

  private schedule(): void {
    if (this.frame || typeof requestAnimationFrame === "undefined") return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.anim) this.step();
      this.write();
    });
  }

  private step(): void {
    const a = this.anim;
    if (!a) return;
    const t = clamp((this.now() - a.start) / a.duration, 0, 1);
    const e = ease(t);
    // Interpolate zoom geometrically, so flights between far zoom levels feel even.
    const zoom = a.from.zoom * Math.pow(a.to.zoom / a.from.zoom, e);
    const s = (zoom - a.from.zoom) / (a.to.zoom - a.from.zoom || 1);
    const k = a.to.zoom === a.from.zoom ? e : s;
    this.state = { zoom, x: a.from.x + (a.to.x - a.from.x) * k, y: a.from.y + (a.to.y - a.from.y) * k };
    if (t >= 1) {
      this.state = a.to;
      this.anim = null;
    } else {
      this.schedule();
    }
    this.notify();
  }

  private write(): void {
    const { x, y, zoom } = this.state;
    const world = this.world;
    if (world) {
      world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${zoom})`;
      // will-change only while moving: a permanent hint keeps Chromium's low-zoom raster, so idle text goes soft.
      world.style.willChange = "transform";
      clearTimeout(this.idle);
      this.idle = setTimeout(() => {
        if (this.world === world) world.style.willChange = "auto";
      }, 150);
    }
    if (this.surface) {
      const grid = 24 * zoom * Math.pow(2, -Math.floor(Math.log2(zoom)));
      this.surface.style.setProperty("--grid-size", `${grid}px`);
      this.surface.style.setProperty("--grid-x", `${x}px`);
      this.surface.style.setProperty("--grid-y", `${y}px`);
      this.surface.style.setProperty("--inv-zoom", String(1 / zoom));
    }
  }

  private notify(): void {
    for (const l of this.listeners) l(this.state);
  }
}
