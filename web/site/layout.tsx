/*
 * Shared frame for the public pages: header, footer, screenshots and page metadata.
 * Design notes (CLAUDE.md): the app's own colours and fonts, so site and product read as one brand;
 * real screenshots of the demo company; no stats rows, logo rows, testimonials or glow effects.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { COMPANY, SITE_URL, pageMeta, PUBLIC_PATHS } from './content';
import { loadGuide } from './guide/load';
import { TRIAL_PATH, useTrial } from './hooks/useTrial';

/* Intrinsic sizes of public/site screenshots, so the page reserves their space and nothing jumps as they load. */
const SHOT_SIZES: Record<string, [number, number]> = {
  collect: [1400, 806],
  imports: [1300, 981],
  insights: [1300, 944],
  inventory: [1300, 1002],
  jobs: [1300, 936],
  overview: [1600, 1000],
  periods: [1300, 930],
  'phone-overview': [520, 1125],
  'phone-sale': [520, 1125],
  receipt: [1300, 944],
  reports: [1300, 944],
  'sale-posted': [1300, 903],
  sale: [1300, 1176],
  statement: [1300, 903],
  team: [1300, 962],
};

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

/* Set after the first page shows: later page changes move keyboard and screen-reader focus to the new page's heading. */
let arrived = false;

function useTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      const heading = arrived ? document.querySelector<HTMLElement>('#site-main h1') : null;
      arrived = true;
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      return;
    }
    arrived = true;
    // Arriving on /faq#question from another page: bring that answer into view.
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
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
  const trial = useTrial();
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  // While the phone menu is open: page behind it stays put, and Esc closes it and returns focus to the button.
  useEffect(() => {
    if (!open) return;
    document.documentElement.classList.add('site-menu-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.classList.remove('site-menu-open');
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <header className="site-top">
      <div className="site-wrap site-top-row">
        <Brand />
        <button
          ref={button}
          className="site-menu-button"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen(!open)}
        >
          <Menu size={22} className="icon-menu" aria-hidden="true" />
          <X size={22} className="icon-close" aria-hidden="true" />
          <span className="sr-only">Menu</span>
        </button>
        <nav id="site-nav" className={`site-nav${open ? ' open' : ''}`} aria-label="Site">
          <NavLink to="/features" data-label="Features">
            Features
          </NavLink>
          <NavLink to="/pricing" data-label="Pricing">
            Pricing
          </NavLink>
          <NavLink to="/guide" data-label="Guide" onPointerEnter={loadGuide} onFocus={loadGuide}>
            Guide
          </NavLink>
          <NavLink to="/about" data-label="About">
            About
          </NavLink>
          <NavLink to="/contact" data-label="Contact">
            Contact
          </NavLink>
          {signedIn ? (
            <Link className="site-cta" to="/">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link className="site-signin" to="/login" data-label="Sign in">
                Sign in
              </Link>
              {trial.open ? (
                <>
                  <Link className="site-signin" to="/contact#demo" data-label="Book a demo">
                    Book a demo
                  </Link>
                  <Link className="site-cta" to={TRIAL_PATH}>
                    Start free trial
                  </Link>
                </>
              ) : (
                <Link className="site-cta" to="/contact#demo">
                  Book a demo
                </Link>
              )}
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

/* A ledger-page foot rather than a template's four columns: the brand and its line on the left, every page in one
   wrapping list on the right, and a ruled base line. */
function SiteFooter() {
  const links: [string, string][] = [
    ['/features', 'Features'],
    ['/pricing', 'Pricing'],
    ['/about', 'About'],
    ['/contact', 'Contact'],
    ['/guide', 'User guide'],
    ['/ne/guide', 'प्रयोगकर्ता गाइड'],
    ['/faq', 'Questions'],
    ['/security', 'Security'],
    ['/privacy', 'Privacy'],
    ['/terms', 'Terms'],
    ['/login', 'Sign in'],
  ];
  return (
    <footer className="site-foot">
      <div className="site-wrap site-foot-grid">
        <div>
          <Brand size={30} />
          <p>The books for Nepal’s shops, wholesalers and print shops.</p>
          <p lang="ne">व्यवसायको स्पष्ट हिसाब।</p>
        </div>
        <nav aria-label="Footer">
          <ul className="site-foot-links">
            {links.map(([to, label]) => (
              <li key={to}>
                <Link to={to} lang={to.startsWith('/ne/') ? 'ne' : undefined}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="site-wrap site-foot-base">
        <span>© 2026 {COMPANY.name}</span>
        <a href={COMPANY.url}>techsangi.com.np</a>
      </div>
    </footer>
  );
}

const PUBLIC = new Set(PUBLIC_PATHS);

/* Moving between public pages cross-fades the content while the header and footer stay put (View Transitions,
   where the browser has them; elsewhere the change is instant as before). */
function useSoftNavigation() {
  const navigate = useNavigate();
  // Runs in the capture phase, before React Router's own <Link> handler, which it then stands in for.
  return (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target || a.origin !== location.origin || !PUBLIC.has(a.pathname)) return;
    if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (a.pathname === location.pathname && a.hash) return;
    e.preventDefault();
    e.stopPropagation();
    const to = a.pathname + a.search + a.hash;
    document.startViewTransition(() => flushSync(() => navigate(to)));
  };
}

export function Page({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  useTop();
  const onClick = useSoftNavigation();
  return (
    <div className="site" onClickCapture={onClick}>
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
  const [w, h] = SHOT_SIZES[src] ?? [1300, 940];
  return (
    <img
      className={`site-shot ${className}`}
      src={`/site/${src}.webp`}
      alt={alt}
      width={w}
      height={h}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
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
  const onPricing = useLocation().pathname === '/pricing';
  const trial = useTrial();
  return (
    <section className="site-close">
      <div className="site-wrap">
        <h2>Open your books.</h2>
        {signedIn ? (
          <>
            <p>You are signed in. Your dashboard is one click away.</p>
            <div className="site-actions">
              <PrimaryAction signedIn />
            </div>
          </>
        ) : (
          <>
            <p>
              {trial.open
                ? `Try every Pro feature free for ${trial.days} days. No payment to start.`
                : onPricing
                  ? 'Tell us which plan suits you and we will set up your workspace and your first Owner account.'
                  : 'Choose a plan and we will set up your workspace and your first Owner account.'}
            </p>
            <div className="site-actions">
              {trial.open ? (
                <Link className="site-button primary" to={TRIAL_PATH}>
                  Start free trial
                </Link>
              ) : onPricing ? (
                <a className="site-button primary" href={COMPANY.url}>
                  Contact Tech Sangi
                </a>
              ) : (
                <Link className="site-button primary" to="/pricing">
                  See plans and pricing
                </Link>
              )}
            </div>
            <p className="site-close-signin">
              Already have a workspace? <Link to="/login">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </section>
  );
}

export function PageHead({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <section className="site-section site-page-head">
      <div className="site-wrap">
        <h1>{title}</h1>
        <span className="site-rule" aria-hidden="true" />
        {lede && <p className="site-lede">{lede}</p>}
        {children}
      </div>
    </section>
  );
}
