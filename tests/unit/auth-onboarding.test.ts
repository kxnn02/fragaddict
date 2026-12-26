import { describe, expect, it } from 'vitest';
import {
  isReservedCollectorHandle,
  isTestAuthSeamEnabled,
  resolveAuthProviderConfig,
  sanitizeCallbackUrl,
  validateCollectorHandle,
} from '@/domain/auth';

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

  it('rejects reserved application route handles with clear inline messages', () => {
    const reservedSamples = [
      'admin',
      'api',
      'auth',
      'catalog',
      'collectors',
      'copilot',
      'discover',
      'fragrances',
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
        expect(result.message.toLowerCase()).toContain('reserved');
      }
    }
  });
});

describe('Auth provider feature flags', () => {
  it('enables email by default and enables Google only when both client vars exist', () => {
    expect(resolveAuthProviderConfig({})).toEqual({
      emailEnabled: true,
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(resolveAuthProviderConfig({ GOOGLE_CLIENT_ID: 'only-id' })).toEqual({
      emailEnabled: true,
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(
      resolveAuthProviderConfig({
        GOOGLE_CLIENT_ID: 'google-id',
        GOOGLE_CLIENT_SECRET: 'google-secret',
      }),
    ).toEqual({
      emailEnabled: true,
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
      emailEnabled: true,
      googleEnabled: false,
      facebookEnabled: false,
    });

    expect(
      resolveAuthProviderConfig({
        ENABLE_FACEBOOK_AUTH: 'true',
        FACEBOOK_CLIENT_ID: 'fb-id',
      }),
    ).toEqual({
      emailEnabled: true,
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
      emailEnabled: true,
      googleEnabled: false,
      facebookEnabled: true,
    });
  });
});

describe('Callback URL sanitization & test auth seam guard', () => {
  it('allows safe relative paths and rejects open redirects or auth loop targets', () => {
    expect(sanitizeCallbackUrl('/shelf')).toBe('/shelf');
    expect(sanitizeCallbackUrl('/@mikoscent')).toBe('/@mikoscent');
    expect(sanitizeCallbackUrl('/onboarding')).toBe('/onboarding');
    expect(sanitizeCallbackUrl('/fragrances/creed-aventus?tab=reviews')).toBe(
      '/fragrances/creed-aventus?tab=reviews',
    );

    expect(sanitizeCallbackUrl('https://evil.example/phish')).toBe('/shelf');
    expect(sanitizeCallbackUrl('//evil.example/phish')).toBe('/shelf');
    expect(sanitizeCallbackUrl('/\\evil.example')).toBe('/shelf');
    expect(sanitizeCallbackUrl('/login')).toBe('/shelf');
    expect(sanitizeCallbackUrl('/login?tab=register')).toBe('/shelf');
    expect(sanitizeCallbackUrl('/api/auth/sign-out')).toBe('/shelf');
    expect(sanitizeCallbackUrl(undefined, '/@mikoscent')).toBe('/@mikoscent');
  });

  it('strictly disables the test auth seam by default and in Vercel production', () => {
    expect(isTestAuthSeamEnabled({})).toBe(false);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: '0' })).toBe(false);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: 'true' })).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        VERCEL_ENV: 'production',
      }),
    ).toBe(false);
    expect(
      isTestAuthSeamEnabled({
        FRAGADDICT_TEST_AUTH_ENABLED: '1',
        VERCEL_ENV: 'preview',
      }),
    ).toBe(true);
    expect(isTestAuthSeamEnabled({ FRAGADDICT_TEST_AUTH_ENABLED: '1' })).toBe(true);
  });
});
