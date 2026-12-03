"use client";

import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { elementCommands } from "@/core/commands";
import { useCanvas } from "@/canvas/runtime";
import { selection } from "@/canvas/stores";
import { getWorkspace } from "@/state/workspace";
import type { ElementRenderProps } from "../registry";
import { dateOf, PRESETS, type SunClockContent } from "./model";
import { fmtTime, lightingFor, phaseOf, safeZone, sunPosition, sunTimes, zonedInstant, type LightPhase } from "./sun";

const cmd = elementCommands(() => undefined);

export const PHASE_COLOR: Record<LightPhase, string> = {
  night: "#232a40",
  blue: "#4a6fc0",
  golden: "#f0a33c",
  day: "#f6e2a6",
};
const PHASE_LABEL: Record<LightPhase, string> = {
  night: "Night",
  blue: "Blue hour",
  golden: "Golden hour",
  day: "Daylight",
};

const C = 100; // dial centre (viewBox 200×200)
const R = 80; // ring radius
const STEP = 5; // minutes per sample / snap

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Midnight at the bottom, noon at the top, morning on the left (like the sun's path seen facing south). */
const pt = (min: number, r: number) => {
  const a = (min / 1440) * 2 * Math.PI + Math.PI;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
};
const arc = (a: number, b: number, r: number) => {
  const p = pt(a, r);
  const q = pt(b, r);
  return `M${p.x.toFixed(2)} ${p.y.toFixed(2)}A${r} ${r} 0 ${b - a > 720 ? 1 : 0} 1 ${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
};

function patch(id: string, content: Partial<SunClockContent>, label: string, mergeKey?: string) {
  getWorkspace().bus.dispatch(cmd.updateContent({ id, content }), { label, mergeKey });
}

export function SunClockView({ element, lod, editing }: ElementRenderProps) {
  const c = element.content as SunClockContent;
  if (editing) return <SunClockForm id={element.id} c={c} />;
  return <SunClockDial id={element.id} c={c} locked={element.locked} low={lod === "low"} />;
}

/** Low LOD keeps just the ring and the hand: it still reads as a sun dial from far away. */
function SunClockDial({ id, c, locked, low }: { id: string; c: SunClockContent; locked: boolean; low: boolean }) {
  const { readOnly } = useCanvas();
  const zone = safeZone(c.tz);
  const tz = zone.tz;
  const date = dateOf(c);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const minutes = drag ?? toMin(c.time);

  // Day ring: one sample every 5 min, merged into runs of the same light phase.
  const { runs, times } = useMemo(() => {
    const runs: { from: number; to: number; phase: LightPhase }[] = [];
    for (let m = 0; m < 1440; m += STEP) {
      const phase = phaseOf(sunPosition(zonedInstant(date, m + STEP / 2, tz), c.lat, c.lng).altitude);
      const last = runs[runs.length - 1];
      if (last?.phase === phase) last.to = m + STEP;
      else runs.push({ from: m, to: m + STEP, phase });
    }
    return { runs, times: sunTimes(date, c.lat, c.lng) };
  }, [date, tz, c.lat, c.lng]);

  const at = zonedInstant(date, minutes, tz);
  const pos = sunPosition(at, c.lat, c.lng);
  const phase = phaseOf(pos.altitude);
  const light = c.facingDeg == null ? null : lightingFor(pos.azimuth, pos.elevation, c.facingDeg);
  const knob = pt(minutes, R);
  const canDrag = !readOnly && !locked;

  const minutesAt = (e: RPointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2)));
    const m = ((a / (2 * Math.PI)) * 1440 + 720 + 1440) % 1440;
    return (Math.round(m / STEP) * STEP) % 1440;
  };
  const commit = (m: number) => patch(id, { time: toHHMM(m) }, "Move sun clock hand", `sun:${id}:time`);

  const f = (d: Date | null) => fmtTime(d, tz);
  const az = (d: Date | null) => (d ? `${Math.round(sunPosition(d, c.lat, c.lng).azimuth)}°` : "");

  return (
    <div className="flex h-full flex-col overflow-hidden px-3.5 pb-3 pt-2.5 text-fg">
      {!low && (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold leading-tight">{c.place || "Location"}</div>
            <div className="label-caps mt-0.5 tabular-nums text-fg-faint">
              {date} · {tz.split("/").pop()?.replace(/_/g, " ")}
            </div>
            {!zone.ok && (
              <span className="label-caps mt-1 inline-block rounded bg-danger/20 px-1.5 py-0.5 text-danger">
                Unknown zone, showing UTC
              </span>
            )}
          </div>
          <Compass azimuth={pos.azimuth} up={pos.elevation > -0.833} facing={c.facingDeg} />
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox="0 0 200 200"
        className="mx-auto my-1 min-h-0 w-full flex-1 touch-none select-none"
        role="img"
        aria-label={`Sun at ${toHHMM(minutes)}: azimuth ${Math.round(pos.azimuth)}°, elevation ${Math.round(pos.elevation)}°`}
        onPointerMove={(e) => drag != null && setDrag(minutesAt(e))}
        onPointerUp={(e) => {
          if (drag == null) return;
          const m = minutesAt(e);
          setDrag(null);
          commit(m);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <circle cx={C} cy={C} r={R} fill="none" stroke="currentColor" strokeOpacity={0.08} strokeWidth={16} />
        {runs.map((r) =>
          r.to - r.from >= 1440 ? (
            <circle key={r.from} cx={C} cy={C} r={R} fill="none" stroke={PHASE_COLOR[r.phase]} strokeWidth={14} />
          ) : (
            <path key={r.from} d={arc(r.from, r.to, R)} fill="none" stroke={PHASE_COLOR[r.phase]} strokeWidth={14} />
          ),
        )}
        {/* Hour ticks + labels */}
        {Array.from({ length: 24 }, (_, h) => {
          const a = pt(h * 60, R - 11);
          const b = pt(h * 60, R - (h % 6 ? 14 : 17));
          return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />;
        })}
        {[0, 6, 12, 18].map((h) => {
          const p = pt(h * 60, R + 13);
          return (
            <text key={h} x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize={9.5} fill="currentColor" fillOpacity={0.55}>
              {String(h).padStart(2, "0")}
            </text>
          );
        })}
        {/* Sunrise / sunset marks */}
        {[times.sunrise, times.sunset].map((d, i) => {
          if (!d) return null;
          const m = Math.round((d.getTime() - zonedInstant(date, 0, tz).getTime()) / 60_000);
          const a = pt(m, R - 8);
          const b = pt(m, R + 8);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff" strokeWidth={1.5} strokeLinecap="round" />;
        })}

        {(() => {
          const inner = pt(minutes, 58); // stop short of the centre readout
          return (
            <line
              x1={inner.x}
              y1={inner.y}
              x2={knob.x}
              y2={knob.y}
              stroke="currentColor"
              strokeOpacity={0.5}
              strokeWidth={1.25}
            />
          );
        })()}

        <text x={C} y={C - 6} textAnchor="middle" fontSize={27} fontWeight={600} fill="currentColor" className="tabular-nums">
          {toHHMM(minutes)}
        </text>
        <text
          x={C}
          y={C + 12}
          textAnchor="middle"
          fontSize={10}
          fontWeight={600}
          letterSpacing="0.12em"
          fill={PHASE_COLOR[phase === "night" ? "blue" : phase]}
        >
          {PHASE_LABEL[phase].toUpperCase()}
        </text>
        <text
          x={C}
          y={C + 27}
          textAnchor="middle"
          fontSize={10}
          fill="currentColor"
          fillOpacity={0.7}
          className="tabular-nums"
          data-testid="sun-readout"
        >
          Az {Math.round(pos.azimuth)}° · El {Math.round(pos.elevation)}°
        </text>
        {light && (
          <text
            x={C}
            y={C + 43}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill={light === "Backlit" ? "#f0a33c" : "currentColor"}
          >
            {light.toUpperCase()}
          </text>
        )}
        {c.facingDeg != null && !light && (
          <text x={C} y={C + 43} textAnchor="middle" fontSize={9} fill="currentColor" fillOpacity={0.55}>
            Sun below horizon
          </text>
        )}

        <g
          data-interactive
          role="slider"
          tabIndex={canDrag ? 0 : -1}
          aria-label="Sun clock time"
          aria-valuemin={0}
          aria-valuemax={1435}
          aria-valuenow={minutes}
          aria-valuetext={toHHMM(minutes)}
          aria-readonly={!canDrag}
          className={canDrag ? "cursor-grab outline-none active:cursor-grabbing" : ""}
          onPointerDown={(e) => {
            if (!canDrag) return;
            e.stopPropagation();
            getWorkspace().bus.history.seal();
            svgRef.current?.setPointerCapture(e.pointerId);
            setDrag(minutes);
          }}
          onKeyDown={(e) => {
            if (!canDrag || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            e.stopPropagation(); // keep the canvas from nudging the card
            commit((minutes + (e.key === "ArrowRight" ? STEP : -STEP) + 1440) % 1440);
          }}
        >
          <circle cx={knob.x} cy={knob.y} r={16} fill="transparent" />
          <circle cx={knob.x} cy={knob.y} r={8.5} fill={PHASE_COLOR[phase]} stroke="#fff" strokeWidth={2} />
        </g>
      </svg>

      {!low && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5 text-[11.5px] leading-[1.45] tabular-nums">
          {times.polarDay || times.polarNight ? (
            <>
              <dt className="label-caps self-center text-fg-faint">Sun</dt>
              <dd>{times.polarDay ? "Polar day: never sets" : "Polar night: never rises"}</dd>
            </>
          ) : (
            <>
              <dt className="label-caps self-center text-fg-faint">AM</dt>
              <dd>
                <Dot p="blue" /> {f(times.dawn)}–{f(times.blueEnd)} <Dot p="golden" /> {f(times.blueEnd)}–{f(times.goldenEnd)}
              </dd>
              <dt className="label-caps self-center text-fg-faint">PM</dt>
              <dd>
                <Dot p="golden" /> {f(times.goldenStart)}–{f(times.blueStart)} <Dot p="blue" /> {f(times.blueStart)}–
                {f(times.dusk)}
              </dd>
              <dt className="label-caps self-center text-fg-faint">Sun</dt>
              <dd data-testid="sun-times">
                ↑{f(times.sunrise)} {az(times.sunrise)} · ↓{f(times.sunset)} {az(times.sunset)}
              </dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}

const Dot = ({ p }: { p: LightPhase }) => (
  <span className="inline-block h-2 w-2 rounded-full align-[0.5px]" style={{ background: PHASE_COLOR[p] }} />
);

/** North-up compass: sun direction (amber) and camera facing (dashed). */
function Compass({ azimuth, up, facing }: { azimuth: number; up: boolean; facing: number | null }) {
  return (
    <svg viewBox="-20 -20 40 40" className="h-10 w-10 shrink-0" aria-hidden>
      <circle r={17} fill="none" stroke="currentColor" strokeOpacity={0.25} />
      <text y={-9.5} textAnchor="middle" fontSize={7} fontWeight={700} fill="currentColor" fillOpacity={0.6}>
        N
      </text>
      {facing != null && (
        <line x2={0} y2={-15} stroke="currentColor" strokeWidth={1.4} strokeDasharray="2 2" transform={`rotate(${facing})`} />
      )}
      <g transform={`rotate(${azimuth})`} opacity={up ? 1 : 0.35}>
        <line y1={4} y2={-12} stroke="#f0a33c" strokeWidth={2} strokeLinecap="round" />
        <circle cy={-14} r={3} fill="#f0a33c" />
      </g>
    </svg>
  );
}

const field = "w-full rounded border border-border bg-bg px-1.5 py-1 text-[12px] text-fg outline-none focus:border-accent";
const ZONES: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

function SunClockForm({ id, c }: { id: string; c: SunClockContent }) {
  const preset = PRESETS.findIndex((p) => p.lat === c.lat && p.lng === c.lng && p.tz === c.tz);
  const zones = ZONES.includes(c.tz) ? ZONES : [c.tz, ...ZONES];
  const [geo, setGeo] = useState<string | null>(null);
  const num = (key: "lat" | "lng" | "facingDeg", raw: string, min: number, max: number) => {
    const v = raw.trim() === "" && key === "facingDeg" ? null : Number(raw);
    if (v !== null && (!Number.isFinite(v) || v < min || v > max)) return;
    if (v !== c[key]) patch(id, { [key]: v }, "Edit sun clock");
  };
  return (
    <div data-interactive className="flex h-full flex-col gap-1.5 overflow-auto px-3.5 py-3 text-[12px] text-fg">
      <span className="label-caps text-fg-faint">Sun clock</span>
      <label className="flex flex-col gap-0.5">
        <span className="text-fg-muted">Preset</span>
        <select
          className={field}
          aria-label="Location preset"
          value={preset}
          onChange={(e) => {
            const p = PRESETS[Number(e.target.value)];
            if (p) patch(id, p, "Sun clock location");
          }}
        >
          <option value={-1}>Custom</option>
          {PRESETS.map((p, i) => (
            <option key={p.place} value={i}>
              {p.place}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-0.5">
        <span className="text-fg-muted">Place</span>
        <input
          className={field}
          value={c.place}
          onChange={(e) => patch(id, { place: e.target.value }, "Rename sun clock place", `sun:${id}:place`)}
        />
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="flex flex-col gap-0.5">
          <span className="text-fg-muted">Latitude</span>
          <input
            key={`lat${c.lat}`}
            className={field}
            inputMode="decimal"
            defaultValue={c.lat}
            onBlur={(e) => num("lat", e.target.value, -90, 90)}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="text-fg-muted">Longitude</span>
          <input
            key={`lng${c.lng}`}
            className={field}
            inputMode="decimal"
            defaultValue={c.lng}
            onBlur={(e) => num("lng", e.target.value, -180, 180)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-0.5">
        <span className="text-fg-muted">Time zone</span>
        <select className={field} value={c.tz} onChange={(e) => patch(id, { tz: e.target.value }, "Sun clock time zone")}>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="flex flex-col gap-0.5">
          <span className="text-fg-muted">Date</span>
          <input
            type="date"
            className={field}
            value={dateOf(c)}
            onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && patch(id, { date: e.target.value }, "Sun clock date")}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="text-fg-muted">Camera faces °</span>
          <input
            key={`f${c.facingDeg}`}
            className={field}
            inputMode="numeric"
            placeholder="none"
            defaultValue={c.facingDeg ?? ""}
            onBlur={(e) => num("facingDeg", e.target.value, 0, 359)}
          />
        </label>
      </div>
      <div className="mt-auto flex items-center gap-2 pt-1">
        <button
          type="button"
          className="rounded px-2 py-1 text-fg-muted hover:bg-bg-elev-2 hover:text-fg"
          onClick={() => {
            if (!navigator.geolocation) return setGeo("Location unavailable");
            setGeo("Locating…");
            navigator.geolocation.getCurrentPosition(
              (p) => {
                setGeo(null);
                patch(
                  id,
                  {
                    place: "My location",
                    lat: Math.round(p.coords.latitude * 1e4) / 1e4,
                    lng: Math.round(p.coords.longitude * 1e4) / 1e4,
                    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  },
                  "Sun clock location",
                );
              },
              () => setGeo("Location denied"),
            );
          }}
        >
          Use my location
        </button>
        {geo && <span className="text-fg-faint">{geo}</span>}
        <button
          type="button"
          className="ml-auto rounded bg-brand px-2.5 py-1 font-medium text-white hover:bg-brand-hover"
          onClick={() => selection.edit(null)}
        >
          Done
        </button>
      </div>
    </div>
  );
}
