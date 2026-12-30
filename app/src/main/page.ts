import { extname, join, resolve, sep } from 'node:path';

/** The app's own address for its interface, so that it needs no file access from the page. */
export const PAGE_SCHEME = 'app';
export const PAGE_URL = `${PAGE_SCHEME}://assistant/index.html`;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

/** The file and content type for a request, or undefined for anything outside the built interface. */
export function pageFile(root: string, requestUrl: string): { path: string; type: string } | undefined {
  let url: URL;
  let relative: string;
  try {
    url = new URL(requestUrl);
    relative = decodeURIComponent(url.pathname);
  } catch {
    return undefined;
  }
  if (url.protocol !== `${PAGE_SCHEME}:` || url.host !== 'assistant') return undefined;
  const path = resolve(join(root, relative));
  const type = TYPES[extname(path)];
  return type && path.startsWith(resolve(root) + sep) ? { path, type } : undefined;
}
