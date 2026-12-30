import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pageFile, PAGE_URL } from '../../src/main/page';
import { isTrustedSender } from '../../src/main/security';

const root = resolve('out/renderer');

describe('interface address', () => {
  it('serves only the built interface', () => {
    expect(pageFile(root, PAGE_URL)?.type).toContain('text/html');
    expect(pageFile(root, 'app://assistant/assets/index.js')?.path).toBe(resolve(root, 'assets/index.js'));
    for (const bad of [
      'app://other/index.html',
      'app://assistant/%2e%2e%2f%2e%2e%2fmain/index.js',
      'app://assistant/..%5c..%5cmain%5cindex.js',
      'app://assistant/data.db',
      'file:///c:/index.html',
    ]) {
      expect(pageFile(root, bad)).toBeUndefined();
    }
  });

  it('is the only sender trusted for IPC', () => {
    expect(isTrustedSender(PAGE_URL, PAGE_URL)).toBe(true);
    expect(isTrustedSender('app://other/index.html', PAGE_URL)).toBe(false);
  });
});
