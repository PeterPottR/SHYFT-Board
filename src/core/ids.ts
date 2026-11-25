import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const random = customAlphabet(alphabet, 12);

/** Entity id prefixes keep ids readable in logs, the AI context and the DB. */
export const ID_PREFIX = {
  project: "prj",
  board: "brd",
  element: "el",
  connector: "con",
  comment: "cmt",
  scene: "scn",
  shot: "sht",
  scriptVersion: "scr",
  shootDay: "day",
  gearProfile: "gear",
} as const;

export type IdKind = keyof typeof ID_PREFIX;

export function newId(kind: IdKind): string {
  return `${ID_PREFIX[kind]}_${random()}`;
}

/** ISO timestamp; injectable clock keeps commands deterministic in tests. */
export type Clock = () => string;
export const systemClock: Clock = () => new Date().toISOString();
