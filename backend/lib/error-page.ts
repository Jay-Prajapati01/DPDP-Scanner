export function describeServerFailure(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError" || /timed? ?out/i.test(error.message)) {
      return "A required service took too long to respond. Please try again in a moment.";
    }
    if (/failed to fetch|fetch failed|econnrefused|econnreset|enotfound|etimedout/i.test(error.message)) {
      return "The server could not reach a required service. Check the connection and try again.";
    }
    if (error.name === "ZodError") {
      return "Some submitted information was invalid or incomplete. Review the fields and try again.";
    }
  }
  return "The server encountered an unexpected error while loading this page. Try again; if it keeps happening, contact the QuickDPDP administrator.";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>\"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char] ?? char);
}

export function renderErrorPage(message?: string): string {
  const userMessage = escapeHtml(message ?? "The server encountered an unexpected error while loading this page. Try again; if it keeps happening, contact the QuickDPDP administrator.");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 system-ui, -apple-system, sans-serif; background: #fafafa; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #111; color: #fff; }
      .secondary { background: #fff; color: #111; border-color: #d1d5db; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>This page didn't load</h1>
      <p>${userMessage}</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}
