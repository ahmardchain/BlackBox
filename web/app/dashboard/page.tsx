import { loadFeed, type Feed } from "@/lib/feed";
import AgentDashboard from "@/components/agent/AgentDashboard";

export const dynamic = "force-dynamic";

export const metadata = { title: "Dashboard · Blackbox" };

/** /dashboard?keeper=keeper2.blackbox.eth opens a keeper by its ENS name. */
export default async function Page({ searchParams }: { searchParams: Promise<{ keeper?: string }> }) {
  const { keeper } = await searchParams;
  let initial: Feed | null = null;
  try { initial = await loadFeed(keeper); } catch {}
  return <AgentDashboard initial={initial} keeper={keeper ?? null} />;
}
