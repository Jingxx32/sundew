import { hasBearerSecret } from "@/lib/auth/bearer";

type Env = Record<string, string | undefined>;

/**
 * The user a connector request acts as, or null. For now one private key stands for one user;
 * opening the connector to others means replacing this body with an OAuth token lookup.
 */
export async function resolveConnectorUser(request: Request, env: Env = process.env): Promise<string | null> {
  const { VOCAB_CONNECTOR_KEY: key, VOCAB_CONNECTOR_USER_ID: userId } = env;
  if (!key || !userId) return null;
  return hasBearerSecret(request, key) ? userId : null;
}

/** Whether practice with Claude is set up for this user, so their pages can offer it. */
export function hasConnector(userId: string, env: Env = process.env): boolean {
  return Boolean(env.VOCAB_CONNECTOR_KEY) && env.VOCAB_CONNECTOR_USER_ID === userId;
}
