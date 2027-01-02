import { z } from 'zod';
import { BRAND } from '@/config/brand';
import { isDeployedAppEnv } from '@/domain/env';
import { formatCollectorHandle, normalizeCollectorHandle } from '@/domain/shelf';

/**
 * Reserved lowercase slugs that cannot be claimed as `/@[handle]` Collector handles
 * because they collide with application routes, APIs, auth endpoints, or system names.
 */
export const RESERVED_COLLECTOR_HANDLES: ReadonlySet<string> = new Set([
  'about',
  'account',
  'accounts',
  'admin',
  'api',
  'app',
  'ask',
  'auth',
  'brand',
  'catalog',
  'collection',
  'collections',
  'collector',
  'collectors',
  'contact',
  'copilot',
  'discover',
  'explore',
  'faq',
  'fragaddict',
  BRAND.name.toLowerCase(),
  BRAND.shortName.toLowerCase(),
  'fragrance',
  'fragrances',
  'guide',
  'help',
  'home',
  'house',
  'houses',
  'legal',
  'login',
  'logout',
  'manifest',
  'me',
  'mod',
  'moderation',
  'moderator',
  'new',
  'notifications',
  'onboarding',
  'opengraph-image',
  'privacy',
  'profile',
  'rec',
  'recs',
  'register',
  'review',
  'reviews',
  'robots',
  'root',
  'search',
  'settings',
  'shelf',
  'shelves',
  'signin',
  'signout',
  'signup',
  'sitemap',
  'staff',
  'static',
  'status',
  'submit',
  'support',
  'system',
  'terms',
  'test',
  'user',
  'users',
  'verify',
]);

const CLAIMABLE_HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/;
const CONSECUTIVE_PUNCTUATION_PATTERN = /[._-]{2}/;

export type HandleValidationErrorCode =
  | 'required'
  | 'too_short'
  | 'too_long'
  | 'invalid_format'
  | 'reserved';

export type HandleValidationResult =
  | { ok: true; normalized: string }
  | {
      ok: false;
      normalized: string;
      code: HandleValidationErrorCode;
      message: string;
    };

export function isReservedCollectorHandle(raw: string): boolean {
  return RESERVED_COLLECTOR_HANDLES.has(normalizeCollectorHandle(raw));
}

export function validateCollectorHandle(raw: string): HandleValidationResult {
  const normalized = normalizeCollectorHandle(raw);

  if (!normalized) {
    return {
      ok: false,
      normalized,
      code: 'required',
      message: 'Choose a @handle to create your Shelf.',
    };
  }

  if (normalized.length < 3) {
    return {
      ok: false,
      normalized,
      code: 'too_short',
      message: 'Handles must be at least 3 characters long.',
    };
  }

  if (normalized.length > 30) {
    return {
      ok: false,
      normalized,
      code: 'too_long',
      message: 'Handles must be 30 characters or fewer.',
    };
  }

  if (
    !CLAIMABLE_HANDLE_PATTERN.test(normalized) ||
    CONSECUTIVE_PUNCTUATION_PATTERN.test(normalized)
  ) {
    return {
      ok: false,
      normalized,
      code: 'invalid_format',
      message:
        'Use lowercase letters, numbers, dots, underscores, or hyphens. Start and end with a letter or number, with no repeated punctuation.',
    };
  }

  if (RESERVED_COLLECTOR_HANDLES.has(normalized)) {
    return {
      ok: false,
      normalized,
      code: 'reserved',
      message: `${formatCollectorHandle(normalized)} is reserved for a ${BRAND.name} route. Please choose a different handle.`,
    };
  }

  return { ok: true, normalized };
}

export type AuthProviderFlags = {
  googleEnabled: boolean;
  facebookEnabled: boolean;
};

