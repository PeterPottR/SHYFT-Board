import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { COLLECTIONS, emptyDocState, type Collection } from "@/core/state";
import type { ChangeSet, ProjectRepository, ProjectSnapshot, ProjectSummary } from "../repository";
import { applyRemoteRows, type RemoteRow } from "./remote";

const TABLE = "board_records";
const PAGE = 1000; // PostgREST default max rows per request
const CHUNK = 500;

type AnyRecord = { id: string; projectId?: string | null };
type Row = RemoteRow & { project_id: string | null };

const chunks = <T>(xs: readonly T[]) =>
  Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

/**
 * Cloud storage in one RLS-protected table (`supabase/migrations/001_board_sync.sql`).
 * Deletes are soft so realtime subscribers filtered by project receive them.
 * shortcut: a change set is written in several requests, not one transaction; move to an RPC if partial
 * writes ever show up (the autosaver retries failed sets, and upserts are idempotent).
 */
export class SupabaseRepository implements ProjectRepository {
  constructor(
    private readonly db: SupabaseClient,
    /** Identifies this tab, so its own writes echoed back by realtime are ignored. */
    readonly clientId: string,
  ) {}

  async listProjects(): Promise<ProjectSummary[]> {
    const [{ data, error }, { data: auth }] = await Promise.all([
      this.db.from(TABLE).select("collection,id,data,deleted,owner").eq("collection", "projects").eq("deleted", false),
      this.db.auth.getSession(),
    ]);
    if (error) throw error;
    const rows = data as (RemoteRow & { owner: string })[];
    const me = auth.session?.user.id;
    const shared = new Set(rows.filter((r) => me && r.owner !== me).map((r) => r.id));
    const snap = emptyDocState();
    applyRemoteRows(snap, rows);
    return Object.values(snap.projects)
      .map(({ id, title, client, type, status, updatedAt }) => ({
        id,
        title,
        client,
        type,
        status,
        updatedAt,
        ...(shared.has(id) && { sharedWithMe: true }),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async loadProject(projectId: string): Promise<ProjectSnapshot | null> {
    const [own, global] = await Promise.all([this.selectAll(projectId), this.selectAll(null)]);
    const snap = emptyDocState();
    applyRemoteRows(snap, [...own, ...global]);
    return snap.projects[projectId] ? snap : null;
  }

  async saveChanges(changes: ChangeSet): Promise<void> {
    const now = new Date().toISOString();
    const upserts: Row[] = [];
    for (const c of COLLECTIONS) {
      for (const r of (changes.upserts[c] ?? []) as AnyRecord[]) {
        upserts.push({
          collection: c,
          id: r.id,
          project_id: c === "projects" ? r.id : (r.projectId ?? null),
          data: r,
          deleted: false,
          client_id: this.clientId,
        });
      }
    }
    for (const batch of chunks(upserts)) {
      const { error } = await this.db.from(TABLE).upsert(
        batch.map((r) => ({ ...r, updated_at: now })),
        { onConflict: "collection,id" },
      );
      if (error) throw error;
    }
    for (const c of COLLECTIONS as readonly Collection[]) {
      for (const ids of chunks(changes.deletes[c] ?? [])) {
        const { error } = await this.db
          .from(TABLE)
          .update({ deleted: true, client_id: this.clientId, updated_at: now })
          .eq("collection", c)
          .in("id", ids);
        if (error) throw error;
      }
    }
  }

  async deleteProject(projectId: string): Promise<void> {
    const { error } = await this.db
      .from(TABLE)
      .update({ deleted: true, client_id: this.clientId, updated_at: new Date().toISOString() })
      .eq("project_id", projectId);
    if (error) throw error;
  }

  /** Live changes to one project made by other tabs/devices. `onReconnect` fires when a dropped channel comes back. */
  subscribeProject(projectId: string, onRows: (rows: RemoteRow[]) => void, onReconnect: () => void): () => void {
    let subscribedOnce = false;
    const channel: RealtimeChannel = this.db
      .channel(`project:${projectId}:${this.clientId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `project_id=eq.${projectId}` }, (payload) => {
        const row = payload.new as Partial<Row>;
        if (!row?.id || row.client_id === this.clientId) return;
        onRows([row as RemoteRow]);
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (subscribedOnce) onReconnect();
        subscribedOnce = true;
      });
    return () => void this.db.removeChannel(channel);
  }

  /** Fires whenever any project's metadata changes (created, renamed, deleted) on another tab/device. */
  subscribeProjectList(onChange: () => void): () => void {
    const channel = this.db
      .channel(`projects:${this.clientId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: "collection=eq.projects" }, (payload) => {
        if ((payload.new as Partial<Row>)?.client_id !== this.clientId) onChange();
      })
      .subscribe();
    return () => void this.db.removeChannel(channel);
  }

  /** All live rows of a project, or (null) the global gear profiles, paged past the PostgREST row cap. */
  private async selectAll(projectId: string | null): Promise<RemoteRow[]> {
    const out: RemoteRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const base = this.db.from(TABLE).select("collection,id,data,deleted").eq("deleted", false);
      const scoped =
        projectId === null ? base.eq("collection", "gearProfiles").is("project_id", null) : base.eq("project_id", projectId);
      const { data, error } = await scoped
        .order("collection")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...(data as RemoteRow[]));
      if (data.length < PAGE) return out;
    }
  }
}
