import { loadFeed } from "@/lib/feed";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const keeper = new URL(req.url).searchParams.get("keeper") ?? undefined;
  try { return Response.json(await loadFeed(keeper)); }
  catch (e) { return Response.json({ error: (e as Error).message }, { status: 502 }); }
}
