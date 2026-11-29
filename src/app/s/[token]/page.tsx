import type { Metadata } from "next";
import { Suspense } from "react";
import { SharedBoard } from "@/views/SharedBoard";

export const metadata: Metadata = { title: "SHYFT Board · shared", robots: { index: false, follow: false } };

/** Public, view-only board behind an unguessable share token. No login. */
export default function SharedPage({ params }: PageProps<"/s/[token]">) {
  return (
    <Suspense fallback={null}>
      <SharedBoard params={params} />
    </Suspense>
  );
}
