import { Link, Route, Routes } from 'react-router-dom';
import { Landing } from './landing-new';
import { FeaturePage, FeaturesIndex } from './features';
import { About, Contact, Faq, Pricing, Security } from './company';
import { Privacy, Terms } from './legal';
import { Page, usePageMeta } from './layout';

export { PUBLIC_PATHS } from './content';

export function NotFound({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/404', 'Page not found · Hisaab');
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
      <Route path="*" element={<NotFound {...p} />} />
    </Routes>
  );
}
