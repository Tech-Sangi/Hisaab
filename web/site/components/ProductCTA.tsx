/* The closing ask: start the free trial, with the three things that happen when you do, so nobody has to
   guess what sign-up involves. A server with sign-up closed (see useTrial) asks people to contact Tech Sangi
   instead. Either way, compare plans. */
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
            <>
              <p>Your workspace is ready in about three minutes. This is all it takes:</p>
              {/* The real sign-up, in order: it is a sequence, so it is numbered. */}
              <ol className="cta-steps">
                <li>Enter your business name, your name, your email and a password.</li>
                <li>Type the 6-digit code we email you.</li>
                <li>
                  Your workspace opens with {trial.days} days of every Pro feature. Add your first bill straight away.
                </li>
              </ol>
            </>
          ) : (
            <p>Tell Tech Sangi about your business and we will set up your workspace and your first Owner account.</p>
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
                  Start your {trial.days}-day free trial
                </Link>
              ) : (
                <Link className="site-button primary" to="/contact">
                  Contact us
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
