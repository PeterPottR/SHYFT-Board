import { useEffect, useState } from "react";
import { z } from "zod";
import { cloudEnabled, supabase } from "./client";

/** Editor sharing (`supabase/migrations/003_project_editors.sql`). RPC results are a trust boundary: parsed with zod. */
const Account = z.object({ id: z.string().uuid(), email: z.string() });
const Editor = z.object({ user_id: z.string().uuid(), email: z.string() });
export type Account = z.infer<typeof Account>;

async function rpc<T>(fn: string, schema: z.ZodType<T>, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw error;
  return schema.parse(data);
}

/** Every other account, for the "add editor" picker. */
export const listAccounts = () => rpc("share_accounts", z.array(Account));

/** The project's editors (owner not included). */
export const listEditors = (projectId: string) =>
  rpc("project_editors", z.array(Editor), { p: projectId }).then((rows) => rows.map((r) => ({ id: r.user_id, email: r.email })));

export async function addEditor(projectId: string, userId: string): Promise<void> {
  const { data } = await supabase().auth.getSession();
  const { error } = await supabase()
    .from("project_members")
    .insert({ project_id: projectId, user_id: userId, added_by: data.session?.user.id });
  if (error && error.code !== "23505") throw error; // already an editor: nothing to do
}

export async function removeEditor(projectId: string, userId: string): Promise<void> {
  const { error } = await supabase().from("project_members").delete().eq("project_id", projectId).eq("user_id", userId);
  if (error) throw error;
}

export type ProjectRole = "owner" | "editor" | "local";

/** The signed-in user's role on a project; null while loading. Local-only mode is always "local" (full access). */
export function useProjectRole(projectId: string): ProjectRole | null {
  const [role, setRole] = useState<{ id: string; role: ProjectRole } | null>(null);
  useEffect(() => {
    if (!cloudEnabled) return;
    let alive = true;
    rpc("is_project_owner", z.boolean(), { p: projectId })
      .then((owner) => alive && setRole({ id: projectId, role: owner ? "owner" : "editor" }))
      // Before migration 003 the function does not exist: everyone who can open a project owns it.
      .catch(() => alive && setRole({ id: projectId, role: "owner" }));
    return () => {
      alive = false;
    };
  }, [projectId]);
  if (!cloudEnabled) return "local";
  return role?.id === projectId ? role.role : null;
}
