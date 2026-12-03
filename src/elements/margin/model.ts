import { z } from "zod";
import { BoardElement } from "@/core/board/BoardElement";
import type { ElementRecord } from "@/core/board/records";
import { margin } from "./margin";

const money = z.number().min(0).max(1e9);
const dayCount = z.number().min(0).max(365).multipleOf(0.5);

/** Internal margin card. All numbers start at 0: rates come from the owner (unit economics), never from code. */
export const MarginContent = z.object({
  currency: z.enum(["EUR", "HUF", "USD", "GBP"]).default("EUR"),
  fee: money.default(0),
  directCosts: money.default(0),
  days: z
    .object({
      prepro: dayCount.default(0),
      shoot: dayCount.default(0),
      edit: dayCount.default(0),
      travel: dayCount.default(0),
    })
    .default({ prepro: 0, shoot: 0, edit: 0, travel: 0 }),
  targetPerDay: money.default(0),
  floorPerDay: money.default(0),
  note: z.string().default(""),
});
export type MarginContent = z.infer<typeof MarginContent>;

/** Content with defaults filled in: synced rows are only validated at the record level. */
export function marginOf(raw: unknown): MarginContent {
  const r = MarginContent.safeParse(raw);
  return r.success ? r.data : MarginContent.parse({});
}

const RATES_KEY = "shyft.margin.rates";

/** The last target/floor the owner typed, used only to pre-fill new cards (this browser only). */
export function rememberRates(targetPerDay: number, floorPerDay: number) {
  try {
    localStorage.setItem(RATES_KEY, JSON.stringify({ targetPerDay, floorPerDay }));
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

function rememberedRates(): Partial<MarginContent> {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(RATES_KEY);
    const r = raw ? MarginContent.pick({ targetPerDay: true, floorPerDay: true }).safeParse(JSON.parse(raw)) : null;
    return r?.success ? r.data : {};
  } catch {
    return {};
  }
}

export const fmtMoney = (n: number, currency: MarginContent["currency"]) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);

export class MarginElement extends BoardElement<MarginContent> {
  readonly type = "margin";
  readonly label = "Margin";
  readonly contentSchema = MarginContent;
  readonly defaultSize = { w: 280, h: 220 };
  readonly capabilities = {
    resizable: true,
    aspectLocked: false,
    connectable: true,
    containsChildren: false,
    editableText: true,
  };
  defaultContent(): MarginContent {
    return { ...MarginContent.parse({}), ...rememberedRates() };
  }
  toAIContext(el: ElementRecord<MarginContent>) {
    const c = marginOf(el.content);
    const r = margin(c);
    const rate = r.perDay === null ? "no days set" : `${fmtMoney(r.perDay, c.currency)}/creative day over ${r.totalDays} days`;
    return `INTERNAL margin card (never show to clients): ${rate}; target ${fmtMoney(c.targetPerDay, c.currency)}, floor ${fmtMoney(c.floorPerDay, c.currency)}`;
  }
  plainText(el: ElementRecord<MarginContent>) {
    return ["Margin", marginOf(el.content).note].filter(Boolean).join(" ");
  }
}
