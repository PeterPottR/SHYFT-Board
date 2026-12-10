# SHYFT Board — project map (CLAUDE.md)

> Read this first. AI-native pre-production canvas for a solo filmmaker / DP (brand films, automotive, events, music videos, spec work).
> Plan the shoot on an infinite board (references, notes, scenarios, VO, pitch deck); the AI reads the whole board and writes a structured,
> editable production layer (scenes, shots, timeline, shoot days). Bar: feels like Figma / Milanote, not CRUD with a canvas bolted on.
> Plan and phase status: [docs/PLAN.md](docs/PLAN.md).

## Working agreement

- Talk to the owner (Péter) in **Hungarian**. Code, comments, commits, UI copy: **English**.
- Build phase by phase (checklist below). Each phase ends **runnable, tested, committed**, with a short Hungarian summary:
  what works · how to try it (exact commands/clicks) · what is mocked · what to improve next.
- After every UI phase: open the app in a real browser (Playwright / preview), click through the flows, screenshot, fix jank. "It compiles" is not done.
- Never stub silently: mocked or deferred code gets a `TODO(phase-N)` and is named in the phase summary.
- Boring, well-supported, permissively licensed libraries. Ask before adding anything heavy or anything with a paid production licence.
- Keep the seeded demo project ("Spec — Product Launch Film") working; every feature must be tryable on it.

## Stack

| Layer | Choice |
|---|---|
| App | Next.js (App Router) + TypeScript strict, Tailwind CSS. shadcn/ui (Radix) only for non-canvas chrome |
| State | Zustand store + Immer; every mutation is a `Command` through `CommandBus` (undo/redo, audit log, AI batches) |
| Canvas | Custom DOM canvas: one camera transform (`translate + scale`) on a world container, cards = DOM nodes, connectors = one SVG layer. rAF-batched camera, spatial-index culling, LOD at low zoom, GPU transforms |
| Rich text | TipTap (MIT core only, no Pro extensions) for notes and document cards |
| Data | **Today: local-first IndexedDB** (`IndexedDbRepository`). Supabase (Postgres, Storage, Auth) plugs in later behind the same `ProjectRepository` interface in `src/data/` — `TODO(phase-supabase)` |
| AI | Anthropic Messages API, **server-side only** (route handlers). Model from `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`). Structured output = tool use + strict JSON schema, validated with zod, one retry. Progress streamed (SSE) |
| Tests | Vitest (domain, commands, serializers, AI validation) · Playwright (key E2E flows) |
| PDF | Server route: HTML → PDF with Playwright `page.pdf()` |
| MCP | `packages/mcp` with `@modelcontextprotocol/sdk`, same repositories + CommandBus |

## Architecture

Two layers bridged by AI:
- **Board layer (freeform):** notes, headings, images, links/embeds, columns, sections, nested boards, documents, comments, swatches, connectors, shot cards.
- **Production layer (structured):** Scene, Shot, ScriptVersion, ShootDay (+ slots), GearProfile.
- **AI bridge:** serializes the board (text + spatial structure + cached image captions) and proposes production-layer changes. Every structured item keeps `sourceElementIds` back to the board.

```
src/
  core/            framework-agnostic domain (no React, no Next, no Supabase)
    board/         BoardElement base + element models, Connector, Selection
    production/    Scene, Shot, ScriptVersion, ShootDay, GearProfile
    commands/      Command interface, CommandBus, History (undo/redo), batch
  canvas/          camera, input (pan/zoom/drag/marquee), snapping, spatial index, culling, renderers
  elements/        one folder per type: model + render + inspector + serialize + toAIContext + defaults
  views/           CanvasView, TimelineView, ShotListView, PresentView, CallSheetView
  ai/              board serializer, prompts, tool schemas (zod), agent runner, validators, proposals
  data/            ProjectRepository interface, IndexedDB + in-memory adapters, DirtyTracker, Autosaver
  state/           client wiring: Zustand doc store (StateHost), workspace singleton (bus, repo, autosave)
  integrations/    oEmbed/unfurl, export/pdf, lighting (interface + no-op only)
  app/             Next.js routes and UI shell
packages/mcp/      MCP server (phase 7)
supabase/          migrations, seed
```

