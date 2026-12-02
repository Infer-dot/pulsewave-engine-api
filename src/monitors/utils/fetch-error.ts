/**
 * Extracts underlying network error codes (e.g. ETIMEDOUT, ECONNREFUSED, ENOTFOUND)
 * from Node's undici fetch errors and AggregateError causes for actionable logs and alerts.
 */
export function formatFetchError(
  error: unknown,
  fallbackMessage: string,
): string {
  const err = error as {
    message?: string;
    cause?: {
      code?: string;
      message?: string;
      errors?: Array<{ code?: string; message?: string }>;
    };
  };

  const baseMessage = err?.message || fallbackMessage;
  const cause = err?.cause;

  if (!cause) {
    return baseMessage;
  }

  if (Array.isArray(cause.errors) && cause.errors.length > 0) {
    const details = [
      ...new Set(
        cause.errors
          .map((inner) => inner.code || inner.message)
          .filter((val): val is string => Boolean(val)),
      ),
    ];

    return details.length > 0
      ? `${baseMessage}: ${details.join(', ')}`
      : baseMessage;
  }

  const causeDetail = cause.code || cause.message;
  return causeDetail ? `${baseMessage}: ${causeDetail}` : baseMessage;
}
