/** An error as text for the log. Cloudflare's log showed only where an error happened, never its message. */
export function why(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause === undefined ? '' : ` (because: ${why(error.cause)})`;
  const where = error.stack?.split('\n').find((line) => line.trim().startsWith('at '))?.trim() ?? '';
  return `${error.name}: ${error.message}${cause} ${where}`.trim();
}
