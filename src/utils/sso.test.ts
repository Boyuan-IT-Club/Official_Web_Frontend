import { buildUnifiedLoginUrl, isTrustedOrigin, resolveSafeRedirect } from './sso';

describe('sso redirect validation', () => {
  test('accepts trusted business origins and preserves query/hash', () => {
    const admin = resolveSafeRedirect(
      'https://admin.boyuan.club/evaluation/3/12?tab=score#row-5',
      '/main/dashboard',
      'https://official.boyuan.club',
    );
    expect(admin).toEqual({
      url: 'https://admin.boyuan.club/evaluation/3/12?tab=score#row-5',
      external: true,
      rejected: false,
    });

    const wb = resolveSafeRedirect(
      'https://workbench.boyuan.club/tickets/42?view=detail',
      '/main/dashboard',
      'https://official.boyuan.club',
    );
    expect(wb).toEqual({
      url: 'https://workbench.boyuan.club/tickets/42?view=detail',
      external: true,
      rejected: false,
    });

    const local = resolveSafeRedirect(
      'http://localhost:5173/tickets/7?from=mail',
      '/main/dashboard',
      'http://localhost:3000',
    );
    expect(local).toEqual({
      url: 'http://localhost:5173/tickets/7?from=mail',
      external: true,
      rejected: false,
    });
  });

  test('accepts same-origin relative path with query', () => {
    const res = resolveSafeRedirect(
      '/main/interview-appointment?cycleId=5',
      '/main/dashboard',
      'https://official.boyuan.club',
    );
    expect(res).toEqual({
      url: '/main/interview-appointment?cycleId=5',
      external: false,
      rejected: false,
    });
  });

  test('rejects untrusted origins, protocol injection, userinfo spoofing and login loops', () => {
    const badCases = [
      'https://evil.com/phish',
      'https://official.boyuan.club.evil.com/main',
      'https://official.boyuan.club@evil.com/main',
      '//evil.com/main',
      '/\\evil.com',
      'javascript:alert(1)',
      'https://admin.boyuan.club/login',
      '/login?redirect=/manage',
    ];
    for (const bad of badCases) {
      const res = resolveSafeRedirect(bad, '/main/dashboard', 'https://official.boyuan.club');
      expect(res).toEqual({
        url: '/main/dashboard',
        external: false,
        rejected: true,
      });
    }
  });

  test('isTrustedOrigin checks whitelist strictly', () => {
    expect(isTrustedOrigin('https://official.boyuan.club')).toBe(true);
    expect(isTrustedOrigin('http://localhost:3001')).toBe(true);
    expect(isTrustedOrigin('https://evil.com')).toBe(false);
  });

  test('buildUnifiedLoginUrl encodes redirect and prompt flag', () => {
    const url = buildUnifiedLoginUrl('http://localhost:3001/evaluation/1/2?a=1', { promptLogin: true });
    expect(url).toContain('/login?');
    expect(url).toContain('redirect=' + encodeURIComponent('http://localhost:3001/evaluation/1/2?a=1'));
    expect(url).toContain('prompt=login');
  });
});
