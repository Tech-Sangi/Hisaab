import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, send, ApiError, type AuthOptions, type Me } from '../api';
import { Button, ErrorNotice, Field, Success } from '../components';
import { humanCheckHeaders, prepareHumanCheck } from '../humancheck';
import { client } from './queryClient';

export function Credit() {
  return (
    <span className="credit">
      Built with{' '}
      <svg className="credit-heart" viewBox="0 0 16 16" width="12" height="12" role="img" aria-label="love">
        <path d="M8 14.2 2.3 8.6A3.4 3.4 0 0 1 7.1 3.8L8 4.7l.9-.9a3.4 3.4 0 0 1 4.8 4.8Z" fill="currentColor" />
      </svg>{' '}
      by{' '}
      <a href="https://techsangi.com.np" target="_blank" rel="noopener">
        Tech Sangi
      </a>
    </span>
  );
}

export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Hisaab home">
      <img src="/hisaab.svg" alt="" width="35" height="35" />
      <span>
        hisaab<span className="brand-period">.</span>
      </span>
    </Link>
  );
}

/* Signature: the double rule an accountant draws under a total once the books balance.
   It draws itself once per visit; moving between sign-in steps doesn't replay it. */
let ruleDrawn = false;
export function AuthLayout({ children, story, wide }: { children: ReactNode; story?: ReactNode; wide?: boolean }) {
  const [draw] = useState(() => {
    const first = !ruleDrawn;
    ruleDrawn = true;
    return first;
  });
  return (
    <main className={`signin${wide ? ' wide' : ''}`}>
      <header className="signin-top">
        <Brand />
      </header>
      <section className="signin-story">
        <h1>
          Your business,
          <br />
          in balance.
        </h1>
        <span className={`balance-rule${draw ? ' draw' : ''}`} aria-hidden="true" />
        <p>Sales, stock and ledgers for Nepal’s businesses, kept in one set of books.</p>
        {story ?? (
          <p lang="ne" className="signin-ne">
            हरेक कारोबारको हिसाब।
          </p>
        )}
      </section>
      <section className="signin-card" aria-labelledby="signin-title">
        {children}
      </section>
      <footer className="signin-foot">
        <span>Made for the way Nepal does business.</span>
        <Credit />
      </footer>
    </main>
  );
}

/* Moves focus to the card's heading whenever the card changes, so screen readers announce the new step. */
export function useHeadingFocus(step: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.focus();
  }, [step]);
  return ref;
}

type AuthView = 'signin' | 'register' | 'code' | 'forgot' | 'sent';
type AuthState = { view?: 'forgot'; reset?: string } | null;

