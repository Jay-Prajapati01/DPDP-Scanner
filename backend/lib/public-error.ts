/** Keep low-level server/provider details out of the client while making known failures actionable. */
export function explainBackendError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const text = error.message;
  if (error.name === "AbortError" || error.name === "TimeoutError" || /timed? ?out/i.test(text)) {
    return "The selected service took too long to respond. Check its status and try again.";
  }
  if (/failed to fetch|fetch failed|econnrefused|econnreset|enotfound|etimedout/i.test(text)) {
    return "The server could not reach the selected provider. Check the provider URL, server connection, and try again.";
  }
  if (/SQLITE_BUSY|database is locked/i.test(text)) {
    return "The local database is busy processing another request. Wait a moment and try again.";
  }
  if (/SQLITE_READONLY|readonly database/i.test(text)) {
    return "The local database is read-only. Check that the backend data folder is writable.";
  }
  return fallback;
}
