import { AuthGate } from "@/views/auth/AuthGate";
import { ProjectList } from "@/views/ProjectList";

export default function Home() {
  return (
    <AuthGate>
      <ProjectList />
    </AuthGate>
  );
}
