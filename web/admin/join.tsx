/* Accepting an invitation to the Hisaab admin team, from the emailed link. Three steps on one card:
   check the link, add a key to an authenticator app, then enter a code from it. Someone new also
   chooses a password (with the same invisible bot check as signing up). Someone who already has an
   account accepts while signed in to it through the normal sign-in, so this page never asks for an
   existing password. The server creates the admin grant only after the last step, and keeps it
   requiring the authenticator. Its own chunk, like the panel. English only, like the panel. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, send } from '../api';
import { humanCheckHeaders, prepareHumanCheck } from '../humancheck';
import { dropInvite, holdInvite, pendingInvite } from './invite-token';
import { Button, ErrorNotice, Field } from '../components';
import { AuthLayout, PasswordField, useHeadingFocus } from '../shell/auth';
import './admin.css';

type Invitation = {
  name: string;
  email: string;
  has_account: boolean;
  signed_in_as_invitee: boolean;
  signed_in_as_someone_else: boolean;
  expires_at: string;
};
type Key = { secret: string; uri: string };

export default function AdminInvite() {
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? pendingInvite());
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
  const newAccount = check.data ? !check.data.has_account : false;
  useEffect(() => {
    if (newAccount) prepareHumanCheck(); // solve the bot check while they set up the app
  }, [newAccount]);
  const accept = useMutation({
    mutationFn: async (body: { code: string; password?: string }) => {
      type Out = { recovery_codes: string[] };
      const path = '/admin-invite/accept';
      if (!newAccount) return send<Out>(path, { token, ...body });
      // A new account gets the same invisible bot check as signing up, with one retry if its proof expired.
      try {
        return await send<Out>(path, { token, ...body }, await humanCheckHeaders());
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 428)
          return send<Out>(path, { token, ...body }, await humanCheckHeaders());
        throw failure;
      }
    },
    onSuccess: out => {
      dropInvite();
      setCodes(out.recovery_codes);
    },
  });
  const signOut = useMutation({
    mutationFn: () => send('/auth/logout'),
    onSuccess: () => {
      holdInvite(token);
      window.location.assign('/login'); // a fresh start, with nothing of the other account cached
    },
  });
  const signInFirst = () => {
    holdInvite(token);
    navigate('/login', { replace: true });
  };
  useEffect(() => {
    if (token.length < 20 || check.isError) dropInvite();
  }, [token, check.isError]);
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
    const code = String(form.get('code'));
    accept.mutate(newAccount ? { code, password: String(form.get('password')) } : { code });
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
        {newAccount ? (
          <>
            <p>
              Then sign in as <strong>{invitation.email}</strong> and go to /admin. The panel asks for a code from your
              authenticator every 12 hours.
            </p>
            <Link className="button" to="/login" replace>
              I have saved them, sign in
            </Link>
          </>
        ) : (
          <>
            <p>The panel asks for a code from your authenticator when you open it, and again every 12 hours.</p>
            <a className="button" href="/admin">
              I have saved them, open the panel
            </a>
          </>
        )}
      </AuthLayout>
    );
  if (step === 'welcome' && invitation.has_account && !invitation.signed_in_as_invitee)
    return (
      <AuthLayout>
        {title('Join the admin team')}
        <p className="signin-lede">
          {invitation.name}, you’re invited to the Hisaab admin panel as <strong>{invitation.email}</strong>, which
          already has a Hisaab account.
        </p>
        {invitation.signed_in_as_someone_else ? (
          <>
            <p>
              This browser is signed in to a different account. Sign out, sign in as {invitation.email}, and you’ll come
              back here to finish.
            </p>
            <ErrorNotice error={signOut.error} />
            <Button type="button" busy={signOut.isPending} onClick={() => signOut.mutate()}>
              Sign out and continue
            </Button>
          </>
        ) : (
          <>
            <p>
              Sign in to it first, with your password or Google, the way you always do. You’ll come back here to finish.
            </p>
            <Button type="button" onClick={signInFirst}>
              Sign in as {invitation.email}
            </Button>
          </>
        )}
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
        {newAccount && (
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
