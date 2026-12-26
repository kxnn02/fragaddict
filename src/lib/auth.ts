import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { BRAND } from '@/config/brand';
import { getDb } from '@/db';
import { account, session, user, verification } from '@/db/schema';
import {
  isTestAuthSeamEnabled,
  resolveAuthProviderConfig,
  type AuthProviderFlags,
} from '@/domain/auth';

const LOCAL_DEV_FALLBACK_SECRET =
  'fragaddict-local-dev-only-secret-change-in-production-32b';
const MIN_AUTH_SECRET_LENGTH = 32;

export function resolveAuthSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.BETTER_AUTH_SECRET?.trim();
  const isProd = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
  const requireProdSecret = isProd && !isTestAuthSeamEnabled(env);

  if (configured) {
    if (requireProdSecret && configured.length < MIN_AUTH_SECRET_LENGTH) {
      throw new Error(
        'BETTER_AUTH_SECRET must be at least 32 characters in production.',
      );
    }
    return configured;
  }

  if (requireProdSecret) {
    throw new Error(
      'BETTER_AUTH_SECRET must be set in production (at least 32 random characters).',
    );
  }

  return LOCAL_DEV_FALLBACK_SECRET;
}

function resolveBaseUrl(): string {
  return (
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    'http://localhost:3000'
  );
}

function resolveTrustedOrigins(baseURL: string): string[] {
  const origins = new Set<string>([baseURL]);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    origins.add(siteUrl);
  }

  if (process.env.NODE_ENV !== 'production' || isTestAuthSeamEnabled()) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:3100');
    origins.add('http://127.0.0.1:3100');
    origins.add('http://127.0.0.1:3101');
  }

  return Array.from(origins);
}

function createAuth() {
  const baseURL = resolveBaseUrl();
  const flags = resolveAuthProviderConfig(process.env);
  const socialProviders: {
    google?: { clientId: string; clientSecret: string };
    facebook?: { clientId: string; clientSecret: string };
  } = {};

  if (flags.googleEnabled) {
    socialProviders.google = {
      clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    };
  }

  if (flags.facebookEnabled) {
    socialProviders.facebook = {
      clientId: process.env.FACEBOOK_CLIENT_ID!.trim(),
      clientSecret: process.env.FACEBOOK_CLIENT_SECRET!.trim(),
    };
  }

  return betterAuth({
    appName: BRAND.name,
    baseURL,
    secret: resolveAuthSecret(),
    trustedOrigins: resolveTrustedOrigins(baseURL),
    database: drizzleAdapter(getDb(), {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders,
    rateLimit: isTestAuthSeamEnabled() ? { enabled: false } : undefined,
    advanced: {
      useSecureCookies: baseURL.startsWith('https://'),
    },
    plugins: [nextCookies()],
  });
}

type AppAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & {
  __fragaddictAuth?: AppAuth;
};

export function getAuth(): AppAuth {
  if (!globalForAuth.__fragaddictAuth) {
    globalForAuth.__fragaddictAuth = createAuth();
  }
  return globalForAuth.__fragaddictAuth;
}

export function getAuthProviderFlags(): AuthProviderFlags {
  return resolveAuthProviderConfig(process.env);
}
