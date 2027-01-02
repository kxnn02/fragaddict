import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import {
  buildOnboardingRedirectHref,
  buildPostAuthRedirectTarget,
  isReservedCollectorHandle,
  isTestAuthSeamEnabled,
  mapAuthErrorMessage,
  resolveAuthProviderConfig,
  resolveOnboardingRedirectTarget,
  sanitizeCallbackUrl,
  validateCollectorHandle,
} from '@/domain/auth';
import { resolveAuthSecret } from '@/lib/auth';

describe('Collector @handle claim validation', () => {
  it('accepts valid handles and normalizes leading @ and casing', () => {
    expect(validateCollectorHandle('@MikoScent')).toEqual({
      ok: true,
      normalized: 'mikoscent',
    });
    expect(validateCollectorHandle('  jelo.fragcom  ')).toEqual({
      ok: true,
      normalized: 'jelo.fragcom',
    });
    expect(validateCollectorHandle('ph_scent-01')).toEqual({
      ok: true,
      normalized: 'ph_scent-01',
    });
    expect(validateCollectorHandle('abc')).toEqual({
      ok: true,
      normalized: 'abc',
    });
  });

  it('rejects empty, too short, too long, and malformed handles', () => {
    expect(validateCollectorHandle('')).toMatchObject({ ok: false, code: 'required' });
    expect(validateCollectorHandle('  @  ')).toMatchObject({ ok: false, code: 'required' });
    expect(validateCollectorHandle('ab')).toMatchObject({ ok: false, code: 'too_short' });
    expect(validateCollectorHandle('a'.repeat(31))).toMatchObject({
      ok: false,
      code: 'too_long',
    });
    expect(validateCollectorHandle('-badstart')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
    expect(validateCollectorHandle('badend.')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
    expect(validateCollectorHandle('bad..dots')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
    expect(validateCollectorHandle('bad__under')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
    expect(validateCollectorHandle('bad space')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
    expect(validateCollectorHandle('bad/path')).toMatchObject({
      ok: false,
      code: 'invalid_format',
    });
  });

  it('rejects reserved application route handles with BRAND.name inline messages', () => {
    const reservedSamples = [
      'admin',
      'api',
      'ask',
      'auth',
      'catalog',
      'collection',
      'collectors',
      'copilot',
      'discover',
      'fragrances',
      'guide',
      'houses',
      'login',
      'logout',
      'manifest',
      'onboarding',
      'recs',
      'settings',
      'shelf',
      'signup',
    ];

    for (const handle of reservedSamples) {
      expect(isReservedCollectorHandle(handle), `${handle} should be reserved`).toBe(true);
      expect(isReservedCollectorHandle(`@${handle.toUpperCase()}`)).toBe(true);
      const result = validateCollectorHandle(`@${handle}`);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('reserved');
        expect(result.message).toContain(`@${handle}`);
        expect(result.message).toContain(BRAND.name);
        expect(result.message.toLowerCase()).toContain('reserved');
      }
    }
  });
});

describe('Auth provider feature flags', () => {
  it('enables Google only when both client vars exist', () => {
    expect(resolveAuthProviderConfig({})).toEqual({
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(resolveAuthProviderConfig({ GOOGLE_CLIENT_ID: 'only-id' })).toEqual({
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(
      resolveAuthProviderConfig({
        GOOGLE_CLIENT_ID: 'google-id',
        GOOGLE_CLIENT_SECRET: 'google-secret',
      }),
    ).toEqual({
      googleEnabled: true,
      facebookEnabled: false,
    });
  });

  it('keeps Facebook disabled unless ENABLE_FACEBOOK_AUTH="true" and both credentials exist', () => {
    expect(
      resolveAuthProviderConfig({
        FACEBOOK_CLIENT_ID: 'fb-id',
        FACEBOOK_CLIENT_SECRET: 'fb-secret',
      }),
    ).toEqual({
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(
      resolveAuthProviderConfig({
        ENABLE_FACEBOOK_AUTH: 'true',
        FACEBOOK_CLIENT_ID: 'fb-id',
      }),
    ).toEqual({
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(
      resolveAuthProviderConfig({
        ENABLE_FACEBOOK_AUTH: 'true',
        FACEBOOK_CLIENT_ID: 'fb-id',
        FACEBOOK_CLIENT_SECRET: 'fb-secret',
      }),
    ).toEqual({
      googleEnabled: false,
      facebookEnabled: true,
    });
  });
});

describe('Callback URL sanitization, OAuth errors & auth guards', () => {
  it('allows safe relative paths and rejects open redirects or auth loop targets', () => {
    expect(sanitizeCallbackUrl('/collection')).toBe('/collection');
    expect(sanitizeCallbackUrl('/@mikoscent')).toBe('/@mikoscent');
    expect(sanitizeCallbackUrl('/onboarding')).toBe('/onboarding');
    expect(sanitizeCallbackUrl('/fragrances/creed-aventus?tab=reviews')).toBe(
      '/fragrances/creed-aventus?tab=reviews',
    );

    expect(sanitizeCallbackUrl('https://evil.example/phish')).toBe('/collection');
    expect(sanitizeCallbackUrl('//evil.example/phish')).toBe('/collection');
    expect(sanitizeCallbackUrl('/\\evil.example')).toBe('/collection');
    expect(sanitizeCallbackUrl('/login')).toBe('/collection');
    expect(sanitizeCallbackUrl('/login?tab=register')).toBe('/collection');
    expect(sanitizeCallbackUrl('/api/auth/sign-out')).toBe('/collection');
    expect(sanitizeCallbackUrl(undefined, '/@mikoscent')).toBe('/@mikoscent');
  });

  it('routes non-/collection post-auth targets through /collection?next=... so un-onboarded Collectors hit /onboarding', () => {
    expect(buildPostAuthRedirectTarget('/collection')).toBe('/collection');
    expect(buildPostAuthRedirectTarget('/collection?foo=1')).toBe('/collection');
    expect(buildPostAuthRedirectTarget('/shelf')).toBe('/collection');
    expect(buildPostAuthRedirectTarget('/onboarding')).toBe('/onboarding');
    expect(buildPostAuthRedirectTarget('/fragrances/lattafa-khamrah')).toBe(
      '/collection?next=%2Ffragrances%2Flattafa-khamrah',
    );
    expect(buildPostAuthRedirectTarget('https://evil.example/phish')).toBe('/collection');
  });

  it('preserves safe next paths through /onboarding and falls back to /@handle for /collection, /shelf, /onboarding, or unsafe URLs', () => {
    expect(buildOnboardingRedirectHref('/fragrances/lattafa-khamrah')).toBe(
      '/onboarding?next=%2Ffragrances%2Flattafa-khamrah',
    );
    expect(buildOnboardingRedirectHref('/catalog?q=kamrah&dupe=is-dupe')).toBe(
      '/onboarding?next=%2Fcatalog%3Fq%3Dkamrah%26dupe%3Dis-dupe',
    );
    expect(buildOnboardingRedirectHref('/collection')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('/shelf')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('/onboarding')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('https://evil.example/phish')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('//evil.example/phish')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('/login?tab=register')).toBe('/onboarding');
    expect(buildOnboardingRedirectHref('/api/shelf/entries')).toBe('/onboarding');

    expect(
      resolveOnboardingRedirectTarget('mikoscent', '/fragrances/lattafa-khamrah'),
    ).toBe('/fragrances/lattafa-khamrah');
    expect(
      resolveOnboardingRedirectTarget('@MikoScent', '/catalog?q=kamrah'),
    ).toBe('/catalog?q=kamrah');
    expect(resolveOnboardingRedirectTarget('mikoscent', '/collection')).toBe('/@mikoscent');
    expect(resolveOnboardingRedirectTarget('mikoscent', '/shelf')).toBe('/@mikoscent');
    expect(resolveOnboardingRedirectTarget('mikoscent', '/onboarding')).toBe('/@mikoscent');
    expect(
      resolveOnboardingRedirectTarget('mikoscent', 'https://evil.example/phish'),
    ).toBe('/@mikoscent');
    expect(resolveOnboardingRedirectTarget('mikoscent', '//evil.example/phish')).toBe(
      '/@mikoscent',
    );
    expect(resolveOnboardingRedirectTarget('mikoscent', '/login')).toBe('/@mikoscent');
    expect(resolveOnboardingRedirectTarget('mikoscent', '/api/auth/sign-out')).toBe(
      '/@mikoscent',
    );
  });

  it('maps OAuth error codes safely without echoing untrusted query strings', () => {
    expect(mapAuthErrorMessage(undefined)).toBeNull();
    expect(mapAuthErrorMessage('   ')).toBeNull();
    expect(mapAuthErrorMessage('access_denied')).toMatch(/cancelled/i);
    expect(mapAuthErrorMessage('account_not_linked')).toMatch(/another sign-in method/i);
    expect(mapAuthErrorMessage('oauth_account_already_linked')).toMatch(
      /another sign-in method/i,
    );
    expect(mapAuthErrorMessage('state_mismatch')).toMatch(/expired/i);

    const untrusted = '<script>alert(1)</script>';
    const mapped = mapAuthErrorMessage(untrusted);
    expect(mapped).toMatch(/could not be completed/i);
    expect(mapped).not.toContain(untrusted);
  });

  it('fails closed for the test auth seam when disabled, in staging/production, or missing secret', () => {
    expect(isTestAuthSeamEnabled({})).toBe(false);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: '0' })).toBe(false);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: 'true' })).toBe(false);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: '1' })).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: '',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: '   ',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        VERCEL_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        VERCEL_ENV: 'preview',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        APP_ENV: 'staging',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        APP_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        NODE_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
        APP_ENV: 'test',
        NODE_ENV: 'production',
      }),
    ).toBe(true);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
      }),
    ).toBe(true);
  });

  it('requires a >= 32 char BETTER_AUTH_SECRET in staging and production regardless of test flags', () => {
    const validSecret = 'a'.repeat(32);

    expect(() => resolveAuthSecret({ NODE_ENV: 'production' })).toThrow(
      /BETTER_AUTH_SECRET must be set/,
    );
    expect(() => resolveAuthSecret({ APP_ENV: 'staging' })).toThrow(
      /BETTER_AUTH_SECRET must be set/,
    );
    expect(() => resolveAuthSecret({ VERCEL_ENV: 'preview' })).toThrow(
      /BETTER_AUTH_SECRET must be set/,
    );
    expect(() =>
      resolveAuthSecret({ NODE_ENV: 'production', BETTER_AUTH_SECRET: 'too-short' }),
    ).toThrow(/at least 32 characters/);
    expect(() =>
      resolveAuthSecret({ APP_ENV: 'staging', BETTER_AUTH_SECRET: 'too-short' }),
    ).toThrow(/at least 32 characters/);
    expect(() =>
      resolveAuthSecret({
        VERCEL_ENV: 'production',
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
      }),
    ).toThrow(/BETTER_AUTH_SECRET must be set/);
    expect(() =>
      resolveAuthSecret({
        APP_ENV: 'staging',
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
      }),
    ).toThrow(/BETTER_AUTH_SECRET must be set/);
    expect(() =>
      resolveAuthSecret({
        NODE_ENV: 'production',
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
      }),
    ).toThrow(/BETTER_AUTH_SECRET must be set/);

    expect(
      resolveAuthSecret({ NODE_ENV: 'production', BETTER_AUTH_SECRET: validSecret }),
    ).toBe(validSecret);
    expect(
      resolveAuthSecret({ APP_ENV: 'staging', BETTER_AUTH_SECRET: validSecret }),
    ).toBe(validSecret);
    expect(
      resolveAuthSecret({
        APP_ENV: 'test',
        NODE_ENV: 'production',
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        FRAGADDICT_TEST_AUTH_SECRET: 'local-seam-secret',
      }).length,
    ).toBeGreaterThanOrEqual(32);
    expect(resolveAuthSecret({ NODE_ENV: 'development' }).length).toBeGreaterThanOrEqual(32);
  });
});
