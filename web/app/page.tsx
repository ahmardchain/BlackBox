import { loadFeed, type Feed } from "@/lib/feed";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default async function Page() {
  let initial: Feed | null = null;
  try { initial = await loadFeed(); } catch {}
  return <Dashboard initial={initial} />;
}
