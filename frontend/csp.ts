/** The desktop build connects to nothing; the web build only to its own backend. */
function connectSrc(isDev: boolean, apiOrigin?: string): string {
  const sources = [...(isDev ? ["'self'", 'ws://localhost:*'] : []), ...(apiOrigin ? [apiOrigin] : [])];
  return `connect-src ${sources.join(' ') || "'none'"}`;
}

/** Development needs inline scripts and a websocket for hot reload. The built app gets neither. */
export function contentSecurityPolicy(isDev: boolean, apiOrigin?: string): string {
  return [
    "default-src 'none'",
    isDev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    isDev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    connectSrc(isDev, apiOrigin),
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
}
