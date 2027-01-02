'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Tabs } from '@base-ui/react/tabs';
import { ArrowRight, ArrowUUpLeft } from '@phosphor-icons/react';
import { BRAND } from '@/config/brand';
import {
  buildOnboardingRedirectHref,
  buildPostAuthRedirectTarget,
} from '@/domain/auth';
import { authClient } from '@/lib/auth-client';

type LoginTab = 'signin' | 'register';

type LoginClientProps = {
  googleEnabled: boolean;
  facebookEnabled: boolean;
  initialTab: LoginTab;
  nextPath: string;
  initialError?: string | null;
};

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
      />
    </svg>
  );
}

function FacebookMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5Z"
      />
    </svg>
  );
}

function getReturnContextCopy(nextPath: string): string | null {
  const pathname = nextPath.split('?')[0].split('#')[0];
  if (!pathname || pathname === '/' || pathname === '/collection' || pathname === '/shelf') {
    return null;
  }
  if (pathname.startsWith('/fragrances/')) {
    return 'Sign in to return to this fragrance and save it to your collection.';
  }
  if (pathname.startsWith('/houses/')) {
    return 'Sign in to return to this house page.';
  }
  if (pathname.startsWith('/admin')) {
    return 'Sign in with a moderator account to open the Moderation Queue.';
  }
  if (pathname.startsWith('/ask') || pathname.startsWith('/recs')) {
    return 'Sign in to return to Ask.';
  }
  if (pathname.startsWith('/guide') || pathname.startsWith('/copilot')) {
    return 'Sign in to return to Guide.';
  }
  if (pathname.startsWith('/onboarding')) {
    return 'Sign in to claim your @handle and set up your collection.';
  }
  if (pathname.startsWith('/@')) {
    return `Sign in to return to ${pathname}.`;
  }
  return 'Sign in to return where you left off.';
}

export function LoginClient({
  googleEnabled,
  facebookEnabled,
  initialTab,
  nextPath,
  initialError = null,
}: LoginClientProps) {
  const [tab, setTab] = useState<LoginTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(initialError);
  const [pending, setPending] = useState(false);

  const hasSocial = googleEnabled || facebookEnabled;
  const postAuthTarget = buildPostAuthRedirectTarget(nextPath);
  const onboardingTarget = buildOnboardingRedirectHref(nextPath);
  const contextCopy = getReturnContextCopy(nextPath);

  function handleTabChange(value: string) {
    if (value === 'signin' || value === 'register') {
      setTab(value);
      setError(null);
    }
  }

  async function handleSignInSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setPending(true);
    try {
      const result = await authClient.signIn.email({
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        setError(result.error.message || 'Invalid email or password.');
        setPending(false);
        return;
      }

      window.location.assign(postAuthTarget);
    } catch {
      setError('Unable to sign in right now. Check your connection and try again.');
      setPending(false);
    }
  }

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError('Enter your name to create your collection.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    setPending(true);
    try {
      const result = await authClient.signUp.email({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        setError(result.error.message || 'Unable to create your collector profile right now.');
        setPending(false);
        return;
      }

      window.location.assign(onboardingTarget);
    } catch {
      setError('Unable to create your collector profile right now. Check your connection and try again.');
      setPending(false);
    }
  }

  async function handleSocialSignIn(provider: 'google' | 'facebook') {
    setError(null);
    setPending(true);
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: postAuthTarget,
        newUserCallbackURL: onboardingTarget,
        errorCallbackURL: '/login',
      });
      if (result.error) {
        setError(result.error.message || 'Unable to continue with social sign-in.');
        setPending(false);
      }
    } catch {
      setError('Unable to continue with social sign-in.');
      setPending(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-panel" aria-labelledby="auth-heading">
        <div className="auth-header">
          <h1 id="auth-heading" className="auth-title">
            {tab === 'signin' ? 'Sign in to Halimuyak' : 'Create your collection'}
          </h1>
          <p className="auth-subtitle">
            Browse the {BRAND.name} catalog freely anytime. Sign in to claim your{' '}
            <span>@handle</span>, log full bottles, decants, and samples, and share your
            collection card.
          </p>
        </div>

        {contextCopy ? (
          <div className="auth-context-banner" data-testid="auth-context-banner">
            <span className="auth-context-icon" aria-hidden="true">
              <ArrowUUpLeft size={16} weight="light" />
            </span>
            <span>{contextCopy}</span>
          </div>
        ) : null}

        <Tabs.Root value={tab} onValueChange={handleTabChange} className="auth-tabs">
          <Tabs.List className="auth-tab-list" aria-label="Authentication mode">
            <Tabs.Tab value="signin" className="auth-tab">
              Sign in
            </Tabs.Tab>
            <Tabs.Tab value="register" className="auth-tab">
              Create account
            </Tabs.Tab>
          </Tabs.List>

          {hasSocial ? (
            <div className="auth-social-block">
              {googleEnabled ? (
                <button
                  type="button"
                  className="btn-secondary auth-social-btn"
                  disabled={pending}
                  onClick={() => handleSocialSignIn('google')}
                >
                  <GoogleMark />
                  <span>Continue with Google</span>
                </button>
              ) : null}

              {facebookEnabled ? (
                <button
                  type="button"
                  className="btn-secondary auth-social-btn"
                  disabled={pending}
                  onClick={() => handleSocialSignIn('facebook')}
                >
                  <FacebookMark />
                  <span>Continue with Facebook</span>
                </button>
              ) : null}

              <div className="auth-divider" aria-hidden="true">
                <span>or with email</span>
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="auth-alert" role="alert">
              {error}
            </div>
          ) : null}

          <Tabs.Panel value="signin" className="auth-tab-panel">
            <form className="auth-form" onSubmit={handleSignInSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="signin-email" className="auth-label">
                  Email address
                </label>
                <input
                  id="signin-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  className="auth-input"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="collector@example.ph"
                  disabled={pending}
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="signin-password" className="auth-label">
                  Password
                </label>
                <input
                  id="signin-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  className="auth-input"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  disabled={pending}
                  required
                />
              </div>

              <button type="submit" className="btn-primary auth-submit" disabled={pending}>
                <span>{pending ? 'Signing in…' : 'Sign in'}</span>
                {!pending ? <ArrowRight size={15} weight="light" aria-hidden="true" /> : null}
              </button>
            </form>
          </Tabs.Panel>

          <Tabs.Panel value="register" className="auth-tab-panel">
            <form className="auth-form" onSubmit={handleRegisterSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="register-name" className="auth-label">
                  Display name
                </label>
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  className="auth-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Miko Reyes"
                  disabled={pending}
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="register-email" className="auth-label">
                  Email address
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  className="auth-input"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="collector@example.ph"
                  disabled={pending}
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="register-password" className="auth-label">
                  Password
                </label>
                <input
                  id="register-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  className="auth-input"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  disabled={pending}
                  required
                />
                <span className="auth-hint">Use at least 8 characters.</span>
              </div>

              <button type="submit" className="btn-primary auth-submit" disabled={pending}>
                <span>{pending ? 'Creating account…' : 'Create account & pick @handle'}</span>
                {!pending ? <ArrowRight size={15} weight="light" aria-hidden="true" /> : null}
              </button>
            </form>
          </Tabs.Panel>
        </Tabs.Root>

        <div className="auth-footer">
          <Link href="/" className="auth-back-link">
            Continue browsing the Catalog
          </Link>
          <span className="auth-note">
            Built for Philippine fragrance enthusiasts — community catalog and personal collections.
          </span>
        </div>
      </section>
    </div>
  );
}
