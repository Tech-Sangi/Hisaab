/*
 * The home page, v2 (docs/landing-v2-plan.md): "From scattered records to financial clarity".
 * Signature: the scroll scene (LedgerTransformation). Everything else stays quiet and plays once.
 * All demonstration figures are fictional and come from components/demo.ts.
 */
import { Link } from 'react-router-dom';
import { FAQ } from './content';
import { Page, usePageMeta } from './layout';
import { faqId } from './company';
import { HeroDashboard } from './components/HeroDashboard';
import { LedgerTransformation } from './components/LedgerTransformation';
import { AnimatedFeatureGrid } from './components/AnimatedFeatureGrid';
import { FinanceEcosystem } from './components/FinanceEcosystem';
import { LocalizedAccountingPreview } from './components/LocalizedAccountingPreview';
import { IndustryShowcase } from './components/IndustryShowcase';
import { HonestRules } from './components/HonestRules';
import { PricingTeaser } from './components/PricingTeaser';
import { ProductCTA } from './components/ProductCTA';
import { TRIAL_PATH, useTrial } from './hooks/useTrial';

/* The questions a first-time visitor asks before booking a demo; the rest live on /faq. */
const LANDING_FAQ = [0, 3, 4, 5, 9, 11].map(i => FAQ[i]);

export function Landing({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/');
  const trial = useTrial();
  return (
    <Page signedIn={signedIn}>
      <section className="hero" aria-labelledby="hero-headline">
        <div className="site-wrap hero-grid">
          <div className="hero-copy">
            <h1 id="hero-headline">Know your business. Grow with clarity.</h1>
            <p className="hero-lede">
              Manage your accounting, sales, purchases and inventory in one place. Built for businesses in Nepal.
            </p>
            <p className="hero-ne" lang="ne">
              हरेक कारोबारको स्पष्ट हिसाब।
            </p>
            <div className="hero-actions">
              {signedIn ? (
                <Link className="site-button primary" to="/">
                  Open dashboard
                </Link>
              ) : trial.open ? (
                <Link className="site-button primary" to={TRIAL_PATH}>
                  Start {trial.days}-day free trial
                </Link>
              ) : (
                <Link className="site-button primary" to="/contact#demo">
                  Book a demo
                </Link>
              )}
              {!signedIn && trial.open ? (
                <Link className="site-button" to="/pricing">
                  See plans and pricing
                </Link>
              ) : (
                <Link className="site-button" to="/features">
                  Explore Hisaab
                </Link>
              )}
            </div>
            {!signedIn && trial.open && (
              <p className="hero-trial">
                Every Pro feature for {trial.days} days. No payment to start. When it ends, your books stay readable
                until you choose a plan.
              </p>
            )}
            {!signedIn && (
              <p className="hero-signin">
                Already use Hisaab? <Link to="/login">Sign in</Link>
              </p>
            )}
          </div>
          <HeroDashboard />
        </div>
      </section>

      <LedgerTransformation />
      <AnimatedFeatureGrid />
      <FinanceEcosystem />
      <LocalizedAccountingPreview />
      <IndustryShowcase />
      <HonestRules />
      <PricingTeaser signedIn={signedIn} />

      <section className="site-section lfaq" aria-labelledby="lfaq-heading">
        <div className="site-wrap lfaq-grid">
          <div>
            <h2 id="lfaq-heading">Questions owners ask first</h2>
            <p>
              <Link to="/faq">All questions and answers</Link>
            </p>
          </div>
          <div className="site-faq">
            {LANDING_FAQ.map(([q, a]) => (
              <details key={q} id={`home-${faqId(q)}`}>
                <summary>
                  <h3>{q}</h3>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <ProductCTA signedIn={signedIn} />
    </Page>
  );
}
