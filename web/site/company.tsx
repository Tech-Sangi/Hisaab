import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check } from 'lucide-react';
import { COMPANY, FAQ, PLANS, npr } from './content';
import { Closing, Page, PageHead, Shot, usePageMeta } from './layout';
import { DemoRequestForm } from './components/DemoRequestForm';
import { TRIAL_PATH, useTrial } from './hooks/useTrial';

/* Stable anchor for a question, so the landing page and search results can link straight to an answer. */
export const faqId = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

/* Counts a figure to its new value (250 ms) so a price change is seen, not just swapped. */
function useTicker(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const now = useRef(value); // the figure on screen, so an interrupted count carries on from where it is
  useEffect(() => {
    const start = from.current;
    if (start === value || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = now.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 250);
      const eased = 1 - (1 - k) ** 3;
      const v = Math.round((start + (value - start) * eased) / 50) * 50;
      now.current = k === 1 ? value : v;
      setShown(now.current);
      if (k < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      from.current = now.current;
    };
  }, [value]);
  return shown;
}

function Price({ monthly, yearly }: { monthly: number; yearly: boolean }) {
  const shown = useTicker(yearly ? monthly * 10 : monthly);
  return (
    <>
      <strong aria-hidden="true">{npr(shown)}</strong>
      <span aria-hidden="true">{yearly ? 'per year' : 'per month'}</span>
      {/* Screen readers hear the final price once, not every tick. */}
      <span className="sr-only" aria-live="polite">
        {npr(yearly ? monthly * 10 : monthly)} {yearly ? 'per year' : 'per month'}
      </span>
    </>
  );
}

