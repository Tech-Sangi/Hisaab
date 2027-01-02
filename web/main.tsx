import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { api, ApiError, type Me } from './api';
import { AppProvider } from './context';
import { Button } from './components';
import { BackupProvider } from './backup';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import '@fontsource-variable/anek-devanagari/index.css';
import './style.css';
import './site.css';
import './landing.css';
import { pages } from './shell/routes';
import { ResetPassword, SignIn, Welcome } from './shell/auth';
import { pendingInvite } from './admin/invite-token';
import { Shell } from './shell/Shell';
import { client } from './shell/queryClient';

class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="empty">
        <h1>This view couldn’t be loaded</h1>
        <p>Your saved records are preserved.</p>
        <button className="button" onClick={() => window.location.reload()}>
          Reload view
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

// Public pages (landing, features, pricing, company, legal). Their own chunk, so the signed-in app never downloads them.
const PublicRoutes = lazy(() => import('./site').then(m => ({ default: m.PublicRoutes })));
// The Tech Sangi super admin panel: its own chunk, never downloaded by a company's own staff.
const AdminApp = lazy(() => import('./admin'));
// Accepting an invitation to the admin team, from the emailed link, before signing in.
const AdminInvite = lazy(() => import('./admin/join'));
const PUBLIC = new Set(['/', '/features', '/pricing', '/about', '/contact', '/faq', '/security', '/privacy', '/terms']);
// The user guide is /guide and /guide/<chapter>, and the same under /ne for Nepali.
const isPublic = (path: string) =>
  PUBLIC.has(path) || path.startsWith('/features/') || /^\/(ne\/)?guide(\/[\w-]+)?\/?$/.test(path);

// Addresses the signed-in app answers (see shell/Shell.tsx and the sign-in pages); anything else is a mistyped address.
const APP =
  /^\/(login|reset-password|welcome|admin|admin-invite|accounting|billing|contacts|documents|insights|inventory|jobs|new|purchases|reports|sales|search|settings)(\/|$)/;
const isApp = (path: string) => APP.test(path);

// Set by the server at sign-in (not secret, not HttpOnly) so "/" can open the dashboard without first showing the landing page.
const HINT = 'hisaab_signed_in';
const hinted = () => document.cookie.split('; ').some(c => c === HINT + '=1');
const clearHint = () => {
  document.cookie = HINT + '=; Max-Age=0; path=/';
  document.documentElement.removeAttribute('data-app');
};

function PublicSite({ signedIn }: { signedIn: boolean }) {
  return (
    <Suspense fallback={null}>
      <PublicRoutes signedIn={signedIn} />
    </Suspense>
  );
}

function Splash() {
  return (
    <div className="startup">
      <img src="/hisaab.svg" width="52" height="52" alt="Hisaab" />
      <p>Opening your workspace…</p>
    </div>
  );
}

function App() {
  const [expired, setExpired] = useState(false);
  const path = useLocation().pathname;
  const resetting = path === '/reset-password';
  const session = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), retry: false, staleTime: Infinity });
  useEffect(() => {
    const onExpire = () => {
      if (client.getQueryData(['me'])) {
        setExpired(true);
        client.removeQueries({ predicate: query => query.queryKey[0] !== 'me' });
      }
    };
    const signedIn = () => setExpired(false);
    window.addEventListener('hisaab:session-expired', onExpire);
    window.addEventListener('hisaab:signed-in', signedIn);
    return () => {
      window.removeEventListener('hisaab:session-expired', onExpire);
      window.removeEventListener('hisaab:signed-in', signedIn);
    };
  }, []);
  const unauthorised = session.error instanceof ApiError && session.error.status === 401;
  useEffect(() => {
    if (unauthorised) clearHint();
  }, [unauthorised]);
  useEffect(() => {
    if (path !== '/login') return;
    const warm = () => void import('./site');
    const id = setTimeout(warm, 1200);
    return () => clearTimeout(id);
  }, [path]);
  if (resetting) return <ResetPassword />;
  if (path === '/admin-invite')
    return (
      <Boundary>
        <Suspense fallback={<Splash />}>
          <AdminInvite />
        </Suspense>
      </Boundary>
    );
  // Google sign-up: a new business fills in its details here, before it has a session.
  if (path === '/welcome' && !session.data) return session.isPending && hinted() ? <Splash /> : <Welcome />;
  if (path === '/welcome') return <Navigate to="/" replace />;
  if (expired) return <SignIn expired />;
  // Public pages never wait for the session. "/" becomes the dashboard once a signed-in session is confirmed.
  if (isPublic(path) && path !== '/') return <PublicSite signedIn={!!session.data} />;
  if (path === '/' && (unauthorised || (session.isPending && !hinted()))) return <PublicSite signedIn={false} />;
  if (session.isPending) return <Splash />;
  if (session.isError) {
    // Signed out: the home address shows the landing page; /login and any app address show sign-in,
    // and a mistyped address shows "page not found" rather than a sign-in form that explains nothing.
    if (unauthorised && !isApp(path)) return <PublicSite signedIn={false} />;
    if (unauthorised) return <SignIn expired={expired} />;
    return (
      <div className="startup">
        <h1>Couldn’t connect to Hisaab</h1>
        <p>Check your connection and make sure the API is running.</p>
        <Button onClick={() => session.refetch()}>Try again</Button>
      </div>
    );
  }
  // Someone who opened an admin invitation and was sent to sign in first goes back to finish it.
  if ((path === '/login' || path === '/') && pendingInvite()) return <Navigate to="/admin-invite" replace />;
  if (path === '/login') return <Navigate to="/" replace />;
  if (path === '/admin' || path.startsWith('/admin/'))
    return (
      <AppProvider me={session.data}>
        <Boundary>
          <Suspense fallback={<Splash />}>
            <AdminApp />
          </Suspense>
        </Boundary>
      </AppProvider>
    );
  return (
    <AppProvider me={session.data}>
      <BackupProvider>
        <Boundary>
          <Shell />
        </Boundary>
      </BackupProvider>
    </AppProvider>
  );
}

// Scrolling the page over a focused number field must not change an amount or quantity.
document.addEventListener(
  'wheel',
  () => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement && el.type === 'number') el.blur();
  },
  { passive: true },
);
type PublicRoutesType = typeof import('./site').PublicRoutes;

/* A pre-rendered public page is hydrated in place (no blank, no redraw). It hands over to the full app when the
   person moves to an app address, or when "/" turns out to belong to a signed-in person. */
function PublicEntry({ Routes: Pages }: { Routes: PublicRoutesType }) {
  const path = useLocation().pathname;
  // Only ask who is signed in when the sign-in hint says someone might be: a visitor's page makes no failing request.
  const session = useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
    retry: false,
    staleTime: Infinity,
    enabled: hinted() || !isPublic(path),
  });
  const signedIn = !!session.data;
  if (isPublic(path) && !(path === '/' && signedIn)) return <Pages signedIn={signedIn} />;
  return <App />;
}

const providers = (children: ReactNode) => (
  <QueryClientProvider client={client}>
    <BrowserRouter>{children}</BrowserRouter>
  </QueryClientProvider>
);
const rootElement = document.getElementById('root')!;
const prerendered = rootElement.querySelector('[data-prerendered]');
if (prerendered && isPublic(location.pathname) && !(location.pathname === '/' && hinted())) {
  import('./site').then(({ PublicRoutes: Pages }) =>
    hydrateRoot(prerendered, providers(<PublicEntry Routes={Pages} />)),
  );
} else {
  createRoot(rootElement).render(providers(<App />));
}
