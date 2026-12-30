import { afterEach, describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import {
  buildRobotsConfig,
  buildRootRobotsMetadata,
  getRobotsHeaderValue,
  isDeployedAppEnv,
  isProductionAppEnv,
  resolveAppEnv,
  resolveSiteUrl,
  shouldAllowSearchIndexing,
} from '@/domain/env';
import { proxy } from '@/proxy';

describe('Canonical APP_ENV resolver & SEO policy (#56)', () => {
  describe('resolveAppEnv', () => {
    it('honors explicit APP_ENV values case-insensitively over VERCEL_ENV and NODE_ENV', () => {
      expect(resolveAppEnv({ APP_ENV: 'development', VERCEL_ENV: 'production', NODE_ENV: 'production' })).toBe('development');
      expect(resolveAppEnv({ APP_ENV: 'test', VERCEL_ENV: 'production', NODE_ENV: 'production' })).toBe('test');
      expect(resolveAppEnv({ APP_ENV: 'staging', VERCEL_ENV: 'production', NODE_ENV: 'development' })).toBe('staging');
      expect(resolveAppEnv({ APP_ENV: 'production', VERCEL_ENV: 'preview', NODE_ENV: 'development' })).toBe('production');
      expect(resolveAppEnv({ APP_ENV: '  STAGING  ' })).toBe('staging');
    });

    it('falls back to VERCEL_ENV when APP_ENV is unset or blank', () => {
      expect(resolveAppEnv({ APP_ENV: '', VERCEL_ENV: 'production', NODE_ENV: 'development' })).toBe('production');
      expect(resolveAppEnv({ APP_ENV: '   ', VERCEL_ENV: 'preview', NODE_ENV: 'development' })).toBe('staging');
      expect(resolveAppEnv({ VERCEL_ENV: 'development', NODE_ENV: 'production' })).toBe('development');
    });

    it('falls back to NODE_ENV when APP_ENV and VERCEL_ENV are unset', () => {
      expect(resolveAppEnv({ NODE_ENV: 'production' })).toBe('production');
      expect(resolveAppEnv({ NODE_ENV: 'test' })).toBe('test');
      expect(resolveAppEnv({ NODE_ENV: 'development' })).toBe('development');
      expect(resolveAppEnv({})).toBe('development');
    });

    it('fails closed to production on unrecognized non-empty APP_ENV, VERCEL_ENV, or NODE_ENV', () => {
      expect(resolveAppEnv({ APP_ENV: 'prod' })).toBe('production');
      expect(resolveAppEnv({ APP_ENV: 'stage' })).toBe('production');
      expect(resolveAppEnv({ VERCEL_ENV: 'custom' })).toBe('production');
      expect(resolveAppEnv({ NODE_ENV: 'staging' })).toBe('production');
    });
  });

  describe('environment predicates', () => {
    it('classifies staging and production as deployed environments', () => {
      expect(isDeployedAppEnv({ APP_ENV: 'development' })).toBe(false);
      expect(isDeployedAppEnv({ APP_ENV: 'test' })).toBe(false);
      expect(isDeployedAppEnv({ APP_ENV: 'staging' })).toBe(true);
      expect(isDeployedAppEnv({ APP_ENV: 'production' })).toBe(true);
      expect(isDeployedAppEnv({ VERCEL_ENV: 'preview' })).toBe(true);
      expect(isDeployedAppEnv({ VERCEL_ENV: 'production' })).toBe(true);
    });

    it('only allows search indexing in production', () => {
      expect(isProductionAppEnv({ APP_ENV: 'production' })).toBe(true);
      expect(isProductionAppEnv({ APP_ENV: 'staging' })).toBe(false);
      expect(shouldAllowSearchIndexing({ APP_ENV: 'production' })).toBe(true);
      expect(shouldAllowSearchIndexing({ APP_ENV: 'staging' })).toBe(false);
      expect(shouldAllowSearchIndexing({ APP_ENV: 'test' })).toBe(false);
      expect(shouldAllowSearchIndexing({ APP_ENV: 'development' })).toBe(false);
      expect(shouldAllowSearchIndexing({ VERCEL_ENV: 'preview' })).toBe(false);
    });
  });

  describe('SEO & metadata helpers', () => {
    it('disallows all crawlers and emits noindex whenever APP_ENV !== production', () => {
      for (const env of [
        { APP_ENV: 'staging' },
        { APP_ENV: 'test' },
        { APP_ENV: 'development' },
        { VERCEL_ENV: 'preview' },
      ]) {
        expect(buildRobotsConfig(env)).toEqual({
          rules: {
            userAgent: '*',
            disallow: '/',
          },
        });
        expect(getRobotsHeaderValue(env)).toBe('noindex, nofollow');
        expect(buildRootRobotsMetadata(env)).toEqual({
          index: false,
          follow: false,
        });
      }
    });

    it('allows public indexing and omits noindex in production', () => {
      const prodEnv = { APP_ENV: 'production' };
      expect(buildRobotsConfig(prodEnv)).toEqual({
        rules: {
          userAgent: '*',
          allow: '/',
          disallow: ['/api/', '/admin', '/onboarding'],
        },
      });
      expect(getRobotsHeaderValue(prodEnv)).toBeNull();
      expect(buildRootRobotsMetadata(prodEnv)).toBeUndefined();
    });

    it('resolves metadataBase from NEXT_PUBLIC_SITE_URL with safe local fallback', () => {
      expect(
        resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'https://staging.fragaddict.vercel.app' }).href,
      ).toBe('https://staging.fragaddict.vercel.app/');
      expect(
        resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: '  https://fragaddict.ph/  ' }).href,
      ).toBe('https://fragaddict.ph/');
      expect(resolveSiteUrl({}).href).toBe('http://localhost:3000/');
      expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: '' }).href).toBe('http://localhost:3000/');
      expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'not-a-valid-url' }).href).toBe(
        'http://localhost:3000/',
      );
      expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)' }).href).toBe(
        'http://localhost:3000/',
      );
    });
  });

  describe('runtime proxy & robots.ts integration', () => {
    const originalAppEnv = process.env.APP_ENV;

    afterEach(() => {
      if (originalAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = originalAppEnv;
      }
    });

    it('emits X-Robots-Tag and disallow-all robots.txt in staging and omits noindex in production', () => {
      process.env.APP_ENV = 'staging';
      expect(proxy().headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(robots()).toEqual({
        rules: {
          userAgent: '*',
          disallow: '/',
        },
      });

      process.env.APP_ENV = 'production';
      expect(proxy().headers.get('x-robots-tag')).toBeNull();
      expect(robots()).toEqual({
        rules: {
          userAgent: '*',
          allow: '/',
          disallow: ['/api/', '/admin', '/onboarding'],
        },
      });
    });
  });
});
