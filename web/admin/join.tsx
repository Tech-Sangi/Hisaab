/* Accepting an invitation to the Hisaab admin team, from the emailed link, before the person is signed
   in. Three steps on one card: check the link, add a key to an authenticator app, then enter a code
   from it with a password. The server creates the admin grant only after the last step, and keeps it
   requiring the authenticator. Its own chunk, like the panel. English only, like the panel. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, send } from '../api';
import { Button, ErrorNotice, Field } from '../components';
import { AuthLayout, PasswordField, useHeadingFocus } from '../shell/auth';
import './admin.css';

type Invitation = { name: string; email: string; has_account: boolean; expires_at: string };
type Key = { secret: string; uri: string };

export default function AdminInvite() {
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  useEffect(() => {
    document.title = 'Join the Hisaab admin team';
    // Keep the token out of the address bar and history once it is read.
    if (window.location.hash) navigate('/admin-invite', { replace: true });
  }, [navigate]);
  const check = useQuery({
    queryKey: ['admin-invite', token],
    queryFn: () => send<Invitation>('/admin-invite/check', { token }),
    enabled: token.length >= 20,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const [key, setKey] = useState<Key | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useMutation({
    mutationFn: () => send<Key>('/admin-invite/authenticator', { token }),
    onSuccess: setKey,
  });
  const accept = useMutation({
    mutationFn: (body: { code: string; password: string }) =>
      send<{ recovery_codes: string[] }>('/admin-invite/accept', { token, ...body }),
    onSuccess: out => setCodes(out.recovery_codes),
  });
  const step =
    token.length < 20 || check.isError
      ? 'invalid'
      : check.isPending
        ? 'checking'
        : codes
          ? 'done'
          : key
            ? 'confirm'
            : 'welcome';
  const heading = useHeadingFocus(step);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    accept.mutate({ code: String(form.get('code')), password: String(form.get('password')) });
  };
  const title = (text: string) => (
    <h2 id="signin-title" ref={heading} tabIndex={-1}>
      {text}
    </h2>
  );

  if (step === 'checking')
    return (
      <AuthLayout>
        {title('Join the admin team')}
        <p className="signin-lede" role="status">
          Checking your invitation…
        </p>
      </AuthLayout>
    );
  if (step === 'invalid')
    return (
      <AuthLayout>
        {title('This invitation can’t be used')}
        <p className="signin-lede">
          {check.error instanceof ApiError && check.error.status === 429
            ? check.error.message
            : 'Invitations work once, for 72 hours. This one has expired, was cancelled, was already used, or the link was copied incompletely. Ask the admin who invited you to send a new one.'}
        </p>
        <p className="signin-switch">
          <Link className="text-button" to="/login" replace>
            Go to sign in
          </Link>
        </p>
      </AuthLayout>
    );
  const invitation = check.data!;
  if (step === 'done')
    return (
      <AuthLayout>
        {title('You’re on the admin team')}
        <p className="signin-lede">
          Save these recovery codes now; they are not shown again. Each one opens the panel once if you lose your phone.
        </p>
        <ul className="admin-recovery">
          {codes!.map(c => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
        <p>
          Then sign in as <strong>{invitation.email}</strong> and go to /admin. The panel asks for a code from your
          authenticator every 12 hours.
        </p>
        <Link className="button" to="/login" replace>
          I have saved them, sign in
        </Link>
      </AuthLayout>
    );
  if (step === 'welcome')
    return (
      <AuthLayout>
        {title('Join the admin team')}
        <p className="signin-lede">
          {invitation.name}, you’re invited to the Hisaab admin panel as <strong>{invitation.email}</strong>. First, add
          Hisaab to an authenticator app on your phone (Google or Microsoft Authenticator, Aegis, 1Password).
        </p>
        <ErrorNotice error={start.error} />
        <Button type="button" busy={start.isPending} onClick={() => start.mutate()}>
          Set up the authenticator
        </Button>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      {title('Set up the authenticator')}
      <p className="signin-lede">In the app, choose to add an account with a setup key, and enter this key:</p>
      <div className="admin-invite-key">
        <code className="admin-secret">{key!.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
        <p>
          On this phone? <a href={key!.uri}>Open it in the authenticator app</a>.
        </p>
      </div>
      <form onSubmit={submit}>
        <input type="email" name="username" autoComplete="username" value={invitation.email} readOnly hidden />
        <Field
          label="The 6-digit code the app shows"
          name="code"
          required
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9 ]{6,7}"
          minLength={6}
          maxLength={7}
        />
        {invitation.has_account ? (
          <PasswordField
            id="invite-password"
            label="Your Hisaab password"
            autoComplete="current-password"
            hint="You already have a Hisaab account. Enter its password to confirm it’s you. If you only sign in with Google, set a password first with Forgot password on the sign-in page, then come back to this link."
          />
        ) : (
          <PasswordField
            id="invite-password"
            label="Choose a password"
            autoComplete="new-password"
            minLength={12}
            hint="At least 12 characters. You’ll sign in to Hisaab with this email and password."
          />
        )}
        <ErrorNotice error={accept.error} />
        <Button type="submit" busy={accept.isPending}>
          Join the admin team
        </Button>
      </form>
    </AuthLayout>
  );
}
