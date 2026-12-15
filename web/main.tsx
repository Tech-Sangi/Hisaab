import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { api, ApiError, type Me } from './api';
import { AppProvider } from './context';
import { Button } from './components';
import { BackupProvider } from './backup';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import '@fontsource-variable/anek-devanagari/standard.css';
import './style.css';
import { pages } from './shell/routes';
import { ResetPassword, SignIn } from './shell/auth';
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

// Public pages (landing, features). Their own chunk, so the signed-in app never downloads them.
const site = () => import('./site');
const Landing = lazy(() => site().then(m => ({ default: m.Landing })));
const FeaturesIndex = lazy(() => site().then(m => ({ default: m.FeaturesIndex })));
const FeaturePage = lazy(() => site().then(m => ({ default: m.FeaturePage })));

function PublicSite({ signedIn }: { signedIn: boolean }) {
  return (
    <Suspense
      fallback={
        <div className="startup">
          <img src="/hisaab.svg" width="52" height="52" alt="Hisaab" />
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<Landing signedIn={signedIn} />} />
        <Route path="/features" element={<FeaturesIndex signedIn={signedIn} />} />
        <Route path="/features/:slug" element={<FeaturePage signedIn={signedIn} />} />
      </Routes>
    </Suspense>
  );
}

function App() {
  const [expired, setExpired] = useState(false);
  const path = useLocation().pathname;
  const resetting = path === '/reset-password';
  const featurePage = path === '/features' || path.startsWith('/features/');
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
  if (resetting) return <ResetPassword />;
  if (expired) return <SignIn expired />;
  if (featurePage) return <PublicSite signedIn={!!session.data} />;
  if (session.isPending)
    return (
      <div className="startup">
        <img src="/hisaab.svg" width="52" height="52" alt="Hisaab" />
        <p>Opening your workspace…</p>
      </div>
    );
  if (session.isError) {
    // Signed out: the home address shows the landing page; /login and any app address show sign-in.
    if (session.error instanceof ApiError && session.error.status === 401)
      return path === '/' ? <PublicSite signedIn={false} /> : <SignIn expired={expired} />;
    return (
      <div className="startup">
        <h1>Couldn’t connect to Hisaab</h1>
        <p>Check your connection and make sure the API is running.</p>
        <Button onClick={() => session.refetch()}>Try again</Button>
      </div>
    );
  }
  if (path === '/login') return <Navigate to="/" replace />;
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
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
