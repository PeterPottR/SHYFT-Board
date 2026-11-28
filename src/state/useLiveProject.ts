"use client";

import { useEffect } from "react";
import type { RemoteRow } from "@/data/cloud/remote";
import { applyRemoteRows } from "@/data/cloud/remote";
import { getWorkspace } from "./workspace";

/**
 * Keeps an open project live: changes from other devices stream in and are applied without touching undo history.
 * After a dropped connection the project is re-read, so changes missed while offline also land.
 */
export function useLiveProject(projectId: string, ready: boolean) {
  useEffect(() => {
    const { cloud, bus, autosaver } = getWorkspace();
    if (!cloud || !ready) return;
    let queue: RemoteRow[] = [];
    let frame = 0;
    const flush = () => {
      frame = 0;
      const rows = queue;
      queue = [];
      bus.applyRemote((draft) => void applyRemoteRows(draft, rows));
    };
    const resync = async () => {
      await autosaver.flush(); // local edits first, so the re-read does not roll them back
      const snap = await cloud.repo.loadProject(projectId);
      if (!snap) return;
      bus.applyRemote((draft) => Object.assign(draft, snap));
    };
    return cloud.repo.subscribeProject(
      projectId,
      (rows) => {
        queue.push(...rows);
        frame ||= requestAnimationFrame(flush);
      },
      () => void resync().catch((err: unknown) => console.error("Resync failed", err)),
    );
  }, [projectId, ready]);
}
