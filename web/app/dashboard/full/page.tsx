import { loadFeed, type Feed } from "@/lib/feed";
import KeeperApp from "@/components/keeper/KeeperApp";

export const dynamic = "force-dynamic";

export const metadata = { title: "Full dashboard · Rangekeeper" };

export default async function Page() {
  let initial: Feed | null = null;
  try { initial = await loadFeed(); } catch {}
  return <KeeperApp initial={initial} />;
}
