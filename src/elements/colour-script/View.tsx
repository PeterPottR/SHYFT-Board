"use client";

import { useState } from "react";
import { elementCommands } from "@/core/commands";
import { useCanvas } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import { getWorkspace } from "@/state/workspace";
import type { ImageContent } from "../image/model";
import type { ElementRenderProps } from "../registry";
import { readImagePalette } from "../swatch/extract";
import type { ColourScriptContent } from "./model";
import { bandHeights, imagesInOrder, moveTile, newTileId, tileWidths, type Tile } from "./strip";

const cmd = elementCommands(() => undefined);
const btn =
  "rounded px-2 py-1 text-[12px] text-fg-muted transition-colors hover:bg-bg-elev-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40";

/** Scene-by-scene palette strip: each tile stacks its first three colours 60/30/10. */
export function ColourScriptView({ element, lod, editing }: ElementRenderProps) {
  const { readOnly } = useCanvas();
  const c = element.content as ColourScriptContent;
  const id = element.id;
  const canEdit = !readOnly && !element.locked;
  const images = useSelection((s) => s.ids.filter((x) => getWorkspace().bus.state.elements[x]?.type === "image").length);
  const [busy, setBusy] = useState(false);
  const widths = tileWidths(c.tiles.length);

  const setTiles = (tiles: readonly Tile[], label: string, mergeKey?: string) =>
    getWorkspace().bus.dispatch(cmd.updateContent({ id, content: { tiles } }), { label, mergeKey });

  if (lod === "low") {
    return (
      <div className="flex h-full gap-1 overflow-hidden p-2">
        {c.tiles.map((t, i) => (
          <div key={t.id} className="h-full rounded-sm" style={{ width: `${widths[i]}%`, background: t.colors[0] }} />
        ))}
      </div>
    );
  }

  const fromSelection = async () => {
    const { bus } = getWorkspace();
    const ids = imagesInOrder(
      selection
        .get()
        .ids.map((x) => bus.state.elements[x])
        .filter(Boolean),
    );
    if (!ids.length) return;
    setBusy(true);
    try {
      const palettes = await Promise.all(ids.map((x) => readImagePalette(x).catch(() => [] as string[])));
      const added = ids
        .map((x, i) => ({
          id: newTileId(),
          label: (bus.state.elements[x]?.content as ImageContent | undefined)?.name.replace(/\.[^.]+$/, "") ?? "",
          colors: palettes[i],
        }))
        .filter((t) => t.colors.length);
      const now = bus.state.elements[id]?.content as ColourScriptContent | undefined;
      if (now && added.length) setTiles([...now.tiles, ...added], `Colour script from ${added.length} images`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden px-3 pb-2.5 pt-2 text-fg">
      <div className="flex h-7 shrink-0 items-center gap-2">
        {editing && canEdit ? (
          <input
            data-interactive
            aria-label="Colour script title"
            className="min-w-0 flex-1 rounded border border-border bg-bg px-1.5 py-0.5 text-[13px] font-semibold outline-none focus:border-accent"
            value={c.title}
            onChange={(e) =>
              getWorkspace().bus.dispatch(cmd.updateContent({ id, content: { title: e.target.value } }), {
                label: "Rename colour script",
                mergeKey: `cs:${id}:title`,
              })
            }
          />
        ) : (
          <span className="label-caps min-w-0 flex-1 truncate text-fg-muted">{c.title}</span>
        )}
        {canEdit && (
          <>
            <button
              type="button"
              data-interactive
              className={btn}
              disabled={busy || images === 0}
              onClick={fromSelection}
              title="Turn each selected image (left to right) into a tile"
            >
              {busy ? "Reading…" : "From selected images"}
            </button>
            <button
              type="button"
              data-interactive
              className={btn}
              onClick={() =>
                setTiles(
                  [...c.tiles, { id: newTileId(), label: "", colors: ["#3a3f4b", "#c9a66b", "#a6051a"] }],
                  "Add colour script tile",
                )
              }
            >
              + Tile
            </button>
          </>
        )}
      </div>

      {c.tiles.length === 0 ? (
        <p className="grid flex-1 place-items-center rounded border border-dashed border-border text-center text-[12px] text-fg-faint">
          Select images on the board, then “From selected images” (or add a tile).
        </p>
      ) : (
        <ol className="flex min-h-0 flex-1 gap-1.5" aria-label="Colour script tiles">
          {c.tiles.map((t, i) => (
            <li key={t.id} className="flex min-w-0 flex-col" style={{ width: `${widths[i]}%` }} data-testid="colour-tile">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[4px]">
                {bandHeights(t.colors.length).map((h, k) => (
                  <label
                    key={k}
                    data-interactive={canEdit || undefined}
                    className={`block min-h-0 ${canEdit ? "cursor-pointer" : ""}`}
                    style={{ height: `${h}%`, background: t.colors[k] }}
                    title={t.colors[k].toUpperCase()}
                  >
                    {canEdit && (
                      <input
                        type="color"
                        className="sr-only"
                        aria-label={`Tile ${i + 1} colour ${k + 1}`}
                        value={t.colors[k].toLowerCase()}
                        onClick={() => getWorkspace().bus.history.seal()}
                        onChange={(e) =>
                          setTiles(
                            c.tiles.map((x) =>
                              x.id === t.id ? { ...x, colors: x.colors.map((col, j) => (j === k ? e.target.value : col)) } : x,
                            ),
                            "Change tile colour",
                            `cs:${id}:${t.id}:${k}`,
                          )
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
              {editing && canEdit ? (
                <div className="mt-1 flex items-center gap-0.5">
                  <input
                    data-interactive
                    aria-label={`Tile ${i + 1} label`}
                    className="min-w-0 flex-1 rounded border border-border bg-bg px-1 py-0.5 text-[11px] outline-none focus:border-accent"
                    placeholder={`Scene ${i + 1}`}
                    value={t.label}
                    onChange={(e) =>
                      setTiles(
                        c.tiles.map((x) => (x.id === t.id ? { ...x, label: e.target.value } : x)),
                        "Rename tile",
                        `cs:${id}:${t.id}:label`,
                      )
                    }
                  />
                  <TileBtn
                    label={`Move tile ${i + 1} left`}
                    disabled={i === 0}
                    onClick={() => setTiles(moveTile(c.tiles, i, -1), "Reorder tiles")}
                  >
                    ‹
                  </TileBtn>
                  <TileBtn
                    label={`Move tile ${i + 1} right`}
                    disabled={i === c.tiles.length - 1}
                    onClick={() => setTiles(moveTile(c.tiles, i, 1), "Reorder tiles")}
                  >
                    ›
                  </TileBtn>
                  <TileBtn
                    label={`Remove tile ${i + 1}`}
                    onClick={() =>
                      setTiles(
                        c.tiles.filter((x) => x.id !== t.id),
                        "Remove tile",
                      )
                    }
                  >
                    ×
                  </TileBtn>
                </div>
              ) : (
                <div className="mt-1 flex h-4 items-center gap-1">
                  <span className="min-w-0 flex-1 truncate text-[11px] text-fg-muted">{t.label || `Scene ${i + 1}`}</span>
                  {t.colors.slice(3).map((col, k) => (
                    <span
                      key={k}
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: col }}
                      title={col.toUpperCase()}
                    />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function TileBtn({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      data-interactive
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-5 w-4 shrink-0 place-items-center rounded text-[13px] leading-none text-fg-muted hover:bg-bg-elev-2 hover:text-fg disabled:opacity-30"
    >
      {children}
    </button>
  );
}
