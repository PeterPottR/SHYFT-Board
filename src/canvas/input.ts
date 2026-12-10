"use client";

import { imageUrlFromTransfer } from "@/integrations/remote-image/extract";
import { linkInit } from "@/elements/link/model";
import { parseVideoUrl } from "@/elements/link/parse";
import { getWorkspace } from "@/state/workspace";
import { connect, createElementAt, duplicate, importImageUrl, importImages, lookup, moveCommit, resizeCommit } from "./actions";
import { ConnectorSide } from "@/core/board/records";
import { nearestSide } from "./connectorPath";
import { clamp, containsRect, inflate, intersects, rectFromPoints, union, type Point, type Rect } from "./geometry";
import { resizeFrame, stackContainerAt, stackIndexAt, withDescendants, type Corner } from "./operations";
import type { CanvasRuntime } from "./runtime";
import { snapRect, snapResize } from "./snapping";
import { resetInteraction, selection, useInteraction } from "./stores";

type Mode =
  | { kind: "idle" }
  | { kind: "pan"; last: Point }
  | { kind: "press"; start: Point; id: string | null; alt: boolean }
  | { kind: "drag"; ids: string[]; all: Set<string>; startWorld: Point; startBox: Rect; snap: Rect[] }
  // clickId: a shift-press on a section body that may turn out to be a click (toggle the section) rather than a marquee.
  | { kind: "marquee"; start: Point; additive: boolean; base: readonly string[]; clickId?: string }
  | {
      kind: "resize";
      id: string;
      corner: Corner;
      /** Free containers (sections): any corner, pushes cards along; header = title band height. */
      frame: { header: number } | null;
      start: Rect;
      startWorld: Point;
      aspect: number | null;
      snap: Rect[];
    }
  | { kind: "connect"; fromId: string; fromSide?: ConnectorSide }
  | { kind: "pinch"; mid: Point; dist: number };

const DRAG_THRESHOLD = 3;
const SNAP_PX = 6;

/**
 * All pointer / wheel / drop input for one canvas. Uses native listeners (wheel must be non-passive) and a small
 * state machine. Writes only to the camera and transient stores while moving; commits one command on release.
 */
