import "server-only";

import { AuthenticationError } from "@/lib/auth/session";
import { USER_ERROR_MESSAGES, UserFacingError, type UserErrorCode } from "@/lib/user-error";

/** HTTP status per code. A Record, so adding a code without a status fails to compile. */
const USER_ERROR_STATUS: Record<UserErrorCode, number> = {
  AI_DAILY_LIMIT: 429,
  GUEST_USER_AI_DAILY_LIMIT: 429,
  GUEST_AI_DAILY_LIMIT: 429,
  FEATURE_LOCKED: 403,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  AUTH_MISCONFIGURED: 503,
  UNDO_EXPIRED: 409,
  SCRIPT_EMPTY: 400,
  SCRIPT_TOO_LONG: 400,
  ESSAY_TOO_LONG: 400,
  INVALID_RECORDING: 400,
  SPEAKING_UNAVAILABLE: 503,
  SPEAKING_BUSY: 409,
  SPEAKING_REQUEST_REUSED: 409,
  SPEAKING_LIMIT: 429,
  SPEAKING_AT_CAPACITY: 503,
  SPEAKING_BUDGET: 429,
  SPEAKING_NOT_ACTIVE: 409,
  SPEAKING_TIME_EXPIRED: 409,
  COACH_ENTRY_EMPTY: 400,
  COACH_ENTRY_TOO_LONG: 400,
  COACH_ARTICLE_FULL: 409,
};

/** `{ code, error }` for an AuthenticationError or UserFacingError; null for anything else. */
export function knownErrorResponse(error: unknown, init?: ResponseInit): Response | null {
  if (!(error instanceof AuthenticationError || error instanceof UserFacingError)) return null;
  const { code } = error;
  return Response.json({ code, error: USER_ERROR_MESSAGES[code] }, { ...init, status: USER_ERROR_STATUS[code] });
}

/**
 * Every route handler's catch-all. Known errors keep their code and text; anything else is
 * logged and answered with the caller's generic text, never the thrown message, which can
 * carry database, storage or provider details.
 */
export function routeErrorResponse(
  error: unknown,
  fallback: { status: number; message: string; log: string },
  init?: ResponseInit,
): Response {
  const known = knownErrorResponse(error, init);
  if (known) return known;
  console.error(`[${fallback.log}]`, error);
  return Response.json({ error: fallback.message }, { ...init, status: fallback.status });
}
