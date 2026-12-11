/**
 * The message to show for a failed API call. Every API error is Problem Details (RFC 9457, ADR-0018): the text for
 * the user is its `detail`. Without a usable detail, the screen's own default message is shown.
 */
export function getHttpErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: unknown } | null)?.error;
  const detail = (body as { detail?: unknown } | null)?.detail;

  return typeof detail === 'string' && detail.trim().length > 0
    ? detail
    : fallback;
}
