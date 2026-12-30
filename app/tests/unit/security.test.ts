import { describe, expect, it } from 'vitest';
import { isAllowedExternalUrl, isTrustedSender, secureWebPreferences, hasDebugSwitch } from '../../src/main/security';
import { contentSecurityPolicy } from '../../src/shared/csp';

describe('window settings', () => {
  it('isolates the interface from Node', () => {
    expect(secureWebPreferences('p.js', true)).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: false,
    });
  });
});

describe('external links', () => {
  it('allows Gmail over HTTPS', () => {
    expect(isAllowedExternalUrl('https://mail.google.com/mail/u/0/#inbox')).toBe(true);
  });

  it.each([
    'http://mail.google.com/',
    'https://mail.google.com.evil.test/',
    'https://evil.test/?https://mail.google.com',
    'https://user@mail.google.com/',
    'https://mail.google.com:8443/',
    'javascript:alert(1)',
    'file:///C:/Windows/win.ini',
    'not a url',
  ])('blocks %s', (url) => {
    expect(isAllowedExternalUrl(url)).toBe(false);
  });
});

describe('IPC sender', () => {
  const appUrl = 'file:///C:/app/out/renderer/index.html';

  it('accepts the app page', () => {
    expect(isTrustedSender(`${appUrl}#settings`, appUrl)).toBe(true);
  });

  it('ignores the case of the drive letter', () => {
    expect(isTrustedSender(appUrl, appUrl.replace('C:', 'c:'))).toBe(true);
  });

  it.each(['file:///C:/other.html', 'https://evil.test/', ''])('rejects "%s"', (url) => {
    expect(isTrustedSender(url, appUrl)).toBe(false);
  });
});

describe('content security policy', () => {
  it('allows no inline script, eval or network in the built app', () => {
    const policy = contentSecurityPolicy(false);
    expect(policy).not.toContain('unsafe');
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("default-src 'none'");
  });
});

describe('debug switches', () => {
  const none = (): boolean => false;

  it('are recognised with every prefix Windows accepts', () => {
    for (const arg of [
      '--remote-debugging-port=9222',
      '-remote-debugging-port=9222',
      '/remote-debugging-port=9222',
      ' --Remote-Debugging-Pipe',
      '--inspect-brk',
      '/inspect',
    ]) {
      expect(hasDebugSwitch(['app.exe', arg], none), arg).toBe(true);
    }
    expect(hasDebugSwitch(['app.exe', '--hidden', 'C:/inspect/file'], none)).toBe(false);
  });

  it('are recognised when only Chromium saw them', () => {
    expect(hasDebugSwitch(['app.exe'], (name) => name === 'remote-debugging-port')).toBe(true);
  });
});
