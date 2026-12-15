/*
 * Shared frame for the public pages: header, footer, screenshots and page metadata.
 * Design notes (CLAUDE.md): the app's own colours and fonts, so site and product read as one brand;
 * real screenshots of the demo company; no stats rows, logo rows, testimonials or glow effects.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { COMPANY, FEATURES, SITE_URL, pageMeta } from './content';

/* Keeps the browser's title, description and canonical link in step with the page (the pre-renderer writes the same tags). */
export function usePageMeta(path: string, fallbackTitle?: string) {
  useEffect(() => {
    const meta = pageMeta(path);
    document.title = meta?.title ?? fallbackTitle ?? 'Hisaab';
    const set = (selector: string, make: () => HTMLElement, attr: string, value: string) => {
      let el = document.head.querySelector<HTMLElement>(selector);
      if (!el) {
        el = make();
        document.head.appendChild(el);
      }
      el.setAttribute(attr, value);
    };
    if (meta) {
      set(
        'meta[name="description"]',
        () => Object.assign(document.createElement('meta'), { name: 'description' }),
        'content',
        meta.description,
      );
      set(
        'link[rel="canonical"]',
        () => Object.assign(document.createElement('link'), { rel: 'canonical' }),
        'href',
        SITE_URL + meta.path,
      );
    }
  }, [path, fallbackTitle]);
}

function useTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
}

function Brand({ size = 34 }: { size?: number }) {
  return (
    <Link to="/" className="site-brand" aria-label="Hisaab home">
      <img src="/hisaab.svg" alt="" width={size} height={size} />
      <span>
        hisaab<span className="brand-period">.</span>
      </span>
    </Link>
  );
}

function SiteNav({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <header className="site-top">
      <div className="site-wrap site-top-row">
        <Brand />
        <button
          className="site-menu-button"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
          <span className="sr-only">Menu</span>
        </button>
        <nav id="site-nav" className={`site-nav${open ? ' open' : ''}`} aria-label="Site">
          <NavLink to="/features">Features</NavLink>
          <NavLink to="/pricing">Pricing</NavLink>
          <NavLink to="/about">About</NavLink>
          <NavLink to="/contact">Contact</NavLink>
          {signedIn ? (
            <Link className="site-cta" to="/">
              Open dashboard
            </Link>
          ) : (
            <Link className="site-cta" to="/login">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="site-wrap site-foot-grid">
        <div>
          <Brand size={30} />
          <p>Billing, stock and accounting for Nepali businesses.</p>
          <p lang="ne">व्यवसायको स्पष्ट हिसाब।</p>
        </div>
        <nav aria-label="Product">
          <h2>Product</h2>
          <Link to="/features">All features</Link>
          {FEATURES.slice(0, 5).map(f => (
            <Link key={f.slug} to={`/features/${f.slug}`}>
              {f.name}
            </Link>
          ))}
          <Link to="/pricing">Pricing</Link>
        </nav>
        <nav aria-label="Company">
          <h2>Company</h2>
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/faq">Questions</Link>
          <Link to="/security">Security</Link>
        </nav>
        <nav aria-label="Legal">
          <h2>Legal</h2>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/login">Sign in</Link>
        </nav>
      </div>
      <div className="site-wrap site-foot-base">
        <span>© 2026 {COMPANY.name}</span>
        <a href={COMPANY.url}>techsangi.com.np</a>
      </div>
    </footer>
  );
}

export function Page({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  useTop();
  return (
    <div className="site">
      <a className="skip-link" href="#site-main">
        Skip to content
      </a>
      <SiteNav signedIn={signedIn} />
      <main id="site-main">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function Shot({
  src,
  alt,
  eager,
  className = '',
}: {
  src: string;
  alt: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <img
      className={`site-shot ${className}`}
      src={`/site/${src}.webp`}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

export function PrimaryAction({ signedIn, label = 'Sign in' }: { signedIn: boolean; label?: string }) {
  return signedIn ? (
    <Link className="site-button primary" to="/">
      Open dashboard
    </Link>
  ) : (
    <Link className="site-button primary" to="/login">
      {label}
    </Link>
  );
}

export function Closing({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="site-close">
      <div className="site-wrap">
        <h2>Open your books.</h2>
        <p>
          {signedIn
            ? 'You are signed in. Your dashboard is one click away.'
            : 'Already have a workspace? Sign in to pick up where you left off. New to Hisaab? Choose a plan and we will set you up.'}
        </p>
        <div className="site-actions">
          <PrimaryAction signedIn={signedIn} label="Sign in to Hisaab" />
          {!signedIn && (
            <Link className="site-button on-dark" to="/pricing">
              See plans
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function PageHead({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <section className="site-section site-page-head">
      <div className="site-wrap">
        <h1>{title}</h1>
        {lede && <p className="site-lede">{lede}</p>}
        {children}
      </div>
    </section>
  );
}
