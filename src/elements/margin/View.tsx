"use client";

import type { ElementRenderProps } from "../registry";
import { Skeleton } from "../note/View";
import { CardForm, Field, inputCls, numberOf, patchContent } from "../shared/CardForm";
import { headroomLabel, margin, type MarginDays, type MarginStatus } from "./margin";
import { MarginContent, fmtMoney, marginOf, rememberRates } from "./model";

const STATUS_COLOR: Record<MarginStatus, string> = {
  ok: "var(--ok)",
  warn: "oklch(0.82 0.14 78)",
  bad: "var(--danger)",
  unset: "var(--fg)",
  "no-days": "var(--fg-faint)",
};
const STATUS_TEXT: Partial<Record<MarginStatus, string>> = { ok: "On target", warn: "Below target", bad: "Below floor" };

/** Internal-only: € per creative day against target and floor. `data-internal` hides it in Presenter mode. */
export function MarginView({ element, lod, editing }: ElementRenderProps) {
  const c = marginOf(element.content);
  if (editing)
    return (
      <div data-internal className="h-full">
        <MarginForm id={element.id} c={c} />
      </div>
    );
  if (lod === "low")
    return (
      <div data-internal className="h-full">
        <Skeleton lines={3} />
      </div>
    );
  const r = margin(c);
  const color = STATUS_COLOR[r.status];
  const headroom = headroomLabel(r.headroomDays);
  return (
    <div
      data-internal
      data-margin-status={r.status}
      className="flex h-full flex-col overflow-hidden rounded-[inherit] px-4 py-3"
      style={{ boxShadow: `inset 3px 0 0 ${r.status === "unset" || r.status === "no-days" ? "var(--border-strong)" : color}` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="label-caps text-fg-faint">Margin</span>
        <span className="whitespace-nowrap rounded-[3px] border border-dashed border-accent/70 px-1.5 py-px text-[10.5px] font-medium text-accent">
          Internal · never shared
        </span>
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span
          data-margin-figure
          className="font-display text-[34px] font-bold leading-none tracking-tight tabular-nums"
          style={{ color }}
        >
          {r.perDay === null ? "—" : fmtMoney(r.perDay, c.currency)}
        </span>
        <span className="text-[12px] text-fg-muted">/ creative day</span>
      </div>
      <p className="mt-1 text-[12px] tabular-nums text-fg-muted">
        {r.perDay === null
          ? "Add creative days"
          : `${fmtMoney(c.fee - c.directCosts, c.currency)} net · ${r.totalDays} ${r.totalDays === 1 ? "day" : "days"}`}
        {STATUS_TEXT[r.status] && (
          <span className="ml-1.5 font-medium" style={{ color }}>
            · {STATUS_TEXT[r.status]}
          </span>
        )}
      </p>
      <div className="mt-auto flex flex-col gap-0.5 border-t border-border pt-2 text-[12px] tabular-nums">
        {c.targetPerDay <= 0 && c.floorPerDay <= 0 ? (
          <span className="text-fg-faint">Set target &amp; floor (double-click)</span>
        ) : (
          <span className="text-fg-muted">
            Target {fmtMoney(c.targetPerDay, c.currency)} · Floor {fmtMoney(c.floorPerDay, c.currency)}
          </span>
        )}
        {headroom && <span style={{ color: r.headroomDays! < 0 ? "var(--danger)" : "var(--fg-muted)" }}>{headroom}</span>}
        {c.note && <span className="truncate text-fg-faint">{c.note}</span>}
      </div>
    </div>
  );
}

const DAY_FIELDS: [keyof MarginDays, string][] = [
  ["prepro", "Pre-pro"],
  ["shoot", "Shoot"],
  ["edit", "Edit"],
  ["travel", "Travel"],
];

function MarginForm({ id, c }: { id: string; c: MarginContent }) {
  const money = (field: "fee" | "directCosts" | "targetPerDay" | "floorPerDay", label: string) => (
    <Field label={label}>
      <input
        className={inputCls}
        type="number"
        min={0}
        defaultValue={c[field] || ""}
        placeholder="0"
        aria-label={label}
        onChange={(e) => {
          const v = numberOf(e.target.value || "0", { max: 1e9 });
          if (v === null) return;
          patchContent(id, field, { [field]: v }, "Edit margin");
          if (field === "targetPerDay") rememberRates(v, c.floorPerDay);
          if (field === "floorPerDay") rememberRates(c.targetPerDay, v);
        }}
      />
    </Field>
  );
  return (
    <CardForm className="flex flex-col gap-1.5 px-3 py-2.5">
      <div className="grid grid-cols-[64px_1fr_1fr] gap-1.5">
        <Field label="Currency">
          <select
            className={inputCls}
            value={c.currency}
            aria-label="Currency"
            onChange={(e) => patchContent(id, "currency", { currency: e.target.value }, "Edit margin")}
          >
            {MarginContent.shape.currency.unwrap().options.map((cur) => (
              <option key={cur}>{cur}</option>
            ))}
          </select>
        </Field>
        {money("fee", "Fee")}
        {money("directCosts", "Direct costs")}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {DAY_FIELDS.map(([k, label]) => (
          <Field key={k} label={label}>
            <input
              className={inputCls}
              type="number"
              min={0}
              step={0.5}
              defaultValue={c.days[k] || ""}
              placeholder="0"
              aria-label={`${label} days`}
              onChange={(e) => {
                const v = numberOf(e.target.value || "0", { max: 365, step: 0.5 });
                if (v !== null) patchContent(id, `days.${k}`, { days: { ...c.days, [k]: v } }, "Edit margin");
              }}
            />
          </Field>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {money("targetPerDay", "Target / day")}
        {money("floorPerDay", "Floor / day")}
      </div>
      <Field label="Note">
        <input
          className={inputCls}
          defaultValue={c.note}
          aria-label="Note"
          onChange={(e) => patchContent(id, "note", { note: e.target.value }, "Edit margin")}
        />
      </Field>
    </CardForm>
  );
}
