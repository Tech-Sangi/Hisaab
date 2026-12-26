/* The closing ask: start a free trial where this server allows sign-up, otherwise book a demo (the contact page,
   where Tech Sangi sets up workspaces); either way, compare plans. */
import { Link } from 'react-router-dom';
import { TRIAL_PATH, useTrial } from '../hooks/useTrial';

export function ProductCTA({ signedIn }: { signedIn: boolean }) {
  const trial = useTrial();
  return (
    <section className="cta" aria-labelledby="cta-heading">
      <div className="site-wrap cta-grid">
        <div>
          <h2 id="cta-heading">Close this month on paper. Open the next one in Hisaab.</h2>
          {trial.open ? (
            <p>
              Start a {trial.days}-day free trial with every Pro feature and set up your business in a few minutes. Want
              a guided start instead? <Link to="/contact#demo">Book a demo</Link> and we will walk through Hisaab with
              the kind of bills your business writes.
            </p>
          ) : (
            <p>
              Book a demo and we will walk through Hisaab with the kind of bills your business writes, then set up your
              workspace and your first Owner account.
            </p>
          )}
        </div>
        <div className="cta-actions">
          {signedIn ? (
            <Link className="site-button primary" to="/">
              Open dashboard
            </Link>
          ) : (
            <>
              {trial.open ? (
                <Link className="site-button primary" to={TRIAL_PATH}>
                  Start free trial
                </Link>
              ) : (
                <Link className="site-button primary" to="/contact#demo">
                  Book a demo
                </Link>
              )}
              <Link className="site-button" to="/pricing">
                See plans and pricing
              </Link>
              <p>
                Already have a workspace? <Link to="/login">Sign in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
