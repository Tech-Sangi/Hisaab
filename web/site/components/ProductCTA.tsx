/* The closing ask: book a demo (the contact page, where Tech Sangi sets up workspaces) or compare plans. */
import { Link } from 'react-router-dom';

export function ProductCTA({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="cta" aria-labelledby="cta-heading">
      <div className="site-wrap cta-grid">
        <div>
          <h2 id="cta-heading">Close this month on paper. Open the next one in Hisaab.</h2>
          <p>
            Book a demo and we will walk through Hisaab with the kind of bills your business writes, then set up your
            workspace and your first Owner account.
          </p>
        </div>
        <div className="cta-actions">
          {signedIn ? (
            <Link className="site-button primary" to="/">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link className="site-button primary" to="/contact#demo">
                Book a demo
              </Link>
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
