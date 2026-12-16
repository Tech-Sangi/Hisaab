import { Link, useParams } from 'react-router-dom';
import { FEATURES, featureBySlug } from './content';
import { Closing, Page, PrimaryAction, Shot, usePageMeta } from './layout';

export function FeaturesIndex({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/features');
  return (
    <Page signedIn={signedIn}>
      <section className="site-section site-page-head">
        <div className="site-wrap">
          <h1>Features</h1>
          <p className="site-lede">
            Eight parts of one system. Each one posts to the same books, so a sale, its stock and its payment always
            agree.
          </p>
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap site-index">
          {FEATURES.map(f => (
            <Link key={f.slug} to={`/features/${f.slug}`} className="site-index-item">
              <Shot src={f.image} alt="" className={f.wide === false ? 'tall' : ''} />
              <div>
                <h2>{f.name}</h2>
                <p>{f.short}</p>
                <span className="site-more">Read more</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function FeaturePage({ signedIn }: { signedIn: boolean }) {
  const { slug } = useParams();
  const f = featureBySlug(slug);
  usePageMeta(f ? `/features/${f.slug}` : '/features/missing', 'Feature not found · Hisaab');
  if (!f)
    return (
      <Page signedIn={signedIn}>
        <section className="site-section site-page-head">
          <div className="site-wrap">
            <h1>That feature page doesn’t exist</h1>
            <p className="site-lede">
              <Link to="/features">See all features</Link>
            </p>
          </div>
        </section>
      </Page>
    );
  const i = FEATURES.indexOf(f);
  const next = FEATURES[(i + 1) % FEATURES.length];
  return (
    <Page signedIn={signedIn}>
      <section className="site-section site-page-head">
        <div className="site-wrap site-feature-head">
          <div>
            <nav aria-label="Breadcrumb" className="site-crumbs">
              <Link to="/features">Features</Link> <span aria-hidden="true">/</span>{' '}
              <span aria-current="page">{f.name}</span>
            </nav>
            <h1>{f.headline}</h1>
            <p className="site-lede">{f.lede}</p>
            <div className="site-actions">
              {signedIn ? (
                <PrimaryAction signedIn />
              ) : (
                <Link className="site-button primary" to="/pricing">
                  See plans and pricing
                </Link>
              )}
              {!signedIn && (
                <Link className="site-button" to="/login">
                  Sign in
                </Link>
              )}
            </div>
          </div>
          <Shot src={f.image} alt={f.alt} eager className={f.wide === false ? 'tall' : ''} />
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap">
          <h2>What you can do</h2>
          <dl className="site-points">
            {f.points.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
          {f.steps && (
            <>
              <h2 className="site-steps-title">How a job moves</h2>
              <ol className="site-steps">
                {f.steps.map(s => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </>
          )}
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap site-next">
          <p>
            Next: <Link to={`/features/${next.slug}`}>{next.name}</Link>,{' '}
            {next.short.charAt(0).toLowerCase() + next.short.slice(1)}
          </p>
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}
