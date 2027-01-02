/*
 * The home page, v2 (docs/landing-v2-plan.md): "From scattered records to financial clarity".
 * Signature: the scroll scene (LedgerTransformation). Everything else stays quiet and plays once.
 * All demonstration figures are fictional and come from components/demo.ts.
 */
import { Link } from 'react-router-dom';
import { FAQ, PLANS } from './content';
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

/* The questions a first-time visitor asks before starting a trial; the rest live on /faq. */
const LANDING_FAQ = [0, 3, 4, 5, 9, 11].map(i => FAQ[i]);

/* The cheapest plan, for the "after the trial" line under the hero button. */
const FROM_NPR = Math.min(...PLANS.flatMap(p => (p.monthly === null ? [] : [p.monthly])));

export function Landing({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/');
  const trial = useTrial();
  return (
    <Page signedIn={signedIn}>
      <section className="hero" aria-labelledby="hero-headline">
        <div className="site-wrap hero-grid">
          <div className="hero-copy">
            {/* Says what the product does in the owner's words: you write the bill, the books follow (the scroll
                scene below shows exactly that). */}
            <h1 id="hero-headline">Write the bill. Hisaab keeps the books.</h1>
            <p className="hero-lede">
              Make a sale in under a minute, in Nepali or English. Stock, cash, bank, what customers owe and your ledger
              all update from that one bill, so you know today’s profit before you close the shutter.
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
                <Link className="site-button primary" to="/contact">
                  Contact us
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
                Every Pro feature free for {trial.days} days, with no payment or card to start. Then plans from NPR{' '}
                {FROM_NPR.toLocaleString('en-IN')} a month, paid by QR. If you don’t choose one, your books stay
                readable.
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
