/**
 * Offline solar maths (NOAA solar calculator equations, after Meeus). Accurate to about a minute for
 * sunrise/sunset between ±72° latitude, which is plenty for planning a shoot.
 */

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

/** Sun altitude thresholds (degrees, geometric centre of the disc). */
export const ALT = { night: -6, blue: -4, rise: -0.833, golden: 6 } as const;

/** Declination (deg) and equation of time (minutes) at an instant. */
function solar(ms: number) {
  const T = (ms / DAY_MS + 2440587.5 - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * RAD) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) / RAD;
  const y = Math.tan((eps / 2) * RAD) ** 2;
  const l = L0 * RAD;
  const m = M * RAD;
  const eqTime =
    (4 / RAD) *
    (y * Math.sin(2 * l) -
      2 * e * Math.sin(m) +
      4 * e * y * Math.sin(m) * Math.cos(2 * l) -
      0.5 * y * y * Math.sin(4 * l) -
      1.25 * e * e * Math.sin(2 * m));
  return { decl, eqTime };
}

/** Atmospheric refraction (deg) to add to a geometric elevation, NOAA approximation. */
function refraction(el: number) {
  if (el > 85) return 0;
  const t = Math.tan(el * RAD);
  const arcsec =
    el > 5
      ? 58.1 / t - 0.07 / t ** 3 + 0.000086 / t ** 5
      : el > -0.575
        ? 1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)))
        : -20.772 / t;
  return arcsec / 3600;
}

export interface SunPosition {
  /** Degrees clockwise from true north. */
  azimuth: number;
  /** Apparent elevation (with refraction), what the camera sees. */
  elevation: number;
  /** Geometric elevation (no refraction); the light windows use this. */
  altitude: number;
}

export function sunPosition(at: Date, lat: number, lng: number): SunPosition {
  const ms = at.getTime();
  const { decl, eqTime } = solar(ms);
  const utcMin = (((ms % DAY_MS) + DAY_MS) % DAY_MS) / MIN_MS;
  const ha = ((utcMin + eqTime + 4 * lng) / 4 - 180) * RAD; // hour angle
  const phi = lat * RAD;
  const d = decl * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(ha)) / RAD;
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) / RAD + 180;
  return { azimuth: ((az % 360) + 360) % 360, elevation: altitude + refraction(altitude), altitude };
}

export interface SunTimes {
  /** −6° rising: morning blue hour starts. */
  dawn: Date | null;
  /** −4° rising: blue ends, golden starts. */
  blueEnd: Date | null;
  sunrise: Date | null;
  /** +6° rising: morning golden hour ends. */
  goldenEnd: Date | null;
  noon: Date;
  /** +6° setting: evening golden hour starts. */
  goldenStart: Date | null;
  sunset: Date | null;
  /** −4° setting: golden ends, blue starts. */
  blueStart: Date | null;
  /** −6° setting: evening blue hour ends. */
  dusk: Date | null;
  polarDay: boolean;
  polarNight: boolean;
  noonElevation: number;
}

/** UTC ms of local mean midnight for a calendar day ("YYYY-MM-DD") at a longitude. */
function meanMidnight(date: string, lng: number) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) - (lng / 15) * 3_600_000;
}

/** Sun events for the local solar day of `date` (works for any time zone; format with `fmtTime`). */
export function sunTimes(date: string, lat: number, lng: number): SunTimes {
  const t0 = meanMidnight(date, lng);
  const noonAt = (ms: number) => t0 + (720 - solar(ms).eqTime) * MIN_MS;
  let noon = noonAt(t0 + 720 * MIN_MS);
  noon = noonAt(noon);
  const phi = lat * RAD;
  // Time the sun's centre crosses `alt`, before (−1) or after (+1) noon; null when it never does that day.
  const cross = (alt: number, dir: -1 | 1): Date | null => {
    let t = noon;
    for (let i = 0; i < 4; i++) {
      const { decl, eqTime } = solar(t);
      const d = decl * RAD;
      const cosH = (Math.sin(alt * RAD) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d));
      if (cosH > 1 || cosH < -1) return null;
      t = t0 + (720 - eqTime + dir * 4 * (Math.acos(cosH) / RAD)) * MIN_MS;
    }
    return new Date(t);
  };
  const noonElevation = sunPosition(new Date(noon), lat, lng).altitude;
  const sunrise = cross(ALT.rise, -1);
  return {
    dawn: cross(ALT.night, -1),
    blueEnd: cross(ALT.blue, -1),
    sunrise,
    goldenEnd: cross(ALT.golden, -1),
    noon: new Date(noon),
    goldenStart: cross(ALT.golden, 1),
    sunset: cross(ALT.rise, 1),
    blueStart: cross(ALT.blue, 1),
    dusk: cross(ALT.night, 1),
    polarDay: !sunrise && noonElevation > ALT.rise,
    polarNight: !sunrise && noonElevation <= ALT.rise,
    noonElevation,
  };
}

export type LightPhase = "night" | "blue" | "golden" | "day";
export const phaseOf = (altitude: number): LightPhase =>
  altitude < ALT.night ? "night" : altitude < ALT.blue ? "blue" : altitude < ALT.golden ? "golden" : "day";

/** A valid IANA zone, or UTC. `ok` is false when the given zone was rejected. */
export function safeZone(tz: string): { tz: string; ok: boolean } {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return { tz, ok: true };
  } catch {
    return { tz: "UTC", ok: false };
  }
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
/** "HH:MM" in a time zone (24 h). */
export function fmtTime(d: Date | null, tz: string): string {
  if (!d) return "—";
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    fmtCache.set(tz, f);
  }
  return f.format(d);
}

/** Offset of `tz` from UTC at an instant, in minutes (CEST → 120). */
function tzOffset(ms: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, Number(x.value)]),
  );
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(ms / MIN_MS) * MIN_MS) / MIN_MS;
}

/** The instant of a wall-clock time ("YYYY-MM-DD", minutes after midnight) in a zone, DST-aware. */
export function zonedInstant(date: string, minutes: number, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * MIN_MS;
  const first = guess - tzOffset(guess, tz) * MIN_MS;
  return new Date(guess - tzOffset(first, tz) * MIN_MS);
}

/** Minutes after local midnight of an instant in a zone. */
export function zonedMinutes(at: Date, tz: string): number {
  const ms = at.getTime() + tzOffset(at.getTime(), tz) * MIN_MS;
  return Math.floor((((ms % DAY_MS) + DAY_MS) % DAY_MS) / MIN_MS);
}

/** How the sun lights a subject the camera looks at along `facingDeg`. */
export function lightingFor(sunAz: number, elevation: number, facingDeg: number): "Backlit" | "Side" | "Front" | null {
  if (elevation < ALT.rise) return null;
  // Camera looks along `facingDeg`: sun within ±45° of that is behind the subject, ±45° of the opposite is behind the camera.
  const diff = Math.abs(((sunAz - facingDeg + 540) % 360) - 180); // 0 = sun straight ahead of the camera
  return diff <= 45 ? "Backlit" : diff >= 135 ? "Front" : "Side";
}
