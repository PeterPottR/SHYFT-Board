import { Suspense } from "react";
import { ProjectScreen } from "@/views/ProjectScreen";

export default function ProjectPage({ params }: PageProps<"/p/[projectId]">) {
  return (
    <Suspense fallback={null}>
      <ProjectScreen params={params} />
    </Suspense>
  );
}
