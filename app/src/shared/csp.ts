/** Development needs inline scripts and a websocket for hot reload. The built app gets neither. */
export function contentSecurityPolicy(isDev: boolean): string {
  return [
    "default-src 'none'",
    isDev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    isDev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    isDev ? "connect-src 'self' ws://localhost:*" : "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
}
