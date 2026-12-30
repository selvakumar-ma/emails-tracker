import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../csp';

describe('content security policy', () => {
  it('allows no inline script, eval or network in the built app', () => {
    const policy = contentSecurityPolicy(false);
    expect(policy).not.toContain('unsafe');
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("default-src 'none'");
  });

  it('lets the web build reach its backend and nothing else', () => {
    expect(contentSecurityPolicy(false, 'https://api.example')).toContain("connect-src https://api.example;");
  });
});
