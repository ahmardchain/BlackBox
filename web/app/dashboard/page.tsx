import { loadFeed, type Feed } from "@/lib/feed";
import AgentDashboard from "@/components/agent/AgentDashboard";

export const dynamic = "force-dynamic";

export const metadata = { title: "Dashboard · Rangekeeper" };

export default async function Page() {
  let initial: Feed | null = null;
  try { initial = await loadFeed(); } catch {}
  return <AgentDashboard initial={initial} />;
}
