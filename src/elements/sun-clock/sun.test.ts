import { describe, expect, it } from "vitest";
import { fmtTime, lightingFor, phaseOf, safeZone, sunPosition, sunTimes, zonedInstant, zonedMinutes } from "./sun";

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
/** Within ±2 min of a reference "HH:MM" (the reference is itself rounded to the minute). */
const near = (d: Date | null, tz: string, ref: string) => {
  expect(d).not.toBeNull();
  expect(Math.abs(mins(fmtTime(d, tz)) - mins(ref))).toBeLessThanOrEqual(2);
};

// Reference values from timeanddate.com (NOAA-equivalent: refraction included, −0.833° rise/set), fetched 2026-12-03.
describe("sunTimes vs reference tables", () => {
  it("Budapest, 21 Jun 2026 (CEST)", () => {
    const tz = "Europe/Budapest";
    const t = sunTimes("2026-06-21", 47.4979, 19.0402);
    near(t.sunrise, tz, "04:46");
    near(t.sunset, tz, "20:44");
    near(t.noon, tz, "12:45");
    near(t.dawn, tz, "04:05"); // civil twilight −6°
    near(t.dusk, tz, "21:25");
    expect(t.noonElevation).toBeCloseTo(66.0, 0);
    expect(Math.abs(sunPosition(t.sunrise!, 47.4979, 19.0402).azimuth - 53)).toBeLessThan(1);
    expect(Math.abs(sunPosition(t.sunset!, 47.4979, 19.0402).azimuth - 307)).toBeLessThan(1);
  });

  it("Monaco, 21 Dec 2026 (CET)", () => {
    const tz = "Europe/Monaco";
    const t = sunTimes("2026-12-21", 43.7384, 7.4246);
    near(t.sunrise, tz, "08:00");
    near(t.sunset, tz, "16:55");
    near(t.noon, tz, "12:28");
    near(t.dawn, tz, "07:27");
    near(t.dusk, tz, "17:28");
    expect(Math.abs(t.noonElevation - 22.9)).toBeLessThan(1);
    expect(Math.abs(sunPosition(t.sunset!, 43.7384, 7.4246).azimuth - 238)).toBeLessThan(1);
  });

  it("Los Angeles, 20 Mar 2026 (PDT): west of Greenwich, events cross UTC midnight", () => {
    const tz = "America/Los_Angeles";
    const t = sunTimes("2026-03-20", 34.0522, -118.2437);
    near(t.sunrise, tz, "06:56");
    near(t.sunset, tz, "19:04");
    near(t.noon, tz, "13:00");
    expect(Math.abs(t.noonElevation - 56.0)).toBeLessThan(1);
  });

  it("Tromsø, 21 Jun: polar day; 21 Dec: polar night", () => {
    const day = sunTimes("2026-06-21", 69.6492, 18.9553);
    expect(day.polarDay).toBe(true);
    expect(day.sunrise).toBeNull();
    const night = sunTimes("2026-12-21", 69.6492, 18.9553);
    expect(night.polarNight).toBe(true);
  });

  it("windows are ordered through the day", () => {
    const t = sunTimes("2026-06-21", 47.4979, 19.0402);
    const seq = [t.dawn, t.blueEnd, t.sunrise, t.goldenEnd, t.noon, t.goldenStart, t.sunset, t.blueStart, t.dusk];
    const ms = seq.map((d) => d!.getTime());
    expect([...ms].sort((a, b) => a - b)).toEqual(ms);
  });
});

describe("sunPosition", () => {
  it("azimuth is ~180° at solar noon in the northern hemisphere", () => {
    const t = sunTimes("2026-09-10", 47.4979, 19.0402);
    expect(Math.abs(sunPosition(t.noon, 47.4979, 19.0402).azimuth - 180)).toBeLessThan(0.5);
  });
  it("east in the morning, west in the evening", () => {
    const morning = sunPosition(zonedInstant("2026-06-21", 7 * 60, "Europe/Budapest"), 47.4979, 19.0402);
    const evening = sunPosition(zonedInstant("2026-06-21", 19 * 60, "Europe/Budapest"), 47.4979, 19.0402);
    expect(morning.azimuth).toBeGreaterThan(60);
    expect(morning.azimuth).toBeLessThan(110);
    expect(evening.azimuth).toBeGreaterThan(250);
    expect(evening.azimuth).toBeLessThan(300);
  });
});

describe("time zones", () => {
  it("zonedInstant / zonedMinutes round-trip across DST", () => {
    for (const date of ["2026-01-15", "2026-07-15", "2026-03-29", "2026-10-25"]) {
      const at = zonedInstant(date, 17 * 60 + 30, "Europe/Budapest");
      expect(zonedMinutes(at, "Europe/Budapest")).toBe(17 * 60 + 30);
      expect(fmtTime(at, "Europe/Budapest")).toBe("17:30");
    }
    expect(zonedInstant("2026-07-15", 12 * 60, "Europe/Budapest").toISOString()).toBe("2026-07-15T10:00:00.000Z");
  });
  it("an invalid zone falls back to UTC", () => {
    expect(safeZone("Mars/Olympus")).toEqual({ tz: "UTC", ok: false });
    expect(safeZone("Europe/Monaco").ok).toBe(true);
  });
});

describe("lighting", () => {
  it("backlit when the camera looks into the sun, front when the sun is behind the camera", () => {
    expect(lightingFor(270, 10, 270)).toBe("Backlit");
    expect(lightingFor(270, 10, 300)).toBe("Backlit");
    expect(lightingFor(270, 10, 90)).toBe("Front");
    expect(lightingFor(270, 10, 0)).toBe("Side");
    expect(lightingFor(270, -3, 270)).toBeNull();
  });
  it("phases by altitude", () => {
    expect([-10, -5, 0, 20].map(phaseOf)).toEqual(["night", "blue", "golden", "day"]);
  });
});