export function Pricing({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/pricing');
  const trial = useTrial();
  const [yearly, setYearly] = useState(false);
  const toggle = useRef<HTMLDivElement>(null);
  // Places the sliding highlight under whichever period is chosen.
  useLayoutEffect(() => {
    const group = toggle.current;
    const on = group?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!group || !on) return;
    group.style.setProperty('--pill-x', `${on.offsetLeft - 4}px`);
    group.style.setProperty('--pill-w', `${on.offsetWidth}px`);
    group.classList.add('ready');
  }, [yearly]);
  return (
    <Page signedIn={signedIn}>
      <PageHead
        title="Plans and pricing"
        lede="One set of books per company, with every report included. Pay monthly, or yearly and get two months free."
      >
        <div ref={toggle} className="site-billing" role="group" aria-label="Billing period">
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
            Monthly
          </button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
            Yearly <span>2 months free</span>
          </button>
        </div>
      </PageHead>
      <section className="site-section site-tight">
        {trial.open && !signedIn && (
          <div className="site-wrap">
            <p className="site-trial-line">
              <strong>Try any plan free for {trial.days} days.</strong> Your trial has every Pro feature and needs no
              payment. Choose a plan inside Hisaab when you are ready, and pay by QR.
            </p>
          </div>
        )}
        <div className="site-wrap site-plans">
          {PLANS.map(plan => (
            <article
              key={plan.id}
              className={`site-plan${plan.id === 'pro' ? ' featured' : ''}`}
              aria-labelledby={`plan-${plan.id}`}
            >
              {plan.id === 'pro' && <p className="site-plan-flag">For shops with staff</p>}
              <h2 id={`plan-${plan.id}`}>{plan.name}</h2>
              <p className="site-plan-for">{plan.for}</p>
              <p className="site-price">
                {plan.monthly === null ? <strong>Custom</strong> : <Price monthly={plan.monthly} yearly={yearly} />}
              </p>
              <p className="site-save" aria-live="polite">
                {plan.monthly === null
                  ? 'Quoted for your set-up'
                  : yearly
                    ? `You save ${npr(plan.monthly * 2)} a year`
                    : ''}
              </p>
              {trial.open && !signedIn && plan.monthly !== null ? (
                <Link className={`site-button${plan.id === 'pro' ? ' primary' : ''}`} to={TRIAL_PATH}>
                  Start free trial
                </Link>
              ) : (
                <Link
                  className={`site-button${plan.id === 'pro' ? ' primary' : ''}`}
                  to={`/contact?plan=${encodeURIComponent(plan.name)}#message`}
                >
                  {plan.cta}
                </Link>
              )}
              <ul>
                {plan.includes.map(item => (
                  <li key={item}>
                    <Check size={18} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <div className="site-wrap">
          <p className="site-fineprint">
            Prices are in Nepalese rupees. Every plan includes updates, hourly backups and support by email.
          </p>
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap">
          <h2>Questions about plans</h2>
          <dl className="site-points">
            <div>
              <dt>Can I change plans later?</dt>
              <dd>Yes. Move up or down at any time; your records stay exactly as they are.</dd>
            </div>
            <div>
              <dt>Is there a setup fee?</dt>
              <dd>
                No for Basic and Pro. Enterprise set-ups that include moving your old records are quoted separately.
              </dd>
            </div>
            <div>
              <dt>What if I stop?</dt>
              <dd>You can export your records to CSV first. They are yours.</dd>
            </div>
            <div>
              <dt>What happens when my trial or plan ends?</dt>
              <dd>
                Nothing is deleted or locked away. You can still sign in, read every record and export it; Hisaab only
                stops new entries until you choose a plan.
              </dd>
            </div>
            <div>
              <dt>Does the price include VAT billing?</dt>
              <dd>
                Hisaab is not yet IRD-certified, so VAT tax invoices are not available on any plan. See{' '}
                <Link to="/faq">questions and answers</Link>.
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function About({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/about');
  return (
    <Page signedIn={signedIn}>
      <PageHead title="From the bahi-khata to books that always balance" />
      <section className="site-section site-tight">
        <div className="site-wrap site-prose-grid">
          <div className="site-prose">
            <p>
              Most small businesses in Nepal still keep their accounts in a red cloth-bound bahi-khata, a notebook of
              dues, or a spreadsheet that only one person understands. It works until the month a total does not match,
              a customer disputes a balance, or the accountant needs figures by tomorrow.
            </p>
            <p>
              Hisaab keeps the habits that work (a bill for every sale, a receipt for every payment, the double rule
              under a final total) and does the bookkeeping underneath. Each bill becomes balanced ledger lines, stock
              moves with it, and the reports always agree with each other because they come from the same entries.
            </p>
            <h2>What we hold ourselves to</h2>
            <ul>
              <li>
                <strong>Plain language first.</strong> Buttons say what they do. Screens use the words shopkeepers use,
                in English and Nepali.
              </li>
              <li>
                <strong>Honest records.</strong> Posted entries are never edited or deleted; corrections are visible.
              </li>
              <li>
                <strong>Built for a phone at the counter</strong> as much as for a laptop in the office.
              </li>
              <li>
                <strong>Saying what we don’t do.</strong> Hisaab is not yet IRD-certified billing software, and we say
                so wherever it matters.
              </li>
            </ul>
            <h2>Who builds Hisaab</h2>
            <p>
              Hisaab is designed and built in Nepal by <a href={COMPANY.url}>{COMPANY.name}</a>, working with shop
              owners, a print shop and accountants who use it every day.
            </p>
          </div>
          <Shot src="reports" alt="The profit and loss report in Hisaab, with a chart of how sales became profit." />
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function Contact({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/contact');
  const trial = useTrial();
  return (
    <Page signedIn={signedIn}>
      <PageHead
        title="Talk to us"
        lede="Hisaab is built and supported in Nepal by Tech Sangi. Ask us anything before you start, or get help once you have."
      />
      <section className="site-section site-tight">
        <div className="site-wrap contact-grid">
          <article id="message" className="contact-form" aria-labelledby="message-title">
            <h2 id="message-title">Send us a message</h2>
            <p>
              Which plan suits your shop, how to bring in your old records, Enterprise for several companies: ask here.
              Only your name, your business and an email or phone number are needed.
            </p>
            <DemoRequestForm />
          </article>
          <aside className="contact-side">
            {trial.open && !signedIn && (
              <section aria-labelledby="start-title">
                <h2 id="start-title">Want to start now?</h2>
                <p>
                  You don’t need to talk to us first. Create your workspace yourself and use every Pro feature free for{' '}
                  {trial.days} days; nothing to pay until you choose a plan.
                </p>
                <p>
                  <Link className="site-button primary" to={TRIAL_PATH}>
                    Start free trial
                  </Link>
                </p>
                <p className="site-fineprint">
                  Not sure which plan? <Link to="/pricing">Compare plans</Link>.
                </p>
              </section>
            )}
            <section aria-labelledby="help-title">
              <h2 id="help-title">Help with your account</h2>
              <p>
                Forgot your password? Use <Link to="/login">Forgot password</Link> on the sign-in page. Staff can also
                ask their company’s Owner to set a temporary password.
              </p>
              <p>
                For anything else, contact your company’s Owner first, or reach us at{' '}
                <a href={COMPANY.url}>techsangi.com.np</a>.
              </p>
            </section>
            <section aria-labelledby="security-title">
              <h2 id="security-title">Report a security problem</h2>
              <p>
                Found something that could expose someone’s records? Please tell us privately rather than in public. See{' '}
                <Link to="/security">Security</Link> for how.
              </p>
            </section>
          </aside>
        </div>
      </section>
    </Page>
  );
}

export function Faq({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/faq');
  const open = decodeURIComponent(useLocation().hash.slice(1));
  return (
    <Page signedIn={signedIn}>
      <PageHead
        title="Questions and answers"
        lede="Straight answers about what Hisaab does, what it doesn’t, and how your records are kept."
      />
      <section className="site-section site-tight">
        <div className="site-wrap site-faq">
          {FAQ.map(([q, a]) => (
            <details key={q} id={faqId(q)} open={open === faqId(q) || undefined}>
              <summary>
                <h2>{q}</h2>
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <Closing signedIn={signedIn} />
    </Page>
  );
}

export function Security({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/security');
  const items: [string, string][] = [
    [
      'Each company stands alone',
      'Every record belongs to one company, and every request is checked against the signed-in person’s company. One business can never see another’s data.',
    ],
    [
      'Roles enforced on the server',
      'Owner, Accountant, Sales, Warehouse and Viewer. What a role may do is checked by the server on every request, not only hidden in the screen.',
    ],
    [
      'Records that cannot be altered',
      'Posted entries, ledger lines and stock movements cannot be edited or deleted, and the database itself rejects unbalanced journals.',
    ],
    ['Full history', 'Who did what, and when, is kept in an audit trail that is only ever added to.'],
    [
      'Secure sign-in',
      'Passwords are stored as one-way hashes. Sessions use secure, HttpOnly cookies. Repeated failed sign-ins are slowed down, and an invisible check stops automated attacks.',
    ],
    [
      'Encrypted connections and strict browser rules',
      'All traffic uses HTTPS. A strict content security policy, HSTS and frame blocking protect the app in the browser.',
    ],
    [
      'Encrypted backups every hour',
      'The database is copied every hour into an encrypted backup, and each backup is restored into a separate server to check it works. Copies are kept in a second region, locked so that no one can delete them early.',
    ],
    ['Leaving staff', 'Deactivating a person or resetting their password signs them out on every device at once.'],
  ];
  return (
    <Page signedIn={signedIn}>
      <PageHead
        title="How Hisaab protects your books"
        lede="Your accounts are among the most sensitive records a business has. These are the protections in place today."
      />
      <section className="site-section site-tight">
        <div className="site-wrap">
          <dl className="site-points">
            {items.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="site-section site-tight">
        <div className="site-wrap site-prose">
          <h2>Reporting a vulnerability</h2>
          <p>
            If you believe you have found a security problem, please contact us privately through{' '}
            <a href={COMPANY.url}>techsangi.com.np</a> and do not test against other people’s accounts or data. We aim
            to reply within three working days.
          </p>
        </div>
      </section>
    </Page>
  );
}
