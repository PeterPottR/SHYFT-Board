"use client";

import { useEffect } from "react";
import { elementRegistry } from "@/elements/registry";
import { getWorkspace } from "@/state/workspace";
import { imageUrlFromTransfer } from "@/integrations/remote-image/extract";
import { linkInit } from "@/elements/link/model";
import { isTypingTarget } from "@/views/chrome/useGlobalShortcuts";
import {
  bringToFront,
  createElementAt,
  deleteConnectors,
  deleteElements,
  duplicate,
  importImageUrl,
  importImages,
  sendToBack,
  moveCommit,
  pasteSerialized,
  serializeSelection,
  toggleLock,
} from "./actions";
import { MIN_ZOOM } from "./camera";
import { union, type Point } from "./geometry";
import { fitCamera, initialCamera } from "./initialView";
import type { InputController } from "./input";
import type { CanvasRuntime } from "./runtime";
import { selection } from "./stores";

export function viewCenter(rt: CanvasRuntime) {
  const { w, h } = rt.camera.viewportSize;
  return rt.camera.screenToWorld({ x: w / 2, y: h / 2 });
}

export function zoomToFit(rt: CanvasRuntime, ids?: readonly string[]) {
  const state = getWorkspace().bus.state;
  const list = ids?.length
    ? ids.map((id) => state.elements[id]).filter(Boolean)
    : [...rt.index.ids()].map((id) => state.elements[id]);
  const box = union(list);
  if (box) void rt.camera.flyTo(fitCamera(rt.camera.viewportSize, box, MIN_ZOOM, ids?.length ? 2 : 1));
}

/** Readable opening camera for a board without a saved camera (see `initialCamera`). */
export function openingCamera(rt: CanvasRuntime) {
  const state = getWorkspace().bus.state;
  const els = [...rt.index.ids()].map((id) => state.elements[id]).filter(Boolean);
  const top = els.filter((e) => !e.parentId);
  return initialCamera(
    rt.camera.viewportSize,
    els,
    top.filter((e) => e.type === "section"),
    top.filter((e) => e.type === "heading"),
  );
}

/** Window events other chrome listens for (cross-track contract). */
export const openShortcuts = () => window.dispatchEvent(new Event("shyft:open-shortcuts"));

export function openImagePicker(rt: CanvasRuntime, at?: Point) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.onchange = () => void importImages(rt, [...(input.files ?? [])], at ?? viewCenter(rt));
  input.click();
}

/** Canvas keyboard map. Single keys create elements; ⌘ shortcuts edit the selection. */
export function useCanvasKeyboard(rt: CanvasRuntime | null, input: InputController | null) {
  useEffect(() => {
    if (!rt || !input) return;
    const lastPointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const sel = selection.get();
      // A card is entering edit mode but its text field has not focused yet: never treat typing as shortcuts.
      // Escape still leaves edit mode, so a card whose editor never mounted cannot trap the keyboard.
      if (sel.editingId) {
        if (e.key === "Escape") selection.edit(null);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (e.key === "?" && !mod) {
        e.preventDefault();
        return openShortcuts();
      }
      // View-only: just space-pan and the zoom shortcuts.
      if (rt.readOnly && !(e.key === " " || (e.shiftKey && /^Digit[12]$/.test(e.code)) || (mod && key === "0"))) return;

      if (e.key === " " && !e.repeat) {
        e.preventDefault();
        input.setSpace(true);
        return;
      }
      if (e.key === "Escape") return selection.clear();
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        if (sel.connectorIds.size) deleteConnectors([...sel.connectorIds]);
        else deleteElements(sel.ids.filter((id) => !getWorkspace().bus.state.elements[id]?.locked));
        return;
      }
      if (e.key === "Enter" && sel.ids.length === 1) {
        const el = getWorkspace().bus.state.elements[sel.ids[0]];
        if (el && !el.locked && elementRegistry.find(el.type)?.handler.capabilities.editableText) {
          e.preventDefault();
          selection.edit(el.id);
        }
        return;
      }
      if (e.key.startsWith("Arrow") && sel.ids.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        moveCommit({ ids: sel.ids, dx, dy, dropTarget: null }, "Nudge");
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        return selection.select([...rt.index.ids()]);
      }
      if (mod && key === "d") {
        e.preventDefault();
        if (sel.ids.length) duplicate(rt, sel.ids);
        return;
      }
      if (mod && key === "l") {
        e.preventDefault();
        if (sel.ids.length) toggleLock(sel.ids);
        return;
      }
      if (mod && key === "]") return sel.ids.length ? bringToFront(rt, sel.ids) : undefined;
      if (mod && key === "[") return sel.ids.length ? sendToBack(rt, sel.ids) : undefined;
      if (mod && key === "0") {
        e.preventDefault();
        const c = viewCenter(rt);
        const { w, h } = rt.camera.viewportSize;
        return void rt.camera.flyTo({ zoom: 1, x: w / 2 - c.x, y: h / 2 - c.y }, 250);
      }
      if (e.shiftKey && e.code === "Digit1") return zoomToFit(rt);
      if (e.shiftKey && e.code === "Digit2") return zoomToFit(rt, sel.ids);
      if (mod || e.altKey || e.shiftKey) return;

      const type = elementRegistry.list().find((t) => t.view.shortcut === key);
      if (type) {
        e.preventDefault();
        if (type.handler.type === "image") return openImagePicker(rt);
        const r = document.querySelector("[data-canvas-viewport]")?.getBoundingClientRect();
        const inside =
          r && lastPointer.x >= r.left && lastPointer.x <= r.right && lastPointer.y >= r.top && lastPointer.y <= r.bottom;
        const at = inside ? rt.camera.screenToWorld({ x: lastPointer.x - r.left, y: lastPointer.y - r.top }) : viewCenter(rt);
        createElementAt(rt, type.handler.type, at, { avoidOverlap: true });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") input.setSpace(false);
    };

    // Clipboard: native events give synchronous access to files and text.
    const onCopy = (e: ClipboardEvent, cut = false) => {
      if (rt.readOnly || isTypingTarget(e.target)) return;
      const ids = selection.get().ids;
      const text = serializeSelection(ids);
      if (!text) return;
      e.preventDefault();
      e.clipboardData?.setData("text/plain", text);
      if (cut) deleteElements(ids);
    };
    const onCut = (e: ClipboardEvent) => onCopy(e, true);
    const onPaste = (e: ClipboardEvent) => {
      if (rt.readOnly || isTypingTarget(e.target)) return;
      const data = e.clipboardData;
      if (!data) return;
      e.preventDefault();
      const at = viewCenter(rt);
      const files = [...data.files];
      if (files.length) return void importImages(rt, files, at);
      const text = data.getData("text/plain");
      if (!text) return;
      if (pasteSerialized(rt, text, at)) return;
      // A lone pasted image link becomes an image; copied text that merely contains images stays text.
      const lone = /^https?:\/\/\S+$/.test(text.trim());
      const imageUrl = lone ? imageUrlFromTransfer(data) : null;
      if (imageUrl) return void importImageUrl(rt, imageUrl, at);
      if (lone) createElementAt(rt, "link", at, { ...linkInit(text), avoidOverlap: true });
      else createElementAt(rt, "note", at, { content: { text } });
      selection.clear();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCut);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCut);
      window.removeEventListener("paste", onPaste);
    };
  }, [rt, input]);
}
