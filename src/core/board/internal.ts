/** Element types that are for the owner only (prices, margins): never in share snapshots or presenter mode. */
const INTERNAL_TYPES: ReadonlySet<string> = new Set(["margin"]);

export const isInternalElement = (el: { type: string }): boolean => INTERNAL_TYPES.has(el.type);
