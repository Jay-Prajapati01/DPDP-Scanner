type ErrorShape = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
  issues?: unknown;
  cause?: unknown;
};

/** Convert transport, framework and validation exceptions into concise UI copy. */
export function getUserErrorMessage(error: unknown, fallback = "The request could not be completed. Please try again."): string {
  if (error && typeof error === "object") {
    const value = error as ErrorShape;
    const issues = Array.isArray(value.issues) ? value.issues : null;
    if (issues?.length) {
      const first = issues[0] as { path?: unknown; message?: unknown };
      const path = Array.isArray(first.path) ? first.path.filter((part) => typeof part === "string" || typeof part === "number").join(" → ") : "";
      const detail = typeof first.message === "string" ? first.message : "Check the entered values.";
      return path ? `${path}: ${detail}` : detail;
    }

    const status = typeof value.statusCode === "number" ? value.statusCode : value.status;
    if (typeof status === "number") return messageForStatus(status, fallback);

    if (value.name === "AbortError" || value.name === "TimeoutError") {
      return "The request took too long to respond. Check the provider or website and try again.";
    }
    if (typeof value.message === "string") return cleanMessage(value.message, fallback);
  }
  if (typeof error === "string") return cleanMessage(error, fallback);
  return fallback;
}

function cleanMessage(raw: string, fallback: string): string {
  const message = raw.trim();
  if (!message) return fallback;
  if (/failed to fetch|fetch failed|networkerror|network request failed|econnrefused|econnreset|enotfound|etimedout/i.test(message)) {
    return "Could not reach the server or selected provider. Check your connection and provider settings, then try again.";
  }
  if (/aborterror|timed? ?out|timeout/i.test(message)) {
    return "The request took too long to respond. Check the provider or website and try again.";
  }
  if (/too many requests|rate.?limit|http 429/i.test(message)) {
    return "The service is receiving requests too quickly. Wait a moment and try again.";
  }
  if (/http 401|unauthorized|invalid credentials/i.test(message)) {
    return "The service rejected the credentials. Check the API key or sign in again.";
  }
  if (/http 403|forbidden|access denied/i.test(message)) {
    return "The service denied access. Check the account permissions and provider settings.";
  }
  if (/http 404|not found/i.test(message) && /model|endpoint|provider|route/i.test(message)) {
    return "The selected provider endpoint or model was not found. Check its base URL and model ID.";
  }
  if (/http ?5\d\d|internal server error|\bHTTPError\b|\[GET\].*500|\[POST\].*500/i.test(message) || /\bat\s+.*\.(?:ts|tsx|js):\d+/i.test(message)) {
    return fallback;
  }
  return message.length > 300 ? `${message.slice(0, 297)}…` : message;
}

function messageForStatus(status: number, fallback: string): string {
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "You do not have permission to do that. Sign in with an authorized account.";
  if (status === 404) return "That page or service could not be found. Check the address and try again.";
  if (status === 408 || status === 504) return "The request took too long to respond. Please try again.";
  if (status === 429) return "The service is receiving requests too quickly. Wait a moment and try again.";
  if (status >= 500) return fallback;
  return fallback;
}
