import type { Metadata, MetadataRoute } from 'next';

/**
 * Canonical, platform-agnostic runtime environment resolver (#56, ADR-0007).
 *
 * All runtime security guards (test auth seam, local R2 storage stub, AI Copilot
 * mock, deterministic embedding fallback, and BETTER_AUTH_SECRET length checks)
 * plus Staging SEO isolation must route through this module instead of inspecting
 * `VERCEL_ENV` directly.
 */
export const APP_ENVS = ['development', 'test', 'staging', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const APP_ENV_SET: ReadonlySet<string> = new Set(APP_ENVS);
const DEFAULT_LOCAL_SITE_URL = 'http://localhost:3000';

export function resolveAppEnv(
  env: Record<string, string | undefined> = process.env,
): AppEnv {
  const explicit = env.APP_ENV?.trim().toLowerCase();
  if (explicit) {
    if (APP_ENV_SET.has(explicit)) {
      return explicit as AppEnv;
    }
    // Fail closed on unrecognized non-empty APP_ENV values.
    return 'production';
  }

  const vercelEnv = env.VERCEL_ENV?.trim().toLowerCase();
  if (vercelEnv) {
    if (vercelEnv === 'production') return 'production';
    if (vercelEnv === 'preview') return 'staging';
    if (vercelEnv === 'development') return 'development';
    return 'production';
  }

  const nodeEnv = env.NODE_ENV?.trim().toLowerCase();
  if (!nodeEnv || nodeEnv === 'development') return 'development';
  if (nodeEnv === 'test') return 'test';
  if (nodeEnv === 'production') return 'production';

  return 'production';
}

/**
 * Returns true in persistent deployed environments (`staging` and `production`)
 * where all test seams, mock fallbacks, and weak secrets must fail closed.
 */
export function isDeployedAppEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const appEnv = resolveAppEnv(env);
  return appEnv === 'staging' || appEnv === 'production';
}

export function isProductionAppEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveAppEnv(env) === 'production';
}

export function shouldAllowSearchIndexing(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isProductionAppEnv(env);
}

/**
 * Resolves the canonical site origin for Next.js `metadataBase` from
 * `NEXT_PUBLIC_SITE_URL`, safely falling back to `http://localhost:3000`.
 */
export function resolveSiteUrl(
  env: Record<string, string | undefined> = process.env,
): URL {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed;
      }
    } catch {
      // Fall back safely below.
    }
  }
  return new URL(DEFAULT_LOCAL_SITE_URL);
}

export function buildRobotsConfig(
  env: Record<string, string | undefined> = process.env,
): MetadataRoute.Robots {
  if (shouldAllowSearchIndexing(env)) {
    return {
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/admin', '/onboarding'],
      },
    };
  }

  return {
    rules: {
      userAgent: '*',
      disallow: '/',
    },
  };
}

export function getRobotsHeaderValue(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return shouldAllowSearchIndexing(env) ? null : 'noindex, nofollow';
}

export function buildRootRobotsMetadata(
  env: Record<string, string | undefined> = process.env,
): Metadata['robots'] {
  if (shouldAllowSearchIndexing(env)) {
    return undefined;
  }
  return {
    index: false,
    follow: false,
  };
}
