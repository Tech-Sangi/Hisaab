import { Link } from 'react-router-dom';
import { PLANS } from '../content';
import { TRIAL_PATH, useTrial } from '../hooks/useTrial';

interface PricingTeaserProps {
  signedIn: boolean;
}

export function PricingTeaser({ signedIn }: PricingTeaserProps) {
  const trial = useTrial();
  const tryFree = trial.open && !signedIn;
  return (
    <section className="site-section pricing-teaser" aria-labelledby="pricing-teaser-heading">
      <div className="site-wrap">
        <h2 id="pricing-teaser-heading" className="pricing-teaser__title">
          One monthly price for your business
        </h2>
        {/* Only what PLANS shows: every plan has sales, stock, payments and reports; higher plans add team size,
            warehouses and the job board. */}
        <p className="pricing-teaser__desc">
          No charge per bill or per user. Every plan keeps your sales, purchases, stock, payments and reports; higher
          plans add more people, more warehouses and the job board.
          {tryFree && ` Try any of them free for ${trial.days} days first.`}
        </p>
        <div className="pricing-teaser__cards">
          {PLANS.map(plan => (
            <article
              key={plan.id}
              className={`pricing-card${plan.id === 'pro' ? ' pricing-card--featured' : ''}`}
              aria-labelledby={`teaser-${plan.id}`}
            >
              {/* Same pick as the pricing page: most shops that outgrow one counter have staff. */}
              {plan.id === 'pro' && <p className="pricing-card__flag">For shops with staff</p>}
              <h3 id={`teaser-${plan.id}`} className="pricing-card__name">
                {plan.name}
              </h3>
              <div className="pricing-card__price">
                {plan.monthly !== null && <span className="pricing-card__currency">NPR</span>}
                {plan.monthly !== null ? plan.monthly.toLocaleString('en-IN') : 'Custom'}
                <span className="pricing-card__period">{plan.monthly !== null ? '/month' : ''}</span>
              </div>
              <ul className="pricing-card__features">
                {plan.includes.map((feature, i) => (
                  <li key={i}>{feature}</li>
                ))}
              </ul>
              <Link
                className={`site-button pricing-card__cta${plan.id === 'pro' ? ' primary' : ''}`}
                to={
                  signedIn
                    ? '/'
                    : tryFree && plan.monthly !== null
                      ? TRIAL_PATH
                      : `/contact?plan=${encodeURIComponent(plan.name)}#message`
                }
              >
                {signedIn ? 'Open dashboard' : tryFree && plan.monthly !== null ? 'Start free trial' : plan.cta}
              </Link>
            </article>
          ))}
        </div>
        <p className="pricing-teaser__note">
          <Link to="/pricing" className="pricing-teaser__link">
            Compare the plans in full
          </Link>
        </p>
      </div>
    </section>
  );
}
