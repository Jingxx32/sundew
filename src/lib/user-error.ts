/**
 * Errors a user should understand, thrown from server code and shown on the client.
 *
 * In production Next replaces a thrown error's message with a generic one, but it keeps an
 * error's own `digest`. So the code travels in the digest and the client maps it back to text.
 * Imported by server actions and client components alike: no server-only code here.
 */

/**
 * A page loaded before a deploy calls server actions the new deployment no longer has. Next
 * throws its UnrecognizedActionError then; matched by name because `unstable_isUnrecognizedActionError`
 * may only be imported by client components, and this module is shared with server code.
 */
const isStalePageError = (error: unknown) => error instanceof Error && error.name === "UnrecognizedActionError";

export const STALE_PAGE_MESSAGE = "Sundew was updated since this page opened. Refresh the page and try again.";

export const USER_ERROR_MESSAGES = {
  AI_DAILY_LIMIT: "You've reached today's AI limit for this account. It resets within 24 hours.",
  GUEST_USER_AI_DAILY_LIMIT: "You've reached today's AI limit ($0.50/day) for this demo account. It resets at 00:00 UTC — sign in with an invite code for a full account.",
  GUEST_AI_DAILY_LIMIT: "Today's shared guest AI budget ($2/day) has been reached. It resets at 00:00 UTC — sign in with an invite code for your own quota.",
  FEATURE_LOCKED: "This feature is for members only.",
  UNAUTHENTICATED: "Your session has ended. Sign in again to continue.",
  FORBIDDEN: "You don't have access to this.",
  AUTH_MISCONFIGURED: "Sign-in is temporarily unavailable. Try again later.",
  UNDO_EXPIRED: "Too late to undo. Remove the word from the notebook instead.",
  SCRIPT_EMPTY: "Write at least one sentence before saving.",
  SCRIPT_TOO_LONG: "That script is too long. Keep it under 5,000 characters.",
  ESSAY_TOO_LONG: "That response is too long. Keep it under 10,000 characters.",
} as const;

export type UserErrorCode = keyof typeof USER_ERROR_MESSAGES;

const DIGEST_PREFIX = "sundew:";

export function userErrorDigest(code: UserErrorCode): string {
  return `${DIGEST_PREFIX}${code}`;
}

export class UserFacingError extends Error {
  readonly code: UserErrorCode;
  readonly digest: string;

  constructor(code: UserErrorCode) {
    super(USER_ERROR_MESSAGES[code]);
    this.name = "UserFacingError";
    this.code = code;
    this.digest = userErrorDigest(code);
  }
}

/** The code carried by an error caught on the client, or null for any other error. */
export function userErrorCode(error: unknown): UserErrorCode | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string" || !digest.startsWith(DIGEST_PREFIX)) return null;
  const code = digest.slice(DIGEST_PREFIX.length);
  return Object.hasOwn(USER_ERROR_MESSAGES, code) ? (code as UserErrorCode) : null;
}

/**
 * Text for an error caught from a server action: ours by code; a refresh hint when the page is
 * older than the deployment; in development the raw message, which helps debugging; otherwise
 * the caller's fallback.
 */
export function userErrorMessage(error: unknown, fallback: string): string {
  if (isStalePageError(error)) return STALE_PAGE_MESSAGE;
  const code = userErrorCode(error);
  if (code) return USER_ERROR_MESSAGES[code];
  if (process.env.NODE_ENV !== "production" && error instanceof Error && error.message) return error.message;
  return fallback;
}
