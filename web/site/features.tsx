import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { FEATURES, featureBySlug, type Feature } from './content';
import { Closing, Page, PrimaryAction, Shot, usePageMeta } from './layout';

/* The eight features as the three jobs a shop does: what it sells, what it buys and holds, and its books. */
const CHAPTERS: [string, string[]][] = [
  ['Selling', ['billing', 'collections', 'jobs']],
  ['Buying and stock', ['purchases', 'stock']],
  ['Books and control', ['reports', 'nepali', 'team']],
];
const bySlug = (s: string) => FEATURES.find(f => f.slug === s)!;
const GROUPS = CHAPTERS.map(([name, slugs]) => [name, slugs.map(bySlug)] as const);
const ORDER: Feature[] = GROUPS.flatMap(([, fs]) => fs);

export function FeaturesIndex({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/features');
  const [active, setActive] = useState(ORDER[0].slug);
  const current = bySlug(active);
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
        <div className="site-wrap fx-contents">
          <div className="fx-list">
            {GROUPS.map(([name, fs]) => (
              <section key={name} className="fx-chapter" aria-labelledby={`ch-${fs[0].slug}`}>
                <h2 id={`ch-${fs[0].slug}`}>{name}</h2>
                <ul>
                  {fs.map(f => (
                    <li key={f.slug}>
                      <Link
                        to={`/features/${f.slug}`}
                        className={`fx-row${f.slug === active ? ' is-on' : ''}`}
                        onMouseEnter={() => setActive(f.slug)}
                        onFocus={() => setActive(f.slug)}
                      >
                        <span className="fx-name">{f.name}</span>
                        <span className="fx-short">{f.short}</span>
                        <Shot src={f.image} alt="" className="fx-thumb" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {/* A picture of the row being pointed at; the rows themselves carry all the words. */}
          <div className="fx-preview" aria-hidden="true">
            <div className="fx-frame">
              {ORDER.map(f => (
                <Shot
                  key={f.slug}
                  src={f.image}
                  alt=""
                  eager={f.slug === ORDER[0].slug}
                  className={`${f.wide === false ? 'tall ' : ''}${f.slug === active ? 'is-on' : ''}`}
                />
              ))}
            </div>
            <p className="fx-caption">{current.lede}</p>
          </div>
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
  const i = ORDER.indexOf(f);
  const prev = ORDER[(i - 1 + ORDER.length) % ORDER.length];
  const next = ORDER[(i + 1) % ORDER.length];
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
        <div className="site-wrap fx-body">
          <nav className="fx-rail" aria-label="All features">
            {GROUPS.map(([name, fs]) => (
              <div key={name}>
                <p>{name}</p>
                <ul>
                  {fs.map(g => (
                    <li key={g.slug}>
                      <NavLink to={`/features/${g.slug}`}>{g.name}</NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="fx-main">
            <h2>What you can do</h2>
            <dl className="fx-points">
              {f.points.map(([t, d]) => (
                <div key={t}>
                  <dt>{t}</dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
            {f.steps && (
              <>
                <h2 className="fx-steps-title">How a job moves</h2>
                <ol className="fx-steps">
                  {f.steps.map(s => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </>
            )}
            <nav className="fx-pager" aria-label="More features">
              {(
                [
                  ['Previous', prev],
                  ['Next', next],
                ] as const
              ).map(([label, g]) => (
                <Link key={label} to={`/features/${g.slug}`} className="fx-page">
                  <Shot src={g.image} alt="" className="fx-thumb" />
                  <span>
                    <small>{label}</small>
                    <strong>{g.name}</strong>
                    <span>{g.short}</span>
                  </span>
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}