export class InputController {
  private mode: Mode = { kind: "idle" };
  /** Active touch points (screen-local), for one-finger pan and two-finger pinch. */
  private readonly touches = new Map<number, Point>();
  private space = false;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly rt: CanvasRuntime,
    private readonly el: HTMLElement,
  ) {}

  attach(): () => void {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      this.el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => this.el.removeEventListener(type, fn as EventListener, opts));
    };
    on("pointerdown", (e) => this.down(e));
    on("pointermove", (e) => this.move(e));
    on("pointerup", (e) => this.up(e));
    on("pointercancel", (e) => {
      this.touches.delete(e.pointerId);
      this.cancel(false);
    });
    on("dblclick", (e) => this.dblclick(e));
    on("wheel", (e) => this.wheel(e), { passive: false });
    on("dragover", (e) => e.preventDefault());
    on("drop", (e) => this.drop(e));
    // Safari trackpad pinch.
    let lastScale = 1;
    const gs = (e: Event) => {
      e.preventDefault();
      lastScale = 1;
    };
    const gc = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale: number; clientX: number; clientY: number };
      this.rt.camera.zoomAt(this.local(ge), ge.scale / lastScale);
      lastScale = ge.scale;
    };
    this.el.addEventListener("gesturestart", gs);
    this.el.addEventListener("gesturechange", gc);
    this.cleanup.push(() => {
      this.el.removeEventListener("gesturestart", gs);
      this.el.removeEventListener("gesturechange", gc);
    });
    return () => this.cleanup.splice(0).forEach((f) => f());
  }

  setSpace(down: boolean): void {
    this.space = down;
    this.el.style.cursor = down ? "grab" : "";
  }

  private local(e: { clientX: number; clientY: number }): Point {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private world(e: { clientX: number; clientY: number }): Point {
    return this.rt.camera.screenToWorld(this.local(e));
  }

  private elementIdAt(target: EventTarget | null): string | null {
    return (target instanceof Element && target.closest<HTMLElement>("[data-el-id]")?.dataset.elId) || null;
  }

  // ---------- pointer ----------

  private down(e: PointerEvent): void {
    if (e.button === 2) return;
    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, this.local(e));
      if (this.touches.size === 2) {
        // Second finger: whatever the first one started becomes a pinch (zoom + pan around the midpoint).
        this.cancel(false);
        this.el.setPointerCapture(e.pointerId);
        this.mode = { kind: "pinch", ...this.pinchState() };
        return;
      }
    }
    const target = e.target as Element;
    // Controls inside a card (checklist boxes…) handle their own clicks; the canvas must not capture them.
    if (target.closest("[data-interactive]")) return;
    if (this.rt.readOnly) {
      // View-only: every drag (on a card or not) moves the view.
      this.el.setPointerCapture(e.pointerId);
      this.mode = { kind: "pan", last: this.local(e) };
      useInteraction.setState({ panning: true });
      return;
    }
    const editing = selection.get().editingId;
    if (editing && target.closest(`[data-el-id="${editing}"]`)) return; // let the text field handle it
    if (editing) selection.edit(null);
    this.el.setPointerCapture(e.pointerId);

    if (e.button === 1 || this.space) {
      this.mode = { kind: "pan", last: this.local(e) };
      useInteraction.setState({ panning: true });
      this.el.style.cursor = "grabbing";
      return;
    }

    const resizeHandle = target.closest<HTMLElement>("[data-resize-handle]");
    const resizeId = resizeHandle?.dataset.resizeHandle;
    if (resizeId) {
      const el = getWorkspace().bus.state.elements[resizeId];
      const caps = lookup(el.type)?.capabilities;
      const frame = caps?.childLayout === "free" ? { header: caps.headerHeight ?? 0 } : null;
      this.mode = {
        kind: "resize",
        id: resizeId,
        corner: frame ? ((resizeHandle.dataset.corner as Corner | undefined) ?? "se") : "se",
        frame,
        start: { x: el.x, y: el.y, w: el.w, h: el.h },
        startWorld: this.world(e),
        aspect: caps?.aspectLocked ? el.w / el.h : null,
        // Neighbours to snap the resized edges / size against (not the card itself or anything inside it).
        snap: (() => {
          const own = withDescendants(getWorkspace().bus.state, [resizeId]);
          const state = getWorkspace().bus.state;
          return [...this.rt.index.query(inflate(el, 1200))]
            .filter((id) => !own.has(id) && state.elements[id])
            .map((id) => state.elements[id])
            .slice(0, 200);
        })(),
      };
      return;
    }

    const handle = target.closest<HTMLElement>("[data-conn-handle]");
    if (handle) {
      const fromId = this.elementIdAt(target);
      if (fromId) {
        const side = ConnectorSide.safeParse(handle.dataset.connHandle);
        const fromSide = side.success ? side.data : undefined;
        this.mode = { kind: "connect", fromId, fromSide };
        useInteraction.setState({ connectorDraft: { fromId, fromSide, to: this.world(e), targetId: null } });
        return;
      }
    }

    const connectorId = target.closest<SVGElement>("[data-connector-id]")?.dataset.connectorId;
    if (connectorId) {
      selection.selectConnector(connectorId, e.shiftKey);
      this.mode = { kind: "idle" };
      return;
    }

    const id = this.elementIdAt(target);
    // Shift + drag on a section's body draws a marquee inside it (selects the cards within) instead of moving it.
    if (
      id &&
      e.shiftKey &&
      e.pointerType !== "touch" &&
      !target.closest("[data-title-region]") &&
      lookup(getWorkspace().bus.state.elements[id]?.type ?? "")?.capabilities.childLayout === "free"
    ) {
      this.mode = { kind: "marquee", start: this.local(e), additive: true, base: selection.get().ids, clickId: id };
      return;
    }
    if (id) {
      const sel = selection.get();
      if (e.shiftKey) selection.toggle(id);
      else if (!sel.set.has(id)) selection.select([id]);
      this.mode = { kind: "press", start: this.local(e), id, alt: e.altKey };
      return;
    }

    if (!e.shiftKey) selection.clear();
    if (e.pointerType === "touch") {
      this.mode = { kind: "pan", last: this.local(e) }; // a finger on empty canvas pans; marquee is mouse-only
      return;
    }
    this.mode = { kind: "marquee", start: this.local(e), additive: e.shiftKey, base: selection.get().ids };
  }

  private move(e: PointerEvent): void {
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, this.local(e));
    const m = this.mode;
    switch (m.kind) {
      case "pinch": {
        if (this.touches.size < 2) return;
        const { mid, dist } = this.pinchState();
        this.rt.camera.panBy(mid.x - m.mid.x, mid.y - m.mid.y);
        if (m.dist > 0 && dist > 0) this.rt.camera.zoomAt(mid, dist / m.dist);
        m.mid = mid;
        m.dist = dist;
        return;
      }
      case "pan": {
        const p = this.local(e);
        this.rt.camera.panBy(p.x - m.last.x, p.y - m.last.y);
        m.last = p;
        return;
      }
      case "press": {
        const p = this.local(e);
        if (Math.hypot(p.x - m.start.x, p.y - m.start.y) < DRAG_THRESHOLD) return;
        this.beginDrag(m.alt, this.rt.camera.screenToWorld(m.start));
        this.move(e);
        return;
      }
      case "drag":
        return this.updateDrag(e);
      case "marquee": {
        const p = this.local(e);
        const screen = rectFromPoints(m.start, p);
        if (screen.w < 2 && screen.h < 2) return;
        useInteraction.setState({ marquee: screen });
        const tl = this.rt.camera.screenToWorld({ x: screen.x, y: screen.y });
        const world = { x: tl.x, y: tl.y, w: screen.w / this.rt.camera.value.zoom, h: screen.h / this.rt.camera.value.zoom };
        const state = getWorkspace().bus.state;
        const hits = [...this.rt.index.query(world)].filter((id) => {
          const el = state.elements[id];
          // Frames are only picked when fully enclosed, so a marquee inside a section selects its cards.
          return lookup(el.type)?.capabilities.childLayout === "free" ? containsRect(world, el) : intersects(world, el);
        });
        selection.select(m.additive ? [...new Set([...m.base, ...hits])] : hits);
        return;
      }
      case "resize": {
        const w = this.world(e);
        if (m.frame) {
          let dx = w.x - m.startWorld.x;
          let dy = w.y - m.startWorld.y;
          let guides: ReturnType<typeof snapResize>["guides"] = [];
          // Snapping only knows the right and bottom edges, so it guides the bottom-right corner only.
          if (m.corner === "se" && !e.metaKey && !e.ctrlKey) {
            const s = snapResize(
              { x: m.start.x, y: m.start.y, w: m.start.w + dx, h: m.start.h + dy },
              m.snap,
              SNAP_PX / this.rt.camera.value.zoom,
              null,
            );
            ({ guides } = s);
            dx = s.w - m.start.w;
            dy = s.h - m.start.h;
          }
          const { rect, moves } = resizeFrame(getWorkspace().bus.state, m.id, m.start, m.corner, dx, dy, m.frame.header);
          useInteraction.setState({ resize: { id: m.id, rect, moves }, guides });
          return;
        }
        let nw = Math.max(40, m.start.w + (w.x - m.startWorld.x));
        let nh = Math.max(32, m.start.h + (w.y - m.startWorld.y));
        if (m.aspect) {
          if (nw / nh > m.aspect) nh = nw / m.aspect;
          else nw = nh * m.aspect;
        }
        let guides: ReturnType<typeof snapResize>["guides"] = [];
        if (!e.metaKey && !e.ctrlKey) {
          const s = snapResize(
            { x: m.start.x, y: m.start.y, w: nw, h: nh },
            m.snap,
            SNAP_PX / this.rt.camera.value.zoom,
            m.aspect,
          );
          ({ w: nw, h: nh, guides } = s);
        }
        useInteraction.setState({ resize: { id: m.id, rect: { x: m.start.x, y: m.start.y, w: nw, h: nh } }, guides });
        return;
      }
      case "connect": {
        const target = document.elementFromPoint(e.clientX, e.clientY);
        const over = this.elementIdAt(target);
        const state = getWorkspace().bus.state;
        const ok = over && over !== m.fromId && lookup(state.elements[over]?.type ?? "")?.capabilities.connectable;
        const to = this.world(e);
        // The end lands on the side of the target nearest to where the pointer is, and stays there.
        const toSide = ok ? nearestSide(state.elements[over], to) : undefined;
        useInteraction.setState({
          connectorDraft: { fromId: m.fromId, fromSide: m.fromSide, to, targetId: ok ? over : null, toSide },
        });
        return;
      }
    }
  }

  private beginDrag(alt: boolean, startWorld: Point): void {
    const state = getWorkspace().bus.state;
    let ids = selection.get().ids.filter((id) => state.elements[id] && !state.elements[id].locked);
    // Only top-level members of the selection move themselves; descendants follow their parents.
    const set = new Set(ids);
    ids = ids.filter((id) => {
      let p = state.elements[id].parentId;
      while (p) {
        if (set.has(p)) return false;
        p = state.elements[p]?.parentId ?? null;
      }
      return true;
    });
    if (!ids.length) {
      this.mode = { kind: "idle" };
      return;
    }
    if (alt) ids = duplicate(this.rt, ids, { x: 0, y: 0 });
    const fresh = getWorkspace().bus.state;
    const all = withDescendants(fresh, ids);
    const startBox = union(ids.map((id) => fresh.elements[id]))!;
    const near = this.rt.index.query(inflate(startBox, 1200));
    const snap = [...near]
      .filter((id) => !all.has(id))
      .map((id) => fresh.elements[id])
      .slice(0, 200);
    this.mode = { kind: "drag", ids, all, startWorld, startBox, snap };
    useInteraction.setState({ drag: { ids: all, dx: 0, dy: 0 } });
  }

  private updateDrag(e: PointerEvent): void {
    const m = this.mode;
    if (m.kind !== "drag") return;
    const w = this.world(e);
    let dx = w.x - m.startWorld.x;
    let dy = w.y - m.startWorld.y;
    let guides: ReturnType<typeof snapRect>["guides"] = [];
    if (!e.metaKey && !e.ctrlKey) {
      const r = snapRect(
        { ...m.startBox, x: m.startBox.x + dx, y: m.startBox.y + dy },
        m.snap,
        SNAP_PX / this.rt.camera.value.zoom,
      );
      dx += r.dx;
      dy += r.dy;
      guides = r.guides;
    }

    const state = getWorkspace().bus.state;
    const cards = m.ids.filter((id) => !lookup(state.elements[id].type)?.capabilities.containsChildren);
    let dropTarget = null;
    let shift = new Map<string, number>();
    if (cards.length === m.ids.length) {
      const containerId = stackContainerAt(state, lookup, this.rt.boardId, w, m.all);
      if (containerId) {
        const index = stackIndexAt(state, lookup, containerId, w.y, m.all);
        dropTarget = { containerId, index };
        guides = [];
        const room = cards.reduce((s, id) => s + state.elements[id].h + 10, 0);
        const order = lookup(state.elements[containerId].type)!
          .childOrder(state.elements[containerId])
          .filter((id) => !m.all.has(id));
        shift = new Map(order.slice(index).map((id) => [id, room]));
      }
    }
    useInteraction.setState({ drag: { ids: m.all, dx, dy }, guides, dropTarget, shift });
  }

  private pinchState(): { mid: Point; dist: number } {
    const [a, b] = [...this.touches.values()];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  private up(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const m = this.mode;
    this.mode = { kind: "idle" };
    if (this.el.hasPointerCapture(e.pointerId)) this.el.releasePointerCapture(e.pointerId);
    switch (m.kind) {
      case "pan":
        useInteraction.setState({ panning: false });
        this.el.style.cursor = this.space ? "grab" : "";
        break;
      case "drag": {
        const { drag, dropTarget } = useInteraction.getState();
        resetInteraction();
        if (drag && (drag.dx || drag.dy || dropTarget))
          moveCommit({ ids: m.ids, dx: Math.round(drag.dx), dy: Math.round(drag.dy), dropTarget });
        break;
      }
      case "resize": {
        const r = useInteraction.getState().resize;
        resetInteraction();
        if (r) resizeCommit(r.id, r.rect, undefined, r.moves);
        break;
      }
      case "connect": {
        const d = useInteraction.getState().connectorDraft;
        resetInteraction();
        if (d?.targetId) connect(this.rt, d.fromId, d.targetId, { fromSide: d.fromSide, toSide: d.toSide });
        break;
      }
      case "marquee": {
        const drawn = useInteraction.getState().marquee;
        resetInteraction();
        if (!drawn && m.clickId) selection.toggle(m.clickId);
        break;
      }
      default:
        resetInteraction();
    }
  }

  private cancel(clearTouches = true): void {
    this.mode = { kind: "idle" };
    if (clearTouches) this.touches.clear();
    resetInteraction();
  }

  private dblclick(e: MouseEvent): void {
    if (this.rt.readOnly) return;
    // Pointer capture retargets the dblclick to the viewport, so hit-test the real element under the cursor.
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    let id = this.elementIdAt(hit);
    const state = getWorkspace().bus.state;
    // Containers (columns, sections) edit only from their title bar; double-clicking their body adds a note inside.
    if (id && lookup(state.elements[id].type)?.capabilities.containsChildren && !hit?.closest("[data-title-region]")) id = null;
    if (id) {
      if (lookup(state.elements[id].type)?.capabilities.editableText && !state.elements[id].locked) selection.edit(id);
      return;
    }
    createElementAt(this.rt, "note", this.world(e));
  }

  // ---------- wheel / trackpad ----------

  private wheel(e: WheelEvent): void {
    if (e.target instanceof HTMLTextAreaElement && e.target.scrollHeight > e.target.clientHeight) return;
    e.preventDefault();
    const p = this.local(e);
    const lineScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * lineScale;
    const dy = e.deltaY * lineScale;
    // Pinch (ctrlKey on trackpads) or a classic mouse wheel → zoom around the cursor; two-finger scroll → pan.
    const mouseWheel = e.deltaMode !== 0 || (dx === 0 && Math.abs(dy) >= 40 && Number.isInteger(dy));
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      const factor = Math.exp(-clamp(dy, -60, 60) * (e.ctrlKey ? 0.012 : 0.0025));
      this.rt.camera.zoomAt(p, factor);
    } else {
      this.rt.camera.panBy(-dx, -dy);
    }
  }

  // ---------- files ----------

  private drop(e: DragEvent): void {
    e.preventDefault();
    if (this.rt.readOnly) return;
    const dt = e.dataTransfer;
    const files = [...(dt?.files ?? [])];
    if (files.length) return void importImages(this.rt, files, this.world(e));
    if (!dt) return;
    const link = (
      dt
        .getData("text/uri-list")
        .split(/\r?\n/)
        .find((l) => l && !l.startsWith("#")) || dt.getData("text/plain")
    ).trim();
    const isUrl = /^https?:\/\/\S+$/i.test(link);
    // Dragged from another tab (Pinterest, Google Images…): only the image URL comes along. Video links are never images.
    // shortcut: a bare uri-list with no HTML still counts as an image (extension-less CDN images); a web link dragged that way fails import.
    const url = isUrl && parseVideoUrl(link).kind !== "web" ? null : imageUrlFromTransfer(dt);
    if (url) return void importImageUrl(this.rt, url, this.world(e));
    if (isUrl) {
      createElementAt(this.rt, "link", this.world(e), linkInit(link));
      selection.clear();
    }
  }
}
