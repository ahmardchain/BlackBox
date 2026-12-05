import { loadFeed, type Feed } from "@/lib/feed";
import Landing from "@/components/landing/Landing";

export const revalidate = 30;   // live data from the HCS log, refreshed at most every 30 s

export default async function Page() {
  let feed: Feed | null = null;
  try { feed = await loadFeed(); } catch {}
  return <Landing feed={feed} />;
}
