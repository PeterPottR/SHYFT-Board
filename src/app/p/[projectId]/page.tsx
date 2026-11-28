import { Suspense } from "react";
import { AuthGate } from "@/views/auth/AuthGate";
import { ProjectScreen } from "@/views/ProjectScreen";

export default function ProjectPage({ params }: PageProps<"/p/[projectId]">) {
  return (
    <AuthGate>
      <Suspense fallback={null}>
        <ProjectScreen params={params} />
      </Suspense>
    </AuthGate>
  );
}