### How state flows

`UI / AI / MCP → Command {type, payload} → CommandBus.dispatch` → zod-validate all → one Immer `produceWithPatches`
(atomic) → StateHost (Zustand) → History (patch pairs; `mergeKey` coalesces drags/typing) → ChangeEvent → Autosaver
(dirty ids from patch paths → debounced `saveChanges`). Commands are data, so AI proposals and the MCP server reuse them.
Ids are created by factories before dispatch (never inside `apply`), so proposals can reference new records.

### Hard rules

1. **Elements are plugins.** Every type extends `BoardElement` and registers in `ElementRegistry` with `render`, `inspector`,
   `serialize`/`deserialize`, `toAIContext`, `defaultSize`, `capabilities` (resizable, connectable, containsChildren, …).
   Adding a type must not touch `src/canvas/`.
2. **All mutations go through `CommandBus.dispatch(command)`.** No direct store writes from UI, AI or data layers.
   Commands are serializable, have `apply`/`invert`, and can be grouped into one undoable batch (drags, AI proposals).
3. **Views are projections of one store.** Editing a shot in the Shot List updates its canvas card and vice versa.
4. **AI output never touches the store unvalidated.** zod-validate → build a `Proposal` → preview (ghost layer / diff panel) →
   accept as one batch command. Invalid output is never half-applied. AI-created items carry `createdBy: 'ai'` + badge until edited.
5. **API keys never reach the client.** Anthropic calls only in route handlers / server code.
6. **Gear-aware AI:** suggestions are checked against the active `GearProfile` (focal range, fps, support); impossible ones are flagged, not invented.
7. **Lighting is a stub only:** nullable `Shot.lightingSetupId`, `integrations/lighting/LightingProvider` with a no-op impl,
   disabled "Lighting setup — coming soon" field in the shot inspector. Nothing more.
8. TypeScript strict; **no `any` in `core/` or `ai/`**. Validate at trust boundaries (API input, AI output, DB rows, share-link requests).

### Canvas performance rules

- Camera lives outside React render (ref + subscribe); one `transform` write per rAF frame on the world container.
- Cards subscribe to their own element by id (selector), never to the whole board.
- Culling via a uniform-grid spatial index; render only viewport + margin. LOD below ~0.35 zoom (thumbnails, text as skeleton bars).
- Images: progressive (blur placeholder → thumb → full), `loading="lazy"`, decode off the main thread where possible.
- Drag/resize write to a transient layer every frame and commit one command on pointer-up.

## Data model (Postgres)

`projects`, `boards` (nested via `parent_board_id`), `elements` (type, x, y, w, h, z, rotation, parent_id, style, content jsonb,
created_by, caption cache), `connectors`, `comments` (threaded, resolved, author incl. share-link guests), `scenes`, `shots`
(size enum, angle, structured movement, lens_mm, fps, description, key_feature, duration_sec, audio_note, frame_element_id,
status, done, priority, lighting_setup_id null, source_element_ids), `script_versions` (label, per-scene blocks, diff_from),
`shoot_days` + `shoot_day_slots`, `gear_profiles` (seed: Sony FX3, Sigma 24–70mm f/2.8, gimbal, tripod), `share_links`
(token, scope view/comment/approve, expires_at), `activity` (feed + command audit). Migrations in `supabase/migrations/`.

## Commands

```bash
npm install
npm run dev                 # http://localhost:3000 (data lives in this browser's IndexedDB)
npm run test                # vitest
npm run test:e2e            # playwright (reuses a running dev server on E2E_PORT, default 3200; uses local Chrome/Brave)
~/.claude/skills/feliratozas/.venv/bin/python scripts/perf-bench.py http://localhost:3000   # pan/zoom frame times
npm run lint && npm run typecheck && npm run build
```

Next.js 16 note: read `node_modules/next/dist/docs/` before using unfamiliar APIs (see AGENTS.md). `cacheComponents` and the React Compiler are on; route params are promises (`use(params)` in client screens).

