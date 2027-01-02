import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Landing } from './landing-new';
import { FeaturePage, FeaturesIndex } from './features';
import { About, Contact, Faq, Pricing, Security } from './company';
import { Privacy, Terms } from './legal';
import { Page, usePageMeta } from './layout';
import { loadGuide } from './guide/load';

const GuideIndex = lazy(() => loadGuide().then(m => ({ default: m.GuideIndex })));
const GuideChapter = lazy(() => loadGuide().then(m => ({ default: m.GuideChapter })));

export { PUBLIC_PATHS } from './content';

export function NotFound({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/404', 'Page not found · Hisaab');
  // The server answers 200 for every address (the app is one page), so tell search engines not to index this one.
  useEffect(() => {
    const robots = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' });
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);
  return (
    <Page signedIn={signedIn}>
      <section className="site-section">
        <div className="site-wrap site-prose">
          <h1>This page isn’t in the books</h1>
          <p>The address may be mistyped, or the page has moved.</p>
          <p>
            <Link className="site-button primary" to="/">
              Go to the home page
            </Link>
          </p>
        </div>
      </section>
    </Page>
  );
}

export function PublicRoutes({ signedIn }: { signedIn: boolean }) {
  const p = { signedIn };
  return (
    // The guide pages wait for their chunk here; a pre-rendered guide page keeps its HTML on screen meanwhile.
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Landing {...p} />} />
        <Route path="/features" element={<FeaturesIndex {...p} />} />
        <Route path="/features/:slug" element={<FeaturePage {...p} />} />
        <Route path="/pricing" element={<Pricing {...p} />} />
        <Route path="/about" element={<About {...p} />} />
        <Route path="/contact" element={<Contact {...p} />} />
        <Route path="/faq" element={<Faq {...p} />} />
        <Route path="/security" element={<Security {...p} />} />
        <Route path="/privacy" element={<Privacy {...p} />} />
        <Route path="/terms" element={<Terms {...p} />} />
        <Route path="/guide" element={<GuideIndex {...p} lang="en" />} />
        <Route path="/guide/:slug" element={<GuideChapter {...p} lang="en" />} />
        <Route path="/ne/guide" element={<GuideIndex {...p} lang="ne" />} />
        <Route path="/ne/guide/:slug" element={<GuideChapter {...p} lang="ne" />} />
        <Route path="*" element={<NotFound {...p} />} />
      </Routes>
    </Suspense>
  );
}
