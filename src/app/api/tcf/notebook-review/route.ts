import { z } from "zod";
import { requireFeature } from "@/lib/access/guard";
import { generateNotebookReview } from "@/lib/actions/tcf-notebook";
import { knownErrorResponse, routeErrorResponse } from "@/lib/route-error";

export const runtime = "nodejs";
export const maxDuration = 120;

const BodySchema = z.object({
  noteIds: z.array(z.string().uuid()).min(1).max(15),
});

/**
 * Notebook review items for one session. A route, not a server action: Next runs server
 * actions one at a time, so a slow AI batch would hold up every word grade queued behind it.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: "Invalid origin" }, { status: 403 });

  try {
    await requireFeature("tcf");
  } catch (error) {
    const known = knownErrorResponse(error);
    if (known) return known;
    throw error;
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }
  const body = BodySchema.safeParse(json);
  if (!body.success) return Response.json({ error: "Invalid body" }, { status: 400 });

  try {
    // Re-checks access and the AI budget; a generation failure already comes back as all-null.
    const items = await generateNotebookReview(body.data.noteIds);
    return Response.json(items);
  } catch (error) {
    return routeErrorResponse(error, { status: 502, message: "Review generation is unavailable", log: "notebook review: generation failed" });
  }
}
