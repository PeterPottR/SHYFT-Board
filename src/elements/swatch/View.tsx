"use client";

import { elementCommands } from "@/core/commands";
import { useCanvas } from "@/canvas/runtime";
import { getWorkspace } from "@/state/workspace";
import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import { contrastLabel, type SwatchContent } from "./model";

const cmd = elementCommands(() => undefined);

/** Full-bleed colour block with a hex + name label; the hex opens the native colour picker. */
export function SwatchView({ element, lod, editing }: ElementRenderProps) {
  const { readOnly } = useCanvas();
  const { hex, name } = element.content as SwatchContent;
  const label = contrastLabel(hex);
  const { bus } = getWorkspace();
  return (
    <div className="flex h-full flex-col justify-end overflow-hidden rounded-[8px]" style={{ background: hex, color: label }}>
      {lod !== "low" && (
        <div className="px-3 pb-2.5 pt-6">
          <label
            data-interactive
            className={`label-caps block w-fit tabular-nums ${element.locked ? "" : "cursor-pointer hover:underline"}`}
            title="Change colour"
          >
            {hex.toUpperCase()}
            <input
              type="color"
              value={hex.toLowerCase()}
              disabled={element.locked || readOnly}
              aria-label="Swatch colour"
              className="sr-only"
              // A new picker session is a new undo step; drags inside one session merge.
              onClick={() => bus.history.seal()}
              onChange={(e) =>
                bus.dispatch(cmd.updateContent({ id: element.id, content: { hex: e.target.value } }), {
                  mergeKey: `swatch:${element.id}:hex`,
                  label: "Change swatch colour",
                })
              }
            />
          </label>
          <div className="mt-0.5 min-h-[1.3em] truncate text-[13px] leading-[1.3]">
            {editing ? (
              <EditableText
                elementId={element.id}
                field="name"
                value={name}
                placeholder="Name"
                multiline={false}
                className="placeholder:!text-current placeholder:opacity-60"
              />
            ) : (
              name
            )}
          </div>
        </div>
      )}
    </div>
  );
}
