import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { fmtTime, safeZone, sunTimes } from "./sun";

export const SunClockContent = z.object({
  place: z.string().default("Budapest"),
  lat: z.number().min(-90).max(90).default(47.4979),
  lng: z.number().min(-180).max(180).default(19.0402),
  /** IANA zone; an unknown zone renders in UTC with a warning chip. */
  tz: z.string().default("Europe/Budapest"),
  /** YYYY-MM-DD; empty = today. */
  date: z.string().default(""),
  /** HH:MM where the hand sits. */
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("17:00"),
  /** Direction the camera looks (deg from north), or null. */
  facingDeg: z.number().min(0).max(359).nullable().default(null),
});
export type SunClockContent = z.infer<typeof SunClockContent>;

export const PRESETS: { place: string; lat: number; lng: number; tz: string }[] = [
  { place: "Budapest", lat: 47.4979, lng: 19.0402, tz: "Europe/Budapest" },
  { place: "Siófok (Lake Balaton)", lat: 46.9041, lng: 18.058, tz: "Europe/Budapest" },
  { place: "Vienna", lat: 48.2082, lng: 16.3738, tz: "Europe/Vienna" },
  { place: "Monaco", lat: 43.7384, lng: 7.4246, tz: "Europe/Monaco" },
  { place: "Nice", lat: 43.7102, lng: 7.262, tz: "Europe/Paris" },
  { place: "Milan", lat: 45.4642, lng: 9.19, tz: "Europe/Rome" },
  { place: "London", lat: 51.5072, lng: -0.1276, tz: "Europe/London" },
  { place: "Los Angeles", lat: 34.0522, lng: -118.2437, tz: "America/Los_Angeles" },
  { place: "Dubai", lat: 25.2048, lng: 55.2708, tz: "Asia/Dubai" },
];

/** Local calendar date (YYYY-MM-DD) of the device. */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const dateOf = (c: SunClockContent) => (/^\d{4}-\d{2}-\d{2}$/.test(c.date) ? c.date : today());

export class SunClockElement extends BoardElement<SunClockContent> {
  readonly type = "sun-clock";
  readonly label = "Sun clock";
  readonly contentSchema = SunClockContent;
  readonly defaultSize = { w: 300, h: 340 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true, // double-click opens the location / date form
  };
  defaultContent(): SunClockContent {
    return SunClockContent.parse({ date: today() });
  }
  toAIContext(el: ElementRecord<SunClockContent>) {
    const c = el.content;
    const tz = safeZone(c.tz).tz;
    const t = sunTimes(dateOf(c), c.lat, c.lng);
    const f = (d: Date | null) => fmtTime(d, tz);
    return `Sun clock: ${c.place} ${dateOf(c)} (${tz}) sunrise ${f(t.sunrise)}, golden ${f(t.goldenStart)}–${f(t.blueStart)}, sunset ${f(t.sunset)}, blue until ${f(t.dusk)}; planned ${c.time}${c.facingDeg == null ? "" : `, camera facing ${c.facingDeg}°`}`;
  }
  plainText(el: ElementRecord<SunClockContent>) {
    return `Sun clock ${el.content.place} ${el.content.date}`;
  }
}
