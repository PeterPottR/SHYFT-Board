"use client";

import { useState } from "react";
import { elementCommands } from "@/core/commands";
import { useCanvas } from "@/canvas/runtime";
import { selection, useSelection } from "@/canvas/stores";
import { getWorkspace } from "@/state/workspace";
import type { ImageContent } from "../image/model";
import type { ElementRenderProps } from "../registry";
import { inputBorder } from "../shared/CardForm";
import { FilmCardHeader } from "../shared/FilmCardHeader";
import { readImagePalette } from "../swatch/extract";
import type { ColourScriptContent } from "./model";
import { bandHeights, imagesInOrder, moveTile, newTileId, tileWidths, type Tile } from "./strip";

const cmd = elementCommands(() => undefined);
/** Stored tile colours must be hex (they feed `<input type="color">`): a neutral 60/30/10 starter, brand red as the accent. */
const STARTER_TILE = ["#3a3f4b", "#8f8a80", "#a6051a"];
const btn =
  "h-6 rounded-[4px] px-2 text-[12px] text-fg-muted transition-colors hover:bg-bg-elev-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40";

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
          <div key={t.id} className="h-full rounded-[3px]" style={{ width: `${widths[i]}%`, background: t.colors[0] }} />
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
    <div className="flex h-full flex-col overflow-hidden rounded-[inherit] text-fg">
      <FilmCardHeader
        id={id}
        createdAt={element.createdAt}
        kind="Colour script"
        meta={
          editing && canEdit ? (
            <input
              data-interactive
              aria-label="Colour script title"
              className={`h-6 min-w-0 flex-1 rounded-[4px] ${inputBorder} bg-bg px-1.5 text-[13px] text-fg outline-none focus:border-accent`}
              value={c.title}
              onChange={(e) =>
                getWorkspace().bus.dispatch(cmd.updateContent({ id, content: { title: e.target.value } }), {
                  label: "Rename colour script",
                  mergeKey: `cs:${id}:title`,
                })
              }
            />
          ) : c.title && c.title.toLowerCase() !== "colour script" ? (
            c.title
          ) : null
        }
        right={
          canEdit && (
            <span className="flex shrink-0 items-center gap-0.5">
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
                  setTiles([...c.tiles, { id: newTileId(), label: "", colors: STARTER_TILE }], "Add colour script tile")
                }
              >
                + Tile
              </button>
            </span>
          )
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-2.5 pt-1">
        {c.tiles.length === 0 ? (
          <div className="relative flex min-h-0 flex-1 gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex-1 rounded-[4px] border border-dashed border-border-strong/70" />
            ))}
            <p className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <span className="rounded-[4px] bg-bg-elev-2/90 px-2 py-1">
                <span className="block font-serif text-[15px] italic text-fg-muted">One tile per scene</span>
                <span className="block text-[12px] text-fg-faint">
                  {canEdit ? "Select images on the board, then “From selected images”" : "No tiles yet"}
                </span>
              </span>
            </p>
          </div>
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
                      className={`h-6 min-w-0 flex-1 rounded-[4px] ${inputBorder} bg-bg px-1 text-[12px] outline-none focus:border-accent`}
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
                    <span className="min-w-0 flex-1 truncate text-[12px] text-fg-muted">{t.label || `Scene ${i + 1}`}</span>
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
      className="grid h-6 w-5 shrink-0 place-items-center rounded-[4px] text-[13px] leading-none text-fg-muted hover:bg-bg-elev-2 hover:text-fg disabled:opacity-30"
    >
      {children}
    </button>
  );
}
