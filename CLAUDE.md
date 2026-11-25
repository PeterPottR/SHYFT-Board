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
| Data | Supabase (Postgres, Storage, Auth) via Supabase CLI locally, behind repository interfaces in `src/data/` (IndexedDB adapter possible later) |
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
  data/            repository interfaces + Supabase adapter (+ in-memory adapter for tests)
  integrations/    oEmbed/unfurl, export/pdf, lighting (interface + no-op only)
  app/             Next.js routes and UI shell
packages/mcp/      MCP server (phase 7)
supabase/          migrations, seed
```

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
npx supabase start          # local Postgres/Storage/Auth (needs Docker)
npm run db:reset            # migrations + seed demo project
npm run dev                 # http://localhost:3000
npm run test                # vitest
npm run test:e2e            # playwright
npm run lint && npm run typecheck
```

## Env (`.env.local`, never committed)

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # server only
ANTHROPIC_API_KEY=             # server only
ANTHROPIC_MODEL=claude-sonnet-5-5
```

## Phase checklist

- [ ] **0. Plan** — CLAUDE.md, docs/PLAN.md, questions answered
- [ ] **1. Foundation** — repo, lint/format, Supabase local, auth (owner only), domain core, CommandBus + undo/redo, ElementRegistry · done: unit tests for commands/undo
- [ ] **2. Canvas engine** — camera, pan/zoom, culling, selection, drag, marquee, snapping, connectors, note/heading/image/column/section, autosave · done: 300+ element seed pans/zooms smoothly, undo for everything
- [ ] **3. Rich elements & navigation** — link/YouTube cards, nested boards + fly-in, documents, comments, minimap, outline, cmd-K, templates, demo seed
- [ ] **4. Production layer & views** — scenes/shots, shot cards, Shot List (+ on-set mode), Timeline + animatic, script versions + diff · done: two-way sync
- [ ] **5. AI** — serializer, caption cache, cmd-J bar with real streamed stages, proposal/diff layer, tools in order (generate_scenes, generate_shot_list, update_shots, coverage_check, plan_shoot_days, draft_script_version, pitch_outline), gear profiles · done: demo "Turn this plan into a production shot list" → valid, cited, one-click accept, one-key undo
- [ ] **6. Share, present, export** — Present mode, share links (view/comment/approve), status flow, activity + toasts, PDF/CSV
- [ ] **7. MCP server** — read board context, list projects, create/update scenes & shots via CommandBus; connection docs
- [ ] **8. Polish** — profiling, empty/loading/error states, a11y basics, motion tuning, full Playwright run

## Non-goals (now)

Lighting planner / 3D (stub only) · real-time multi-user co-editing (keep the command log for later CRDT/Yjs) · AI image/video generation · billing.
