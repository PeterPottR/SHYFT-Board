import type { CommandBus } from "@/core/commands";
import { DirtyTracker } from "./changes";
import { isEmptyChangeSet, type ProjectRepository } from "./repository";

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error";

/**
 * Optimistic autosave: listens to the CommandBus, debounces, writes only touched records.
 * The canvas never waits for it. Failed writes are retried on the next flush.
 */
export class Autosaver {
  private readonly tracker = new DirtyTracker();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inflight: Promise<void> | null = null;
  private status: SaveStatus = "idle";
  private readonly statusListeners = new Set<(s: SaveStatus) => void>();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly bus: CommandBus,
    private readonly repo: ProjectRepository,
    private readonly delayMs = 400,
  ) {
    this.unsubscribe = bus.subscribe((e) => {
      if (e.kind === "replace" || e.kind === "remote") return;
      this.tracker.add(e.patches);
      this.schedule();
    });
  }

  /** Marks the entire current state for saving (new / imported projects). */
  markAllDirty(): void {
    this.tracker.addAll(this.bus.state);
    this.schedule();
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.inflight) await this.inflight;
    const changes = this.tracker.drain(this.bus.state);
    if (isEmptyChangeSet(changes)) {
      if (this.status === "pending") this.setStatus("saved");
      return;
    }
    this.setStatus("saving");
    this.inflight = this.repo
      .saveChanges(changes)
      .then(() => this.setStatus(this.tracker.size ? "pending" : "saved"))
      .catch((err: unknown) => {
        console.error("Autosave failed", err);
        this.tracker.restore(changes);
        this.setStatus("error");
      })
      .finally(() => {
        this.inflight = null;
      });
    await this.inflight;
  }

  onStatus(listener: (s: SaveStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  dispose(): void {
    this.unsubscribe();
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(): void {
    this.setStatus("pending");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  private setStatus(s: SaveStatus): void {
    this.status = s;
    for (const l of this.statusListeners) l(s);
  }
}
