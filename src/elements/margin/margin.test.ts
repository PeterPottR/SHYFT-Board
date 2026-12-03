import { describe, expect, it } from "vitest";
import { headroomLabel, margin } from "./margin";

const days = { prepro: 2, shoot: 2, edit: 3, travel: 1 }; // 8 creative days
const base = { fee: 9000, directCosts: 1000, days, targetPerDay: 0, floorPerDay: 0 };

describe("margin", () => {
  it("is (fee − direct costs) per creative day", () => {
    expect(margin(base).perDay).toBe(1000);
    expect(margin(base).totalDays).toBe(8);
  });
  it("is green at or above target, amber between floor and target, red below floor", () => {
    expect(margin({ ...base, targetPerDay: 900 }).status).toBe("ok");
    expect(margin({ ...base, targetPerDay: 1200, floorPerDay: 800 }).status).toBe("warn");
    expect(margin({ ...base, floorPerDay: 1100 }).status).toBe("bad");
  });
  it("asks for target and floor while both are 0, and shows no rate without days", () => {
    expect(margin(base).status).toBe("unset");
    const none = margin({ ...base, days: { prepro: 0, shoot: 0, edit: 0, travel: 0 }, targetPerDay: 900 });
    expect(none.perDay).toBeNull();
    expect(none.status).toBe("no-days");
  });
  it("counts the days left before the floor in half-day steps", () => {
    // 8000 net / 500 floor = 16 days → 8 spare
    expect(headroomLabel(margin({ ...base, floorPerDay: 500 }).headroomDays)).toBe("+8 days before floor");
    // 8000 / 940 = 8.51 → +0.5
    expect(headroomLabel(margin({ ...base, floorPerDay: 940 }).headroomDays)).toBe("+0.5 days before floor");
    // 8000 / 1100 = 7.27 → −0.73 → 1 day over
    expect(headroomLabel(margin({ ...base, floorPerDay: 1100 }).headroomDays)).toBe("1 day over floor");
    expect(margin(base).headroomDays).toBeNull();
  });
});
