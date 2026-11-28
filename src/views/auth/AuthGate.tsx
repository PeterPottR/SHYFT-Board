"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { cloudEnabled, supabase } from "@/data/cloud/client";
import { emptyDocState } from "@/core/state";
import { getWorkspace } from "@/state/workspace";
import { SignIn } from "./SignIn";

const SessionContext = createContext<Session | null>(null);
/** The signed-in Supabase session, or null in local-only mode. */
export const useSession = () => useContext(SessionContext);

/**
 * With cloud sync on, nothing renders until the user is signed in; data access itself is enforced by RLS.
 * Local-only mode (no Supabase env) passes straight through.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(cloudEnabled ? undefined : null);

  useEffect(() => {
    if (!cloudEnabled) return;
    const auth = supabase().auth;
    void auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((event, next) => {
      // Never show one account's document to another: drop it on sign-out.
      if (event === "SIGNED_OUT") getWorkspace().bus.replaceState(emptyDocState());
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!cloudEnabled) return children;
  if (session === undefined) {
    return (
      <div className="grid h-dvh place-items-center">
        <span className="label-caps pulse-dot text-fg-faint">Loading</span>
      </div>
    );
  }
  if (!session) return <SignIn />;
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export async function signOut() {
  await getWorkspace().autosaver.flush();
  await supabase().auth.signOut();
}
