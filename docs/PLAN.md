# SHYFT Board — plan

Short plan; the full brief lives in the original prompt, the rules in [../CLAUDE.md](../CLAUDE.md).

## Key technical decisions

| Topic | Decision | Why |
|---|---|---|
| Framework | Next.js 16 App Router, React 19, TS strict, Tailwind v4 | Current stable; route handlers for AI/PDF/oEmbed |
| Store | Zustand + Immer, normalized maps (`elements`, `connectors`, `scenes`, `shots`…) | Fine-grained selectors keep re-renders per card |
| Mutations | `Command { type, apply(draft), invert() }` → `CommandBus` → `History` | Undo/redo, audit log, AI batch = one command |
| Camera | Ref-held `{x, y, zoom}`, rAF loop writes one CSS transform; springs for fly-to | 60 fps without React re-render per frame |
| Culling | Uniform-grid spatial index (e.g. 512 world px cells), viewport + margin, LOD under ~0.35 zoom | 500+ cards incl. images |
| Connectors | Single world-space SVG, cubic bezier between edge anchors, live during drag | Cheap, follows transient positions |
| Rich text | TipTap core (MIT) for notes + documents | Bold/lists/checklists without building an editor |
| DnD in lists | dnd-kit (columns, Shot List rows, Timeline) | Accessible, animated reordering |
| Palette | cmdk | Standard cmd-K |
| Diff | jsdiff (`diff`) word-level for script versions | Small, MIT |
| Persistence | Repository interfaces; IndexedDB adapter now, Supabase later; dirty-set → debounced batched upserts; optimistic UI + "Saved" indicator | No save buttons, swappable backend |
| Images | Supabase Storage; client makes a small thumb (createImageBitmap → canvas) + blurhash-style colour; original lazy | Progressive loading |
| Links | `/api/unfurl`: YouTube/Vimeo oEmbed, else OpenGraph scrape (server-side) | Thumbnails + titles for AI context |
| AI transport | Route handler streams SSE events `{stage, message, progress}` from real pipeline steps | No fake timers |
| AI structure | Tool use with JSON schemas generated from zod; validate → retry once → Proposal | Never half-applied |
| Captions | Vision caption once per image hash, cached on the element | Cost + consistency |
| PDF | Playwright `page.pdf()` on a print route | Same HTML as screen views |
| MCP | `packages/mcp`, stdio, `@modelcontextprotocol/sdk`, server-side repositories + CommandBus | Claude app reads/writes boards |

All planned dependencies are MIT/Apache; nothing with a paid production licence.

## Phases (each: runnable, tested, committed, Hungarian summary)

1. **Foundation** — scaffold, ESLint/Prettier, Vitest, Playwright, Supabase local + first migrations, owner-only auth, `core/` entities, ids, `CommandBus`, `History`, batch commands, `ElementRegistry`. Tests: apply/undo/redo/batch/registry.
2. **Canvas engine** — camera + input (wheel zoom at cursor, pinch, two-finger pan, space-drag), culling + LOD, selection/marquee/shift-click, drag/resize, snapping + guides, alt-drag duplicate, lock, colour tags, connectors, note/heading/image/column/section, autosave. Perf seed with 300+ elements; profile in browser.
3. **Rich elements & navigation** — link/YouTube cards + inline player modal, nested boards with eased fly-in + breadcrumbs, document cards (full-screen editor), comment pins + threads, swatches, minimap, outline panel, cmd-K, shortcuts, templates, demo seed.
4. **Production layer & views** — scenes/shots domain + commands, shot cards on canvas, Shot List (inline edit, reorder, filters, grouping, totals, on-set mode), Timeline (proportional blocks, re-sequence, animatic playhead + VO), script versions + side-by-side diff + read-time.
5. **AI** — serializer (`[E42]` refs, reading order, sections→columns→cards, connectors, token budget), caption cache, cmd-J bar with streamed stages, proposal ghost layer + diff panel, tools in brief order, gear profiles + gear checks.
6. **Share, present, export** — Present mode path, share links (view/comment/approve, guest name), approve → status `approved` + toast + activity feed, shot list PDF, call sheet PDF, CSV.
7. **MCP server** — list projects, read board context, create/update scenes & shots; docs for connecting to Claude.
8. **Polish** — profiling, empty/loading/error states, focus + contrast, motion tuning, full Playwright pass.

## Assumptions (change me if wrong)

- New standalone repo at `~/Documents/Claude/Projects/SHYFT-BOARD`, local git only for now (no GitHub remote, no deploy yet).
- Single owner account (email + password via Supabase Auth); clients only via share links.
- Shot list / call sheet fields also informed by Péter's real docs (`PRODUCTION PLANNING/*.pdf`, BUSINESS-STATE `docs/shotlist-template.md`).
- Demo images: generated gradient/SVG placeholders bundled in the repo (no third-party or brand assets).

## Risks

- Storage is local IndexedDB for now (owner decision, 2026-11-25); Supabase + auth + image Storage come later behind `ProjectRepository`. Docker is not installed on this Mac.
- 60 fps with 500+ image cards depends on LOD + thumbnails; measured in phase 2, not assumed.
- PDF via Playwright works locally; a serverless deploy would need a Chromium build (decide when deploying).
