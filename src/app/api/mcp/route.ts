import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolveConnectorUser } from "@/lib/vocabulary/connector/auth";
import { createSundewServer } from "@/lib/vocabulary/connector/server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Remote MCP server for the vocabulary decks and speaking practice, called by Claude's servers. Stateless: each
 * request gets its own server and a plain JSON answer. Next.js answers GET and DELETE with
 * 405, which tells clients there is no event stream or session.
 */
export async function POST(request: Request) {
  const userId = await resolveConnectorUser(request);
  if (!userId) return new Response(null, { status: 401 });

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createSundewServer(userId).connect(transport);
  const response = await transport.handleRequest(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