export function SignIn({ expired }: { expired: boolean }) {
  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: () => api<AuthOptions>('/auth/options'),
    staleTime: Infinity,
  });
  const canRegister = options.data?.registration_enabled === true;
  const canUseGoogle = options.data?.google_enabled === true;
  // Set by the server when Google sign-in comes back without signing anyone in.
  const googleProblem = googleMessage(new URLSearchParams(window.location.search).get('google'));
  const location = useLocation();
  const arrival = location.state as AuthState;
  // From the public site's "Start free trial" buttons: open on creating a workspace once we know sign-up is open.
  const fromTrial = new URLSearchParams(location.search).get('start') === 'trial';
  const [view, setView] = useState<AuthView>(arrival?.view === 'forgot' ? 'forgot' : fromTrial ? 'register' : 'signin');
  const [email, setEmail] = useState(arrival?.reset ?? '');
  const [notice, setNotice] = useState(arrival?.reset ? 'Password changed. Sign in with your new password.' : '');
  const [minutes, setMinutes] = useState(30);
  // What the sign-up form sent, kept only in memory so "Send a new code" can ask again without retyping.
  const [signup, setSignup] = useState<Record<string, FormDataEntryValue> | null>(null);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const heading = useHeadingFocus(view);
  const register = canRegister && view === 'register';
  const go = (next: AuthView) => {
    setView(next);
    setError(null);
    setNotice('');
  };
  useEffect(() => {
    prepareHumanCheck();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice('');
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    // Honeypot: a field people never see. Only form-filling bots put anything in it.
    const trap = data.company_url;
    delete data.company_url;
    if (trap) {
      setBusy(false);
      setError(new Error('Email or password is incorrect'));
      return;
    }
    // The invisible bot check; one automatic retry if its proof expired.
    const guarded = async <T,>(path: string, body: unknown) => {
      try {
        return await send<T>(path, body, await humanCheckHeaders());
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 428)
          return send<T>(path, body, await humanCheckHeaders());
        throw failure;
      }
    };
    try {
      if (view === 'forgot') {
        const sent = await guarded<{ minutes: number }>('/auth/password-reset', { email });
        setMinutes(sent.minutes);
        setView('sent');
        return;
      }
      if (view === 'code') {
        // The code goes back with the details from the first step, so the account is made from what this
        // screen holds, never from a later sign-up someone else started with the same address.
        if (!signup) return go('register');
        const me = await send<Me>('/auth/register/confirm', { ...signup, code: String(data.code ?? '') });
        setSignup(null);
        client.removeQueries({ predicate: query => query.queryKey[0] !== 'me' });
        client.setQueryData(['me'], me);
        window.dispatchEvent(new Event('hisaab:signed-in'));
        return;
      }
      if (register) {
        const sent = await guarded<{ email: string; minutes: number }>('/auth/register', data);
        setSignup(data);
        setMinutes(sent.minutes);
        setResent(false);
        setView('code');
        return;
      }
      const me = await guarded<Me>('/auth/login', data);
      client.removeQueries({ predicate: query => query.queryKey[0] !== 'me' });
      client.setQueryData(['me'], me);
      window.dispatchEvent(new Event('hisaab:signed-in'));
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  const emailField = (
    <Field
      label="Email address"
      name="email"
      type="email"
      autoComplete="username"
      inputMode="email"
      spellCheck={false}
      required
      value={email}
      onChange={e => setEmail(e.target.value)}
    />
  );

  async function resend() {
    if (!signup) return go('register');
    setBusy(true);
    setError(null);
    try {
      const sent = await send<{ minutes: number }>('/auth/register', signup, await humanCheckHeaders());
      setMinutes(sent.minutes);
      setResent(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  if (view === 'code')
    return (
      <AuthLayout>
        <h2 id="signin-title" ref={heading} tabIndex={-1}>
          Check your email
        </h2>
        <p className="signin-lede">
          We sent a 6-digit code to <strong>{email}</strong>. Enter it to confirm your email and open your workspace. It
          works for {minutes} minutes.
        </p>
        {resent && <Success>A new code is on its way. Only the newest code works.</Success>}
        <form onSubmit={submit}>
          <Field
            label="6-digit code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\s*\d{6}\s*"
            maxLength={8}
            required
            autoFocus
            className="signup-code"
            {...explain('Enter the 6 digits from the email.')}
          />
          <ErrorNotice error={error} />
          <Button type="submit" busy={busy}>
            {busy ? 'Opening your workspace…' : 'Confirm and open workspace'}
          </Button>
        </form>
        <p className="signin-help">
          Nothing after a few minutes? Check your spam folder, or{' '}
          <button type="button" className="text-button" onClick={resend} disabled={busy}>
            send a new code
          </button>
          .
        </p>
        <p className="signin-switch">
          Wrong address?{' '}
          <button type="button" className="text-button" onClick={() => go('register')}>
            Use a different email
          </button>
        </p>
      </AuthLayout>
    );

  if (view === 'sent')
    return (
      <AuthLayout>
        <h2 id="signin-title" ref={heading} tabIndex={-1}>
          Check your email
        </h2>
        <p className="signin-lede">
          If an account uses <strong>{email}</strong>, we’ve sent it a link to choose a new password. The link works
          once, for {minutes} minutes.
        </p>
        <p className="signin-help">
          Nothing after a few minutes? Check your spam folder. Staff without access to that inbox can ask their
          company’s Owner to reset the password.
        </p>
        <Button type="button" className="button" onClick={() => go('signin')}>
          Back to sign in
        </Button>
        <p className="signin-switch">
          Wrong address?{' '}
          <button type="button" className="text-button" onClick={() => go('forgot')}>
            Use a different email
          </button>
        </p>
      </AuthLayout>
    );

  if (view === 'forgot')
    return (
      <AuthLayout>
        <h2 id="signin-title" ref={heading} tabIndex={-1}>
          Reset your password
        </h2>
        <p className="signin-lede">
          Enter the email address you sign in with. We’ll send you a link to choose a new password.
        </p>
        <form onSubmit={submit}>
          <input
            className="hp-field"
            type="text"
            name="company_url"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />
          {emailField}
          <ErrorNotice error={error} />
          <Button type="submit" busy={busy}>
            {busy ? 'Sending link…' : 'Send reset link'}
          </Button>
        </form>
        <p className="signin-switch">
          Remembered it?{' '}
          <button type="button" className="text-button" onClick={() => go('signin')}>
            Back to sign in
          </button>
        </p>
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <h2 id="signin-title" ref={heading} tabIndex={-1}>
        {register ? 'Create your workspace' : 'Sign in'}
      </h2>
      {register && (
        <p className="signin-lede">
          {options.data?.trial_days
            ? `Your free trial starts now: ${options.data.trial_days} days with every Pro feature, no payment needed.`
            : 'An independent workspace for your company.'}
        </p>
      )}
      {fromTrial && !register && view === 'signin' && options.data?.trial_signup && canUseGoogle && (
        <p className="signin-lede">
          New here? Choose <strong>Continue with Google</strong> below to start your {options.data.trial_days}-day free
          trial.
        </p>
      )}
      {expired && (
        <div className="notice warning" role="status">
          Your session ended. Sign in again to recover your drafts.
        </div>
      )}
      {notice && <Success>{notice}</Success>}
      {googleProblem && view === 'signin' && (
        <div className="notice warning" role="alert">
          {googleProblem}
        </div>
      )}
      <form onSubmit={submit}>
        <input
          className="hp-field"
          type="text"
          name="company_url"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />
        {register && (
          <>
            <Field label="Company name" name="company" autoComplete="organization" required minLength={2} />
            <Field label="Your name" name="name" autoComplete="name" required minLength={2} />
          </>
        )}
        {emailField}
        <PasswordField
          id="signin-password"
          label="Password"
          autoComplete={register ? 'new-password' : 'current-password'}
          minLength={register ? 12 : undefined}
          hint={register ? 'Use at least 12 characters.' : undefined}
        />
        {!register && (
          <p className="signin-forgot">
            <button type="button" className="text-button" onClick={() => go('forgot')}>
              Forgot password?
            </button>
          </p>
        )}
        <ErrorNotice error={error} />
        <Button type="submit" busy={busy}>
          {busy ? (register ? 'Creating workspace…' : 'Signing in…') : register ? 'Create workspace' : 'Sign in'}
        </Button>
      </form>
      {canUseGoogle && (
        <div className="signin-google">
          <span className="signin-or">or</span>
          {/* A plain link to our own server, which sends the browser to Google and back. */}
          <a className="button quiet google-button" href="/api/v1/auth/google/start">
            <GoogleMark />
            Continue with Google
          </a>
        </div>
      )}
      {canRegister && (
        <p className="signin-switch">
          {register ? 'Already have a workspace?' : 'New to Hisaab?'}{' '}
          <button type="button" className="text-button" onClick={() => go(register ? 'signin' : 'register')}>
            {register ? 'Sign in' : 'Create a workspace'}
          </button>
        </p>
      )}
    </AuthLayout>
  );
}

function googleMessage(reason: string | null) {
  if (!reason) return '';
  const messages: Record<string, string> = {
    no_account:
      'There is no Hisaab account for that Google email. Ask your administrator to add you, or sign in with your password.',
    inactive: 'That account has been turned off. Ask your company’s Owner to turn it back on.',
    unverified: 'Google hasn’t verified that email address, so it can’t be used to sign in.',
    cancelled: 'Google sign-in was cancelled. Try again, or sign in with your password.',
    expired: 'That Google sign-in took too long. Try again.',
    busy: 'Too many attempts. Wait a few minutes and try again.',
  };
  return messages[reason] ?? 'Google sign-in didn’t work. Try again, or sign in with your password.';
}

// Google's own "G" mark, as its sign-in branding rules ask.
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/* Opened from the reset email. The token arrives in the URL fragment and is removed from the address bar at once. */
export function ResetPassword() {
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  useEffect(() => {
    if (window.location.hash) navigate('/reset-password', { replace: true });
  }, [navigate]);
  const check = useQuery({
    queryKey: ['reset-check', token],
    queryFn: () => send<{ email: string }>('/auth/password-reset/check', { token }),
    enabled: token.length >= 20,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const status = token.length < 20 || check.isError ? 'invalid' : check.isPending ? 'checking' : 'ready';
  const heading = useHeadingFocus(status);
  const requestNew = (
    <Button
      type="button"
      className="button"
      onClick={() => navigate('/', { replace: true, state: { view: 'forgot' } })}
    >
      Request a new link
    </Button>
  );

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    try {
      const done = await send<{ email: string }>('/auth/password-reset/confirm', { token, password });
      // Every session ended, including one in this browser: start over from a signed-out state.
      client.removeQueries({ predicate: query => query.queryKey[0] !== 'me' });
      navigate('/', { replace: true, state: { reset: done.email } });
      await client.resetQueries({ queryKey: ['me'] });
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }

  if (status === 'checking')
    return (
      <AuthLayout>
        <h2 id="signin-title" ref={heading} tabIndex={-1}>
          Choose a new password
        </h2>
        <p className="signin-lede" role="status">
          Checking your reset link…
        </p>
      </AuthLayout>
    );
  if (status === 'invalid')
    return (
      <AuthLayout>
        <h2 id="signin-title" ref={heading} tabIndex={-1}>
          This link can’t be used
        </h2>
        <p className="signin-lede">
          {check.error instanceof ApiError && check.error.status === 429
            ? check.error.message
            : 'Reset links work once, for a limited time. This one has expired, was already used, or was copied incompletely.'}
        </p>
        {requestNew}
        <p className="signin-switch">
          <Link className="text-button" to="/" replace>
            Back to sign in
          </Link>
        </p>
      </AuthLayout>
    );
  const expiredLink = error instanceof ApiError && error.status === 400;
  return (
    <AuthLayout>
      <h2 id="signin-title" ref={heading} tabIndex={-1}>
        Choose a new password
      </h2>
      <p className="signin-lede">
        For <strong>{check.data?.email}</strong>. You’ll be signed out on every device and can then sign in with the new
        password.
      </p>
      <form onSubmit={submit}>
        <input type="email" name="username" autoComplete="username" value={check.data?.email ?? ''} readOnly hidden />
        <PasswordField
          id="reset-password"
          label="New password"
          autoComplete="new-password"
          minLength={12}
          hint="Use at least 12 characters."
        />
        <ErrorNotice error={error} />
        {expiredLink ? (
          requestNew
        ) : (
          <Button type="submit" busy={busy}>
            {busy ? 'Saving…' : 'Save new password'}
          </Button>
        )}
      </form>
    </AuthLayout>
  );
}

export function PasswordField({
  id,
  label,
  autoComplete,
  minLength,
  hint,
}: {
  id: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  hint?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          name="password"
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        <button
          type="button"
          className="text-button"
          aria-controls={id}
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

type Pending = { email: string; name: string };
// Commas allowed: people write 1,00,000. The server strips them.
const MONEY = '^[\\d,]{1,16}(\\.\\d{1,2})?$';
/* Replaces the browser's vague "match the requested format" with what to type instead. */
const explain = (message: string) => ({
  onInvalid: (e: React.FormEvent<HTMLInputElement>) => e.currentTarget.setCustomValidity(message),
  onInput: (e: React.FormEvent<HTMLInputElement>) => e.currentTarget.setCustomValidity(''),
});

/* The setup, a page at a time: [title, what it asks]. Short pages, so nothing is below the fold on a laptop. */
const WELCOME_STEPS: [string, string][] = [
  ['Your business', 'Its name and yours'],
  ['Tax and contact', 'PAN, VAT, phone and address, all optional'],
  ['Money today', 'Cash and bank to start your books from'],
];

/* After "Continue with Google" with an email that has no company yet: set the business up. */
export function Welcome() {
  const navigate = useNavigate();
  const pending = useQuery({
    queryKey: ['google-pending'],
    queryFn: () => api<Pending>('/auth/google/pending'),
    retry: false,
    staleTime: Infinity,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [step, setStep] = useState(0);
  const heading = useHeadingFocus(String(step));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Enter or Continue on steps 1 and 2 moves on; the browser has already checked the fields on show.
    if (step < WELCOME_STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    try {
      const me = await send<Me>('/auth/google/onboard', {
        company: text('company'),
        name: text('name'),
        pan: text('pan'),
        phone: text('phone'),
        address: text('address'),
        vat_registered: form.get('vat_registered') === 'on',
        cash_opening: text('cash_opening') || '0',
        bank_opening: text('bank_opening') || '0',
      });
      client.removeQueries({ predicate: query => query.queryKey[0] !== 'me' });
      client.setQueryData(['me'], me);
      window.dispatchEvent(new Event('hisaab:signed-in'));
      navigate('/', { replace: true });
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  if (pending.isPending)
    return (
      <AuthLayout>
        <h2 id="signin-title">Setting up your business</h2>
        <p className="signin-lede">Checking your Google sign-in…</p>
      </AuthLayout>
    );

  if (pending.isError)
    return (
      <AuthLayout>
        <h2 id="signin-title">This sign-up link has expired</h2>
        <p className="signin-lede">
          Setting up a business needs a fresh Google sign-in, and each one lasts 30 minutes. Start again to continue.
        </p>
        <a className="button" href="/api/v1/auth/google/start">
          <GoogleMark />
          Continue with Google
        </a>
        <p className="signin-switch">
          Already have a workspace?{' '}
          <Link className="text-button" to="/login">
            Sign in
          </Link>
        </p>
      </AuthLayout>
    );

  const last = step === WELCOME_STEPS.length - 1;
  return (
    <AuthLayout
      wide
      story={
        <ol className="welcome-steps" aria-label="Setting up your business">
          {WELCOME_STEPS.map(([title, note], i) => (
            <li key={title} className={i < step ? 'done' : i === step ? 'current' : undefined}>
              <span className="welcome-step-mark" aria-hidden="true">
                {i < step ? '✓' : i + 1}
              </span>
              <span>
                <strong aria-current={i === step ? 'step' : undefined}>{title}</strong>
                <small>{note}</small>
              </span>
            </li>
          ))}
        </ol>
      }
    >
      <p className="welcome-count">
        Step {step + 1} of {WELCOME_STEPS.length}
      </p>
      <div className="welcome-bar" aria-hidden="true">
        {WELCOME_STEPS.map((_, i) => (
          <span key={i} className={i <= step ? 'on' : undefined} />
        ))}
      </div>
      <h2 id="signin-title" ref={heading} tabIndex={-1}>
        {WELCOME_STEPS[step][0]}
      </h2>
      {step === 0 && (
        <p className="signin-lede">
          Signed in with Google as <strong>{pending.data.email}</strong>. Three short steps and your books are open.
        </p>
      )}
      {/* Every step stays in the form (hidden when not shown), so the last step sends all of it at once. */}
      <form onSubmit={submit}>
        <div className="welcome-page" hidden={step !== 0}>
          <Field
            label="Business name"
            name="company"
            autoComplete="organization"
            required
            minLength={2}
            maxLength={180}
            hint="As it appears on your bills."
          />
          <Field
            label="Your name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={pending.data.name}
          />
        </div>
        <div className="welcome-page" hidden={step !== 1}>
          <p className="signin-help">All optional. You can fill these in later in Settings.</p>
          <div className="welcome-pair">
            <Field
              label="PAN"
              name="pan"
              inputMode="numeric"
              pattern="\d{9}"
              maxLength={9}
              {...explain('A PAN is 9 digits. Leave it empty to add it later.')}
              hint="The 9 digits on your bills."
            />
            <Field label="Phone" name="phone" type="tel" autoComplete="tel" maxLength={40} />
          </div>
          <Field label="Address" name="address" autoComplete="street-address" maxLength={300} />
          <label className="check-row">
            <input type="checkbox" name="vat_registered" />
            This business is registered for VAT
          </label>
        </div>
        <div className="welcome-page" hidden={step !== 2}>
          <p className="signin-help">
            These become your opening balances. Leave them at 0 if you’d rather enter them later.
          </p>
          <div className="welcome-pair">
            <Field
              label="Cash in hand (Rs)"
              name="cash_opening"
              inputMode="decimal"
              pattern={MONEY}
              defaultValue="0"
              hint="For example 25000 or 1,00,000.50"
              {...explain('Enter an amount in rupees, like 25000 or 1,00,000.50')}
            />
            <Field
              label="Bank balance (Rs)"
              name="bank_opening"
              inputMode="decimal"
              pattern={MONEY}
              defaultValue="0"
              hint="All your business bank accounts together."
              {...explain('Enter an amount in rupees, like 25000 or 1,00,000.50')}
            />
          </div>
        </div>
        <ErrorNotice error={error} />
        {error instanceof ApiError && error.status === 409 && (
          <p className="signin-switch">
            <Link className="text-button" to="/login">
              Go to sign in
            </Link>
          </p>
        )}
        <div className="welcome-actions">
          {step > 0 && (
            <button type="button" className="button quiet" onClick={() => setStep(step - 1)} disabled={busy}>
              Back
            </button>
          )}
          <Button type="submit" busy={busy}>
            {last ? (busy ? 'Opening your books…' : 'Open my books') : 'Continue'}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
