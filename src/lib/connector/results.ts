import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** What the connector's tools answer with (`/api/mcp`). */

export function json(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function failed(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** The library sends a thrown message to the chat, and a database error carries its query. */
export async function guarded(task: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await task();
  } catch (error) {
    console.error("[connector]", error);
    return failed("Sundew could not be reached. Try again in a moment.");
  }
}
