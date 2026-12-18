// Small shared helper functions used across backend routes and services.

export interface HttpError extends Error {
  statusCode: number;
  code: string;
}

/**
 * Creates an Error with an HTTP status code (like 400, 412, 502) and a short error code.
 * Our global error handler in app.ts reads these two fields when sending the JSON response.
 */
export function createHttpError(message: string, statusCode: number, code: string): HttpError {
  const err = new Error(message) as HttpError;
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

/**
 * Hides any ?key=... or ?api_key=... values inside URLs or error messages
 * so secrets are never accidentally printed to logs or returned to the frontend.
 */
export function redactSecrets(input: string): string {
  return String(input || '').replace(/([?&](?:api_key|key)=)[^&\s"']+/gi, '$1[REDACTED]');
}

/**
 * Safely parses a URL parameter like req.params.id into a positive whole number.
 * Returns null if the value is missing, negative, zero, or not an integer.
 */
export function parsePositiveId(raw: unknown): number | null {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}