function hasNonEmptyEnv(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function resolveAuthProviderConfig(
  env: Record<string, string | undefined>,
): AuthProviderFlags {
  const googleEnabled =
    hasNonEmptyEnv(env.GOOGLE_CLIENT_ID) && hasNonEmptyEnv(env.GOOGLE_CLIENT_SECRET);
  const facebookEnabled =
    env.ENABLE_FACEBOOK_AUTH === 'true' &&
    hasNonEmptyEnv(env.FACEBOOK_CLIENT_ID) &&
    hasNonEmptyEnv(env.FACEBOOK_CLIENT_SECRET);

  return {
    googleEnabled,
    facebookEnabled,
  };
}

export function sanitizeCallbackUrl(raw?: string | null, fallback = '/collection'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  const pathname = trimmed.split('?')[0].split('#')[0];
  if (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/api' ||
    pathname.startsWith('/api/')
  ) {
    return fallback;
  }

  return trimmed;
}

export function buildPostAuthRedirectTarget(rawNext?: string | null): string {
  const safeNext = sanitizeCallbackUrl(rawNext, '/collection');
  const pathname = safeNext.split('?')[0].split('#')[0];

  if (pathname === '/collection' || pathname === '/shelf') {
    return '/collection';
  }
  if (pathname === '/onboarding') {
    return safeNext;
  }
  return `/collection?next=${encodeURIComponent(safeNext)}`;
}

export function buildOnboardingRedirectHref(rawNext?: string | null): string {
  const safeNext = sanitizeCallbackUrl(rawNext, '/collection');
  const pathname = safeNext.split('?')[0].split('#')[0];

  if (pathname === '/collection' || pathname === '/shelf' || pathname === '/onboarding') {
    return '/onboarding';
  }
  return `/onboarding?next=${encodeURIComponent(safeNext)}`;
}

export function resolveOnboardingRedirectTarget(
  handle: string,
  rawNext?: string | null,
): string {
  const ownShelf = `/${formatCollectorHandle(handle)}`;
  const safeNext = sanitizeCallbackUrl(rawNext, ownShelf);
  const pathname = safeNext.split('?')[0].split('#')[0];

  if (pathname === '/collection' || pathname === '/shelf' || pathname === '/onboarding') {
    return ownShelf;
  }
  return safeNext;
}

export function mapAuthErrorMessage(rawError?: string | null): string | null {
  if (!rawError) return null;
  const code = rawError.trim().toLowerCase();
  if (!code) return null;

  switch (code) {
    case 'access_denied':
      return 'Sign-in was cancelled. Try again or continue with email.';
    case 'account_not_linked':
    case 'oauth_account_already_linked':
    case 'email_already_exists':
      return 'This email is already registered with another sign-in method. Sign in with your original method first.';
    case 'state_mismatch':
    case 'invalid_state':
    case 'state_not_found':
      return 'Your sign-in session expired. Please try signing in again.';
    case 'email_not_found':
    case 'no_email':
    case 'unable_to_get_user_info':
    case 'unable_to_create_user':
      return 'We could not read an email address from that provider. Try again or continue with email.';
    case 'invalid_code':
    case 'oauth_code_missing':
    case 'please_restart_the_process':
      return 'Sign-in could not be completed. Please start again or continue with email.';
    default:
      return 'Sign-in could not be completed. Please try again or continue with email.';
  }
}

/**
 * Cross-ticket contract #5:
 * Strictly test-only auth seam guard. Fails closed in staging and production
 * (`isDeployedAppEnv`), unless explicitly enabled and backed by a non-empty secret.
 */
export function isTestAuthSeamEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    env.FRAGADDICT_TEST_AUTH_ENABLED === '1' &&
    !isDeployedAppEnv(env) &&
    hasNonEmptyEnv(env.FRAGADDICT_TEST_AUTH_SECRET)
  );
}

export const OnboardingPayloadSchema = z.object({
  handle: z.string().trim().min(1, 'Choose a @handle to create your Shelf.').max(64),
  displayName: z
    .string()
    .trim()
    .min(1, 'Enter a display name for your Shelf.')
    .max(60, 'Display name must be 60 characters or fewer.'),
  location: z
    .string()
    .trim()
    .max(60, 'Location must be 60 characters or fewer.')
    .optional()
    .nullable(),
  starterFragranceIds: z
    .array(z.string().uuid())
    .max(20, 'You can pick up to 20 starter Fragrances during onboarding.')
    .default([]),
  next: z.string().max(500).optional().nullable(),
});

export type OnboardingPayload = z.infer<typeof OnboardingPayloadSchema>;

export const SEEDED_COLLECTOR_HANDLES = [
  'mikoscent',
  'claire.sniffs',
  'jelo.fragcom',
] as const;
