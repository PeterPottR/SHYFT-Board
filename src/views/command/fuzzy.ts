/**
 * Subsequence match score (lower is better), or null when `query` is not a subsequence of `text`.
 * Gaps cost; matches at word starts are rewarded, so "gtl" ranks "Go to Look" above "Go to Lighting".
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, "");
  const t = text.toLowerCase();
  if (!q) return 0;
  let score = 0;
  let last = -1;
  for (const ch of q) {
    const i = t.indexOf(ch, last + 1);
    if (i < 0) return null;
    const wordStart = i === 0 || /[\s·\-_/]/.test(t[i - 1]);
    score += (last < 0 ? i : i - last - 1) * (wordStart ? 0.2 : 1) - (wordStart ? 2 : 0) - (i === last + 1 ? 1 : 0);
    last = i;
  }
  return score + t.length * 0.01;
}

/** Items matching `query`, best first; ties keep their original order. */
export function fuzzyFilter<T>(items: readonly T[], query: string, textOf: (item: T) => string): T[] {
  return items
    .map((item, i) => ({ item, i, s: fuzzyScore(query, textOf(item)) }))
    .filter((x): x is { item: T; i: number; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.item);
}