## Env (`.env.local`, never committed)

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # server only
ANTHROPIC_API_KEY=             # server only
ANTHROPIC_MODEL=claude-sonnet-5-5
```

## Phase checklist

- [x] **0. Plan** — CLAUDE.md, docs/PLAN.md, questions answered (storage: local IndexedDB first)
- [x] **1. Foundation** — repo, lint/format, domain core, CommandBus + undo/redo, ElementRegistry, IndexedDB repository + autosave · done: unit tests for commands/undo · deferred: Supabase + owner auth `TODO(phase-supabase)`
- [x] **2. Canvas engine** — camera (rAF, eased fly-to), wheel/pinch/space-pan, spatial-index culling + LOD, selection/marquee, drag with snapping guides, alt-drag duplicate, resize, lock, colour tags, align/distribute/tidy, connectors (bezier/straight, solid/dashed), copy/paste across boards, note/heading/image/column/section, autosave · verified: 343-element board at ~60 fps (median 16.6 ms, p95 <19 ms, `scripts/perf-bench.py`), E2E green · deferred: TipTap rich text in notes `TODO(phase-3)`, edge auto-pan while dragging
- [ ] **3. Rich elements & navigation** — nested boards + fly-in, documents, comments, minimap, outline, cmd-K, templates · done so far: link cards (YouTube/Vimeo embed on click, web previews via `/api/unfurl`), checklist, colour swatch + palette from image, text colour, per-project mood backgrounds (`project.background`, texture library in `src/integrations/textures/`, catalog rebuilt by `design/textures/build-catalog.py`), "Field Day" example board (`src/seed/indieExample.ts`), cross-site image drag/paste via `/api/image-proxy` (SSRF-guarded, shared helpers in `src/integrations/remote-fetch/server.ts`), Supabase sync + login, PWA; film tools round (2026-12): readable initial view, ? shortcut sheet, hints, Film ▾ group, ⌘K command palette, Presenter (also on share links, `?present=1`) with director's viewfinder, Brainstorm mode (⌘.), Slate HUD + film-strip minimap, `timeline` (video-first, seconds: story-beat sections, image/card clips with filmstrip thumbnails, images dropped on it become clips, free idea track for music/sound notes, coverage; old BPM timelines auto-convert), `shot-frame` (lens/FOV, aspect guides), `sun-clock` (offline NOAA-grade sun maths), `colour-script`, internal `margin` card (never in share snapshots), connector colour/width, view-only share links (`board-shares` bucket, migration 002), Instagram link cards (posts/reels/IGTV → portrait card, official `/embed` on click), **editor sharing** (migration 003: `project_members`, board_records RLS = owner or editor of the project, owner column not updatable, collaborators read each other's image folders; Share panel "Can edit" picker via `share_accounts()` RPC; `src/data/cloud/members.ts`); Nothing-style restyle (2026-12: Doto dot-matrix display, Space Grotesk UI, Space Mono labels, true-black neutrals, #D71921, pill controls) + **tool wheel** (`src/views/chrome/ToolWheel.tsx`: ⌘/Ctrl + right-click marking menu on the board, flick-and-release or click; inner ring core cards + search, outer ring film tools; the bottom toolbar now shows only on touch screens; e2e uses `openTools`/`addTool` in `tests/e2e/fieldDay.ts`)
- [ ] **4. Production layer & views** — scenes/shots, shot cards, Shot List (+ on-set mode), Timeline + animatic, script versions + diff · done: two-way sync
- [ ] **5. AI** — serializer, caption cache, cmd-J bar with real streamed stages, proposal/diff layer, tools in order (generate_scenes, generate_shot_list, update_shots, coverage_check, plan_shoot_days, draft_script_version, pitch_outline), gear profiles · done: demo "Turn this plan into a production shot list" → valid, cited, one-click accept, one-key undo
- [ ] **6. Share, present, export** — Present mode, share links (view/comment/approve), status flow, activity + toasts, PDF/CSV
- [ ] **7. MCP server** — read board context, list projects, create/update scenes & shots via CommandBus; connection docs
- [ ] **8. Polish** — profiling, empty/loading/error states, a11y basics, motion tuning, full Playwright run

## Non-goals (now)

Lighting planner / 3D (stub only) · real-time multi-user co-editing (keep the command log for later CRDT/Yjs) · AI image/video generation · billing.
