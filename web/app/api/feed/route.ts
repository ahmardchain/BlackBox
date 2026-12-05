import { loadFeed } from "@/lib/feed";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return Response.json(await loadFeed()); }
  catch (e) { return Response.json({ error: (e as Error).message }, { status: 502 }); }
}
